<template>
    <GizmoPanel class="event-panel" :class="{ 'has-monitor': $slots.monitor }" density="compact">
        <template #header><h2>{{ $t("recentEvents") }}</h2></template>
        <template #actions>
            <slot name="actions" :can-clear="!loading && !failed && total > 0" />
        </template>

        <p v-if="loading" class="event-hint" role="status">{{ $t("Loading...") }}</p>
        <div v-else-if="failed" class="event-hint" role="alert">
            {{ $t("loadingError") }}
            <GizmoButton variant="secondary" @click="reload">{{ $t("Retry") }}</GizmoButton>
        </div>
        <p v-else-if="!records.length" class="event-hint">{{ $t("No important events") }}</p>
        <GizmoTable v-else>
            <thead>
                <tr>
                    <th>{{ $t("Status") }}</th>
                    <th>
                        <template v-if="$slots.monitor">{{ $t("Name") }} / </template>{{ $t("Message") }}
                    </th>
                    <th>{{ $t("DateTime") }}</th>
                </tr>
            </thead>
            <tbody>
                <tr v-for="beat in records" :key="beat.id ?? beat.monitorID + '-' + beat.time">
                    <td><Status :status="beat.status" /></td>
                    <td class="event-content">
                        <slot name="monitor" :beat="beat" />
                        <HeartbeatMessage class="heartbeat-msg" :message="beat.msg" />
                    </td>
                    <td class="event-time"><Datetime :value="beat.time" /></td>
                </tr>
            </tbody>
        </GizmoTable>
        <template v-if="total > perPage" #footer>
            <Pagination
                :model-value="page"
                :records="total"
                :per-page="perPage"
                :options="paginationConfig"
                @update:model-value="loadPage"
            />
        </template>
    </GizmoPanel>
</template>

<script>
import Pagination from "v-pagination-3";
import { REQUEST_TIMEOUT_MS } from "../socket-requests.ts";
import Datetime from "./Datetime.vue";
import HeartbeatMessage from "./HeartbeatMessage.vue";
import Status from "./Status.vue";
import GizmoButton from "./gizmo/GizmoButton.vue";
import GizmoPanel from "./gizmo/GizmoPanel.vue";
import GizmoTable from "./gizmo/GizmoTable.vue";

export default {
    components: { Datetime, GizmoButton, GizmoPanel, GizmoTable, HeartbeatMessage, Pagination, Status },
    props: {
        // The dashboard requests the same feed across all monitors.
        monitorId: { type: Number, default: null },
    },
    data() {
        return {
            page: 1,
            perPage: 25,
            paginationConfig: { hideCount: true, chunksNavigation: "scroll" },
            records: [],
            total: 0,
            loading: true,
            failed: false,
            requestId: 0,
        };
    },
    watch: {
        monitorId: "reload",
    },
    mounted() {
        this.reload();
        this.$root.emitter.on("newImportantHeartbeat", this.onHeartbeat);
    },
    beforeUnmount() {
        this.requestId++;
        this.$root.emitter.off("newImportantHeartbeat", this.onHeartbeat);
    },
    methods: {
        reload() {
            const request = ++this.requestId;
            this.page = 1;
            this.total = 0;
            this.loading = true;
            this.failed = false;
            this.$root.emitWithTimeout(REQUEST_TIMEOUT_MS, "monitorImportantHeartbeatListCount", this.monitorId, (res) => {
                if (request !== this.requestId) {
                    return;
                }
                if (!res.ok) {
                    this.failed = true;
                    this.loading = false;
                    return;
                }
                this.total = res.count;
                this.loadPage(1);
            });
        },
        loadPage(page) {
            const request = ++this.requestId;
            const offset = (page - 1) * this.perPage;
            this.page = page;
            this.loading = true;
            this.$root.emitWithTimeout(REQUEST_TIMEOUT_MS, "monitorImportantHeartbeatListPaged", this.monitorId, offset, this.perPage, (res) => {
                // An earlier page can finish after a fast page change or a clear.
                if (request !== this.requestId) {
                    return;
                }
                this.loading = false;
                this.failed = !res.ok;
                if (res.ok) {
                    this.records = res.data;
                }
            });
        },
        onHeartbeat(beat) {
            if (this.monitorId !== null && beat.monitorID !== this.monitorId) {
                return;
            }
            this.total++;
            if (this.page === 1) {
                this.records.unshift(beat);
                if (this.records.length > this.perPage) {
                    this.records.pop();
                }
            }
        },
    },
};
</script>

<style lang="scss" scoped>
.event-panel {
    container-type: inline-size;

    h2 {
        margin: 0;
    }

    :deep(.gizmo-panel__header) { padding: 0.5rem 1rem; }
    :deep(.gizmo-panel__body) { padding: 0; }
    :deep(.gizmo-panel__footer) { justify-content: center; }
    :deep(.gizmo-table) { table-layout: fixed; }

    th:first-child { width: var(--event-status-width, 9rem); }
    th:last-child { width: 12rem; }

    th:last-child,
    .event-time { text-align: end; }

    th,
    td {
        min-width: 0;
        padding-inline: 1rem;
        overflow-wrap: anywhere;
    }

    tr:last-child td { border-bottom: 0; }
}

.event-hint {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.75rem;
    padding: 1rem;
    font-size: 0.875rem;
    color: var(--color-text-muted);
}

.event-time {
    font-variant-numeric: tabular-nums;
    font-size: var(--text-meta);
    line-height: var(--line-meta);
}

.event-time,
.heartbeat-msg {
    color: var(--color-text-muted);
}

.has-monitor .heartbeat-msg {
    margin-top: 0.125rem;
    font-size: var(--text-ui);
    line-height: var(--line-ui);
}

@container (max-width: 38rem) {
    .event-panel {
        :deep(.gizmo-table),
        tbody { display: block; }

        thead { display: none; }

        tbody tr {
            display: grid;
            grid-template-columns: auto minmax(0, 1fr);
            align-items: center;
            gap: 0.25rem 0.625rem;
            padding: 0.625rem 0.75rem;
            border-bottom: 1px solid var(--color-border);
        }

        td {
            padding: 0;
            border: 0;
        }

        .event-time {
            grid-column: 2;
            grid-row: 1;
        }

        .event-content { grid-column: 1 / -1; }
    }
}

@container (max-width: 26rem) {
    .event-panel :deep(.gizmo-panel__header) { padding-inline: 0.75rem; }
}
</style>
