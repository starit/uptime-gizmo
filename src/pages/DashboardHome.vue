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
                            <div class="issue-content">
                                <div class="monitor-identity">
                                    <router-link :to="'/dashboard/' + monitor.id" :title="monitor.name">
                                        {{ monitor.name }}
                                    </router-link>
                                    <span v-if="monitor.parent">{{ getGroupName(monitor.id) }}</span>
                                </div>
                                <HeartbeatMessage class="issue-message" :message="beat.msg" />
                            </div>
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

                <MonitorEvents ref="events">
                    <template #actions="{ canClear }">
                        <GizmoButton
                            variant="secondary"
                            :disabled="clearingAllEvents || !canClear"
                            @click="clearAllEventsDialog"
                        >
                            {{ $t("Clear All Events") }}
                        </GizmoButton>
                    </template>
                    <template #monitor="{ beat }">
                        <div class="monitor-identity">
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
                        </div>
                    </template>
                </MonitorEvents>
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
import HeartbeatBar from "../components/HeartbeatBar.vue";
import HeartbeatMessage from "../components/HeartbeatMessage.vue";
import Status from "../components/Status.vue";
import MonitorEvents from "../components/MonitorEvents.vue";
import GizmoButton from "../components/gizmo/GizmoButton.vue";
import GizmoPanel from "../components/gizmo/GizmoPanel.vue";
import Confirm from "../components/Confirm.vue";
import InstanceGuide from "../components/InstanceGuide.vue";

export default {
    components: {
        MonitorEvents,
        HeartbeatBar,
        HeartbeatMessage,
        GizmoButton,
        GizmoPanel,
        Status,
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
                    this.$root.clearEvents(id, resolve);
                }))
            );
            const failed = results.filter((result) => !result?.ok).length;
            this.clearingAllEvents = false;
            this.$refs.events?.reload();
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
    --event-status-width: 9rem;

    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 1.125rem;
    container-type: inline-size;
}

.dashboard-overview-header {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.5rem;

    h1 {
        margin: 0;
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
    align-items: center;
    text-align: center;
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
    margin-block-start: auto;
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
    font-weight: var(--weight-semibold);
    line-height: 1.35;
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
    max-width: 100%;
    text-align: center;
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
    }

    :deep(.gizmo-panel__header) {
        padding: 0.5rem 1rem;
        min-height: 3.5rem;
    }

    :deep(.gizmo-panel__actions),
    .issue-count {
        color: var(--color-text-muted);
        font-size: var(--text-meta);
        line-height: var(--line-meta);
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
    grid-template-columns: calc(var(--event-status-width) - 1rem) minmax(0, 1fr) 4.5rem;
    gap: 1rem;
    padding: 0.625rem 1rem;
    min-height: 3.75rem;
    font-size: 0.875rem;

    &.has-history {
        grid-template-columns: calc(var(--event-status-width) - 1rem) minmax(0, 1fr) minmax(5rem, 16%) 4.5rem;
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
        font-size: var(--text-meta);
        line-height: var(--line-meta);
    }
}

.monitor-identity {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.125rem 0.625rem;
    overflow-wrap: anywhere;

    > * {
        min-width: 0;
        max-width: 100%;
    }

    > :first-child {
        /* stylelint-disable-next-line value-no-vendor-prefix */
        display: -webkit-box;
        /* stylelint-disable-next-line value-no-vendor-prefix */
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 3;
        overflow: hidden;
        font-size: var(--text-name);
        line-height: var(--line-name);
        color: var(--color-text);
        font-weight: var(--weight-medium);
    }

    > :nth-child(2) {
        overflow: hidden;
        white-space: nowrap;
        text-overflow: ellipsis;
        font-size: var(--text-meta);
        line-height: var(--line-meta);
        color: var(--color-text-muted);
    }

    :any-link:hover {
        color: var(--color-interactive);
        text-decoration: underline;
    }
}

.issue-message {
    margin-top: 0.125rem;
    font-size: var(--text-ui);
    line-height: var(--line-ui);
    color: var(--color-text-muted);
}

@container (max-width: 52rem) {
    .stat-grid {
        grid-template-columns: repeat(3, minmax(0, 1fr));
        row-gap: 0.25rem;
        padding-block: 0.25rem;
    }

    .stat-link {
        min-height: 2.75rem;
        padding-inline: 0.5rem;

        &:nth-child(4) {
            border-inline-start: 0;
        }
    }

    .stat-value { font-size: 1.25rem; }

    .stat-label {
        font-size: var(--text-meta);
        line-height: var(--line-meta);
    }

    .dashboard-overview-header h1 { font-size: 1.25rem; }
}

@container (max-width: 38rem) {
    .issue-row,
    .issue-row.has-history {
        grid-template-columns: auto minmax(0, 1fr) auto;
        gap: 0.125rem 0.75rem;
        padding: 0.5rem 0.75rem;

        time {
            grid-column: 3;
            grid-row: 1;
        }
    }

    .issue-content { grid-column: 1 / -1; }

    /* Leave three lines for the name. Long errors open in the message dialog. */
    .issue-message { --message-lines: 2; }

    .issue-history {
        grid-column: 2;
        grid-row: 1;
        width: 100%;
        max-width: 9rem;
        justify-self: end;
    }
}

@container (max-width: 26rem) {
    .stat-link { padding-inline: 0.25rem; }
    .stat-label { gap: 0.1875rem; }

    .issue-row,
    .issue-row.has-history {
        column-gap: 0.375rem;
    }

    .dashboard-overview :deep(.gizmo-panel__header) {
        padding-inline: 0.75rem;
    }
}
</style>
