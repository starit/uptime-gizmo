<template>
    <transition name="slide-fade" appear>
        <div v-if="$route.name === 'DashboardHome'" class="dashboard-overview">
            <InstanceGuide v-if="$root.info.instanceGuide" :guide="$root.info.instanceGuide" />

            <p v-if="!$root.monitorListLoaded" role="status">{{ $t("Loading...") }}</p>
            <section v-else-if="!monitorCount" class="dashboard-welcome">
                <img
                    class="dashboard-welcome-mascot"
                    src="/images/gizmo-mascot-engineer-cutout.webp"
                    alt=""
                    width="448"
                    height="448"
                    decoding="async"
                >
                <div class="dashboard-welcome-copy">
                    <p class="dashboard-welcome-slogan">{{ $t("uptimeIsMoney") }}</p>
                    <p class="dashboard-welcome-lede">{{ $t("uptimeIsMoneySub") }}</p>
                    <router-link to="/add" class="dashboard-welcome-cta">
                        {{ $t("Add New Monitor") }}
                    </router-link>
                </div>
            </section>

            <template v-else>
                <header class="dashboard-overview-header">
                    <h1>{{ $t("monitorOverview") }}</h1>
                    <router-link class="monitor-count" to="/list">{{ $t("Monitors", monitorCount) }}</router-link>
                </header>

                <nav class="stat-grid" :aria-label="$t('Quick Stats')">
                    <router-link
                        v-for="stat in stats"
                        :key="stat.key"
                        :to="{ path: '/list', query: { status: stat.key } }"
                        class="stat-link"
                        :class="['stat-' + stat.key, { 'is-muted': !$root.stats[stat.key] }]"
                    >
                        <span class="stat-label">{{ $t(stat.label) }}</span>
                        <span class="stat-value">{{ $root.stats[stat.key] }}</span>
                    </router-link>
                </nav>

                <GizmoPanel v-if="issues.length" class="overview-panel" density="compact">
                    <template #header>
                        <h2>{{ $t("currentIssues") }} <span class="issue-count">{{ issues.length }}</span></h2>
                    </template>
                    <template #actions>{{ $t("monitorInventoryLastCheck") }}</template>
                    <ul>
                        <li
                            v-for="{ monitor, beat } in visibleIssues"
                            :key="monitor.id"
                            class="issue-row"
                            :class="{ 'has-history': $root.userHeartbeatBar !== 'none' }"
                        >
                            <Status :status="beat.status" />
                            <div class="monitor-identity">
                                <router-link :to="'/dashboard/' + monitor.id" :title="monitor.name">
                                    {{ monitor.name }}
                                </router-link>
                                <span v-if="monitor.parent">{{ getGroupName(monitor.id) }}</span>
                            </div>
                            <HeartbeatMessage class="issue-message" :message="beat.msg" />
                            <HeartbeatBar
                                v-if="$root.userHeartbeatBar !== 'none'"
                                class="issue-history"
                                size="small"
                                :monitor-id="monitor.id"
                            />
                            <time :title="$root.datetime(beat.time)">{{ $root.time(beat.time) }}</time>
                        </li>
                    </ul>
                    <template v-if="issues.length > issueLimit" #footer>
                        <GizmoButton variant="secondary" :aria-expanded="showAllIssues" @click="showAllIssues = !showAllIssues">
                            {{ showAllIssues ? $t("showFewerIssues") : $t("showAllIssues", { count: issues.length }) }}
                        </GizmoButton>
                    </template>
                </GizmoPanel>

                <GizmoPanel class="overview-panel event-panel" density="compact">
                    <template #header>
                        <h2>{{ $t("recentEvents") }}</h2>
                    </template>
                    <template #actions>
                        <GizmoButton
                            variant="secondary"
                            :disabled="clearingAllEvents || eventsLoading || eventsFailed || !importantHeartBeatListLength"
                            @click="clearAllEventsDialog"
                        >
                            {{ $t("Clear All Events") }}
                        </GizmoButton>
                    </template>
                    <p v-if="eventsLoading" class="event-hint" role="status">{{ $t("Loading...") }}</p>
                    <div v-else-if="eventsFailed" class="event-hint" role="alert">
                        {{ $t("loadingError") }}
                        <GizmoButton variant="secondary" @click="getImportantHeartbeatListLength">
                            {{ $t("Retry") }}
                        </GizmoButton>
                    </div>
                    <p v-else-if="!displayedRecords.length" class="event-hint">{{ $t("No important events") }}</p>
                    <GizmoTable v-else>
                        <thead>
                            <tr>
                                <th>{{ $t("Status") }}</th>
                                <th>{{ $t("Name") }}</th>
                                <th>{{ $t("DateTime") }}</th>
                                <th>{{ $t("Message") }}</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="beat in displayedRecords" :key="beat.id ?? beat.monitorID + '-' + beat.time">
                                <td><Status :status="beat.status" /></td>
                                <td class="monitor-identity">
                                    <router-link :to="'/dashboard/' + beat.monitorID" :title="$root.monitorList[beat.monitorID]?.name">
                                        {{ $root.monitorList[beat.monitorID]?.name || '#' + beat.monitorID }}
                                    </router-link>
                                    <router-link
                                        v-if="getGroupName(beat.monitorID)"
                                        :to="'/dashboard/' + getGroupId(beat.monitorID)"
                                        :title="getGroupName(beat.monitorID)"
                                    >
                                        {{ getGroupName(beat.monitorID) }}
                                    </router-link>
                                </td>
                                <td class="event-time"><Datetime :value="beat.time" /></td>
                                <td class="heartbeat-msg"><HeartbeatMessage :message="beat.msg" /></td>
                            </tr>
                        </tbody>
                    </GizmoTable>
                    <template v-if="importantHeartBeatListLength > perPage" #footer>
                        <pagination
                            v-model="page"
                            :records="importantHeartBeatListLength"
                            :per-page="perPage"
                            :options="paginationConfig"
                        />
                    </template>
                </GizmoPanel>
            </template>
        </div>
    </transition>
    <Confirm
        ref="confirmClearEvents"
        btn-style="btn-danger"
        :yes-text="$t('Yes')"
        :no-text="$t('No')"
        @yes="clearAllEvents"
    >
        {{ $t("clearAllEventsMsg") }}
    </Confirm>
    <router-view ref="child" />
</template>

<script>
import { DOWN, PENDING } from "../util.ts";
import { REQUEST_TIMEOUT_MS } from "../socket-requests.ts";
import HeartbeatBar from "../components/HeartbeatBar.vue";
import HeartbeatMessage from "../components/HeartbeatMessage.vue";
import Status from "../components/Status.vue";
import Datetime from "../components/Datetime.vue";
import GizmoButton from "../components/gizmo/GizmoButton.vue";
import GizmoPanel from "../components/gizmo/GizmoPanel.vue";
import GizmoTable from "../components/gizmo/GizmoTable.vue";
import Pagination from "v-pagination-3";
import Confirm from "../components/Confirm.vue";
import InstanceGuide from "../components/InstanceGuide.vue";

export default {
    components: {
        Datetime,
        HeartbeatBar,
        HeartbeatMessage,
        GizmoButton,
        GizmoPanel,
        GizmoTable,
        Status,
        Pagination,
        Confirm,
        InstanceGuide,
    },
    props: {
        calculatedHeight: {
            type: Number,
            default: 0,
        },
    },
    data() {
        return {
            page: 1,
            perPage: 25,
            stats: [
                { key: "down", label: "Down" },
                { key: "pending", label: "Pending" },
                { key: "up", label: "Up" },
                { key: "maintenance", label: "statusMaintenance" },
                { key: "unknown", label: "Unknown" },
                { key: "pause", label: "pauseDashboardHome" },
            ],
            issueLimit: 5,
            showAllIssues: false,
            eventsLoading: true,
            eventsFailed: false,
            paginationConfig: {
                hideCount: true,
                chunksNavigation: "scroll",
            },
            importantHeartBeatListLength: 0,
            displayedRecords: [],
            clearingAllEvents: false,
        };
    },
    computed: {
        monitorCount() {
            return Object.keys(this.$root.monitorList).length;
        },
        issues() {
            const issues = [];
            for (const monitor of Object.values(this.$root.monitorList)) {
                const beat = this.$root.lastHeartbeatList[monitor.id];
                if (monitor.active && (beat?.status === DOWN || beat?.status === PENDING)) {
                    issues.push({ monitor, beat });
                }
            }
            return issues.sort((a, b) => a.beat.status - b.beat.status || a.monitor.name.localeCompare(b.monitor.name));
        },
        visibleIssues() {
            return this.showAllIssues ? this.issues : this.issues.slice(0, this.issueLimit);
        },
    },
    watch: {
        page() {
            if (!this.clearingAllEvents) {
                this.getImportantHeartbeatListPaged();
            }
        },
    },

    mounted() {
        if (this.$route.name === "DashboardHome") {
            this.getImportantHeartbeatListLength();
            this.$root.emitter.on("newImportantHeartbeat", this.onNewImportantHeartbeat);
        }
    },

    beforeUnmount() {
        this.$root.emitter.off("newImportantHeartbeat", this.onNewImportantHeartbeat);
    },

    methods: {
        /**
         * Returns the group (parent) name for a monitor, or empty string if none.
         * @param {number} monitorID - The monitor ID.
         * @returns {string} The group name or empty string.
         */
        getGroupName(monitorID) {
            const monitor = this.$root.monitorList[monitorID];
            if (!monitor || monitor.parent == null) {
                return "";
            }
            const parent = this.$root.monitorList[monitor.parent];
            return parent ? parent.name : "";
        },

        /**
         * Returns the group (parent) ID for a monitor, or null if none.
         * @param {number} monitorID - The monitor ID.
         * @returns {number|null} The group monitor ID or null.
         */
        getGroupId(monitorID) {
            const monitor = this.$root.monitorList[monitorID];
            return monitor && monitor.parent != null ? monitor.parent : null;
        },

        /**
         * Updates the displayed records when a new important heartbeat arrives.
         * @param {object} heartbeat - The heartbeat object received.
         * @returns {void}
         */
        onNewImportantHeartbeat(heartbeat) {
            if (this.page === 1) {
                this.displayedRecords.unshift(heartbeat);
                if (this.displayedRecords.length > this.perPage) {
                    this.displayedRecords.pop();
                }
                this.importantHeartBeatListLength += 1;
            }
        },

        /**
         * Retrieves the length of the important heartbeat list for all monitors.
         * @returns {void}
         */
        getImportantHeartbeatListLength() {
            this.eventsLoading = true;
            this.eventsFailed = false;
            this.$root.emitWithTimeout(REQUEST_TIMEOUT_MS, "monitorImportantHeartbeatListCount", null, (res) => {
                if (!res.ok) {
                    this.eventsFailed = true;
                    this.eventsLoading = false;
                    return;
                }
                this.importantHeartBeatListLength = res.count;
                this.getImportantHeartbeatListPaged();
            });
        },

        getImportantHeartbeatListPaged() {
            const offset = (this.page - 1) * this.perPage;
            this.eventsLoading = true;
            this.$root.emitWithTimeout(REQUEST_TIMEOUT_MS, "monitorImportantHeartbeatListPaged", null, offset, this.perPage, (res) => {
                if (offset !== (this.page - 1) * this.perPage) {
                    return;
                }
                this.eventsLoading = false;
                this.eventsFailed = !res.ok;
                if (res.ok) {
                    this.displayedRecords = res.data;
                }
            });
        },
        clearAllEventsDialog() {
            this.$refs.confirmClearEvents.show();
        },
        async clearAllEvents() {
            const monitorIDs = Object.keys(this.$root.monitorList);
            const total = monitorIDs.length;

            if (total === 0) {
                this.$root.toastError(this.$t("No monitors found"));
                return;
            }

            this.clearingAllEvents = true;
            const results = await Promise.all(
                monitorIDs.map((id) => new Promise((resolve) => {
                    this.$root.emitWithTimeout(REQUEST_TIMEOUT_MS, "clearEvents", id, resolve);
                }))
            );
            const failed = results.filter((result) => !result?.ok).length;
            this.page = 1;
            await this.$nextTick();
            this.clearingAllEvents = false;
            this.getImportantHeartbeatListLength();
            if (failed === 0) {
                this.$root.toastSuccess(this.$t("Events cleared successfully"));
            } else {
                this.$root.toastError(
                    this.$t("Could not clear events", {
                        failed,
                        total,
                    })
                );
            }
        },
    },
};
</script>

<style lang="scss" scoped>
.dashboard-overview {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 1.125rem;
    container-type: inline-size;
}

.dashboard-overview-header {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.5rem;

    h1 {
        margin: 0;
        font-size: 1.5rem;
        font-weight: var(--weight-semibold);
    }

    .monitor-count {
        color: var(--color-text-muted);
        font-size: 0.875rem;
        font-variant-numeric: tabular-nums;

        &:hover {
            color: var(--color-interactive);
        }
    }
}

.stat-grid {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    padding-block: 0.5rem;
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
}

.stat-link {
    --stat-tone: var(--status-unknown);

    display: flex;
    flex-direction: column;
    gap: 0.125rem;
    padding: 0.25rem clamp(0.625rem, 2cqw, 1.5rem);
    text-decoration: none;
    overflow-wrap: anywhere;

    & + & {
        border-inline-start: 1px solid var(--color-border);
    }

    &:hover,
    &:focus-visible {
        background: var(--color-surface-hover);
    }
}

.stat-down {
    --stat-tone: var(--status-down);
    --stat-value: var(--status-down-fg);
}

.stat-pending {
    --stat-tone: var(--status-degraded);
    --stat-value: var(--status-degraded-fg);
}

.stat-up { --stat-tone: var(--status-up); }
.stat-maintenance { --stat-tone: var(--status-maintenance); }

.stat-link.is-muted {
    --stat-tone: var(--status-unknown);
    --stat-value: var(--color-text-subtle);
}

.stat-label {
    display: flex;
    align-items: center;
    gap: 0.375rem;
    color: var(--color-text-muted);
    font-size: 0.875rem;

    &::before {
        content: "";
        flex: none;
        width: 0.5rem;
        height: 0.5rem;
        border-radius: var(--radius-pill);
        background: var(--stat-tone);
    }
}

.stat-value {
    color: var(--stat-value, var(--color-text));
    font-size: 1.875rem;
    font-weight: var(--weight-semibold);
    font-variant-numeric: tabular-nums;
    line-height: 1.15;
}

.dashboard-welcome {
    display: grid;
    grid-template-columns: minmax(0, auto) minmax(0, 1fr);
    align-items: center;
    gap: clamp(1rem, 4vw, 3rem);
    padding: clamp(1.5rem, 4vw, 3rem);
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
}

.dashboard-welcome-mascot {
    width: clamp(9rem, 22vw, 15rem);
    height: auto;

    /* The cutout carries its own studio shadow; a second one would read as two
       light sources. */
    filter: drop-shadow(0 12px 20px rgba(0, 0, 0, 0.18));
}

.dashboard-welcome-slogan {
    margin: 0;
    color: var(--color-text);
    font-size: clamp(1.5rem, 3.4vw, 2.4rem);
    font-weight: var(--weight-bold);
    letter-spacing: -0.03em;
    line-height: 1.1;
    text-wrap: balance;
}

.dashboard-welcome-lede {
    margin: 0.7rem 0 0;
    max-width: 42ch;
    color: var(--color-text-muted);
    font-size: 1rem;
    line-height: 1.55;
}

.dashboard-welcome-cta {
    display: inline-block;
    margin-top: 1.4rem;
    padding: 0.6rem 1.3rem;
    background: var(--color-brand);
    color: var(--color-brand-contrast);
    border-radius: var(--radius-md);
    font-weight: var(--weight-semibold);
    text-decoration: none;
    transition: background 0.15s ease;

    &:hover {
        background: var(--color-brand-hover);
        color: var(--color-brand-contrast);
    }

    &:focus-visible {
        outline: 2px solid var(--color-focus-ring);
        outline-offset: 2px;
    }
}

/* Below this the mascot and the copy stop sharing a line comfortably. */
@media (max-width: 640px) {
    .dashboard-welcome {
        grid-template-columns: minmax(0, 1fr);
        justify-items: center;
        text-align: center;
    }

    .dashboard-welcome-lede {
        margin-inline: auto;
    }
}

.overview-panel {
    h2 {
        margin: 0;
        font-size: 1.125rem;
        font-weight: var(--weight-semibold);
    }

    :deep(.gizmo-panel__header) {
        padding: 0.5rem 1rem;
        min-height: 3.5rem;
    }

    :deep(.gizmo-panel__actions),
    .issue-count {
        color: var(--color-text-muted);
        font-size: 0.8125rem;
        font-weight: var(--weight-normal);
    }

    :deep(.gizmo-panel__body) {
        display: block;
        padding: 0;
    }

    :deep(.gizmo-panel__footer) {
        justify-content: center;
    }
}

.issue-row {
    display: grid;
    align-items: center;
    grid-template-columns: 6.75rem minmax(0, 1fr) minmax(0, 1fr) 5rem;
    gap: 0.875rem;
    padding: 0.625rem 1rem;
    min-height: 3.75rem;
    font-size: 0.875rem;

    &.has-history {
        grid-template-columns: 6.75rem minmax(0, 1.25fr) minmax(0, 1fr) minmax(5rem, 16%) 5rem;
    }

    & + & {
        border-top: 1px solid var(--color-border);
    }

    &:hover {
        background: var(--color-surface-hover);
    }

    :deep(.gizmo-status) {
        justify-self: start;
    }

    time {
        text-align: end;
        font-variant-numeric: tabular-nums;
        color: var(--color-text-muted);
        font-size: 0.8125rem;
    }
}

.monitor-identity {
    overflow-wrap: anywhere;

    > * {
        display: block;
        width: fit-content;
        max-width: 100%;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    > :first-child {
        /* stylelint-disable-next-line value-no-vendor-prefix */
        display: -webkit-box;
        /* stylelint-disable-next-line value-no-vendor-prefix */
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 2;
        color: var(--color-text);
        font-weight: var(--weight-semibold);
    }

    > :nth-child(2) {
        white-space: nowrap;
        font-size: 0.75rem;
        color: var(--color-text-muted);
    }

    :any-link:hover {
        color: var(--color-interactive);
        text-decoration: underline;
    }
}

.issue-message,
.heartbeat-msg {
    overflow-wrap: anywhere;
    color: var(--color-text-muted);
}

.event-hint {
    padding: 1rem;
    color: var(--color-text-muted);
    font-size: 0.875rem;
}

.event-panel {
    :deep(.gizmo-table) { table-layout: fixed; }

    th:first-child { width: 9rem; }
    th:nth-child(2) { width: 32%; }
    th:nth-child(3) { width: 11rem; }

    th,
    td {
        padding-inline: 1rem;
    }

    tr:last-child td {
        border-bottom: 0;
    }
}

.event-time {
    font-variant-numeric: tabular-nums;
    color: var(--color-text-muted);
    font-size: 0.8125rem;
}

@container (max-width: 45rem) {
    .stat-grid {
        grid-template-columns: repeat(3, minmax(0, 1fr));
        row-gap: 0.25rem;
        padding-block: 0.25rem;
    }

    .stat-link {
        align-items: center;
        justify-content: space-between;
        min-height: 2.75rem;
        flex-direction: row;
        gap: 0.25rem;

        &:nth-child(4) {
            border-inline-start: 0;
        }
    }

    .stat-value { font-size: 1.25rem; }
    .stat-label { font-size: 0.75rem; }
    .dashboard-overview-header h1 { font-size: 1.25rem; }

    .issue-row,
    .issue-row.has-history {
        grid-template-columns: auto minmax(0, 1fr) 4.25rem;
        gap: 0.125rem 0.625rem;
        padding: 0.625rem 0.75rem;

        time {
            grid-column: 3;
            grid-row: 2;
            font-size: 0.75rem;
        }
    }

    .issue-message {
        grid-column: 2;
        grid-row: 2;
        font-size: 0.8125rem;
    }

    .issue-history {
        grid-column: 3;
        grid-row: 1;
    }

    .issue-row .monitor-identity {
        min-width: 0;

        > :first-child {
            display: block;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }

        > span {
            display: none;
        }
    }

    .event-panel {
        thead { display: none; }

        :deep(.gizmo-table),
        tbody {
            display: block;
        }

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

        .event-time,
        .heartbeat-msg {
            grid-column: 2;
            font-size: 0.8125rem;
        }
    }
}

@container (max-width: 22rem) {
    .stat-link {
        flex-direction: column;
        align-items: start;
    }

    .stat-label::before {
        display: none;
    }

    .issue-row,
    .issue-row.has-history {
        column-gap: 0.375rem;
    }
}

@container (max-width: 26rem) {
    .stat-link {
        flex-wrap: wrap;
        padding-inline: 0.5rem;
    }

    .dashboard-overview :deep(.gizmo-panel__header) {
        padding-inline: 0.75rem;
    }
}
</style>
