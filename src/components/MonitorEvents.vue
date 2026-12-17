<template>
    <GizmoPanel class="event-panel" :class="{ 'has-monitor': $slots.monitor }" density="compact">
        <template #header><h2>{{ $t("recentEvents") }}</h2></template>
        <template #actions>
            <span v-if="!loading && !failed && events.length" class="event-date">{{ events[0].date }}</span>
            <slot name="actions" :can-clear="!loading && !failed && total > 0" />
        </template>

        <p v-if="loading" class="event-hint" role="status">{{ $t("Loading...") }}</p>
        <div v-else-if="failed" class="event-hint" role="alert">
            {{ $t("loadingError") }}
            <GizmoButton variant="secondary" @click="reload">{{ $t("Retry") }}</GizmoButton>
        </div>
        <p v-else-if="!records.length" class="event-hint">{{ $t("No important events") }}</p>
        <GizmoTable v-else>
            <thead class="gizmo-visually-hidden">
                <tr>
                    <th scope="col">{{ $t("DateTime") }}</th>
                    <th scope="col">{{ $t("Status") }}</th>
                    <th v-if="$slots.monitor" scope="col">{{ $t("Name") }}</th>
                    <th scope="col">{{ $t("Message") }}</th>
                </tr>
            </thead>
            <tbody>
                <template v-for="({ beat, date, time, timestamp }, index) in events" :key="beat.id ?? beat.monitorID + '-' + beat.time">
                    <tr v-if="index && events[index - 1].date !== date" class="event-day">
                        <th :colspan="$slots.monitor ? 4 : 3" class="event-date">{{ date }}</th>
                    </tr>
                    <tr class="event-row">
                        <td class="event-time">
                            <time :title="timestamp" :aria-label="timestamp">{{ time }}</time>
                        </td>
                        <td class="event-status"><Status :status="beat.status" variant="inline" /></td>
                        <td v-if="$slots.monitor" class="event-content">
                            <slot name="monitor" :beat="beat" />
                        </td>
                        <td class="event-message"><HeartbeatMessage class="heartbeat-msg" :message="beat.msg" /></td>
                    </tr>
                </template>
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
import HeartbeatMessage from "./HeartbeatMessage.vue";
import Status from "./Status.vue";
import GizmoButton from "./gizmo/GizmoButton.vue";
import GizmoPanel from "./gizmo/GizmoPanel.vue";
import GizmoTable from "./gizmo/GizmoTable.vue";

export default {
    components: { GizmoButton, GizmoPanel, GizmoTable, HeartbeatMessage, Pagination, Status },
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
    computed: {
        events() {
            return this.records.map((beat) => {
                const date = this.$root.date(beat.time);
                const time = this.$root.time(beat.time);
                return { beat, date, time, timestamp: date + " " + time };
            });
        },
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

    h2 { margin: 0; }

    :deep(.gizmo-panel__header) {
        padding: 0.4375rem var(--feed-inset, 1.125rem);
        min-height: 3.5rem;
    }

    :deep(.gizmo-panel__actions) {
        display: flex;
        align-items: center;
        gap: 0.75rem;
    }

    :deep(.gizmo-panel__body) { padding: 0; }
    :deep(.gizmo-panel__footer) { justify-content: center; }

    :deep(.gizmo-table),
    tbody { display: block; }

    td {
        min-width: 0;
        padding: 0;
        border: 0;
        overflow-wrap: anywhere;
    }

    tr + tr { border-top: 1px solid var(--color-border); }
}

.event-row {
    --time-width: 3.625rem;
    --lead: var(--feed-lead, 11rem);
    --gap: 0.625rem;
    --state-width: calc(var(--lead) - var(--time-width) - 2 * var(--gap));

    display: grid;
    align-items: center;
    grid-template-columns: var(--time-width) var(--state-width) minmax(0, 1fr);
    column-gap: var(--gap);
    padding: 0.5rem var(--feed-inset, 1.125rem);
    min-height: 2.875rem;
}

.has-monitor .event-row {
    grid-template-columns: var(--time-width) var(--state-width) minmax(0, 1.3fr) minmax(0, 1fr);
}

.event-day {
    display: block;
    background: var(--color-surface-subtle);

    th {
        display: block;
        padding: 0.375rem var(--feed-inset, 1.125rem);
        border: 0;
    }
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

.event-date,
.event-time {
    font-variant-numeric: tabular-nums;
    font-size: var(--text-meta);
    line-height: var(--line-meta);
    color: var(--color-text-muted);
}

.heartbeat-msg {
    font-size: var(--text-ui);
    line-height: var(--line-ui);
    color: var(--color-text-muted);
}

@container (max-width: 42rem) {
    .event-panel :deep(.gizmo-panel__header) {
        padding-inline: 0.75rem;
        gap: 0.5rem;
    }

    .event-row,
    .has-monitor .event-row {
        grid-template-columns: var(--time-width) var(--state-width) minmax(0, 1fr);
        gap: 0.125rem var(--gap);
        padding-inline: 0.75rem;
        align-content: center;
    }

    .has-monitor .event-message { grid-column: 3; }

    .heartbeat-msg {
        font-size: var(--text-meta);
        line-height: var(--line-meta);
    }

    .event-row:lang(zh) { --lead: 8.5rem; }
}

@container (max-width: 22rem) {
    .event-row,
    .has-monitor .event-row {
        grid-template-columns: auto minmax(0, 1fr);
    }

    .event-row .event-content,
    .event-row .event-message { grid-column: 1 / -1; }
}

@container (width < 14rem) {
    .event-panel :deep(.gizmo-panel__actions) { flex-wrap: wrap; }

    .event-row,
    .has-monitor .event-row { grid-template-columns: minmax(0, 1fr); }
}
</style>
