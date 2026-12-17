<template>
    <div class="maintenance-workspace">
        <header class="gizmo-page-header">
            <h1 class="gizmo-page-header__title">{{ $t("Maintenance") }}</h1>
            <router-link to="/add-maintenance" class="gizmo-native-button gizmo-native-button--primary">
                <font-awesome-icon icon="plus" />
                {{ $t("Schedule Maintenance") }}
            </router-link>
        </header>

        <template v-if="!$root.maintenanceListLoaded">
            <GizmoAlert v-if="loadError" tone="danger">
                {{ loadError }}
                <template #actions>
                    <GizmoButton variant="secondary" @click="load">{{ $t("Retry") }}</GizmoButton>
                </template>
            </GizmoAlert>
            <p v-else role="status" class="gizmo-field-help">{{ $t("Loading...") }}</p>
        </template>
        <GizmoEmptyState v-else-if="!items.length" :title="$t('No Maintenance')" :description="$t('maintenanceStart')" />
        <div v-else class="gizmo-workspace-panel directory">
            <div class="tools">
                <label class="search">
                    <font-awesome-icon class="search-icon" icon="search" />
                    <input
                        v-model="query"
                        type="search"
                        :aria-label="$t('maintenanceFind')"
                        :placeholder="$t('maintenanceFind')"
                        class="gizmo-native-control"
                        @keydown.esc="!isComposing($event) && (query = '')"
                    />
                </label>
                <select v-model="status" class="gizmo-native-control gizmo-native-select" :aria-label="$t('Status')">
                    <option value="">{{ $t("maintenanceAllStates") }}</option>
                    <option v-for="key in statuses" :key="key" :value="key">{{ $t("maintenanceStatus-" + key) }}</option>
                </select>
                <span role="status">{{ filtered.length }} / {{ items.length }}</span>
            </div>

            <div v-if="!filtered.length" class="no-results" role="status">
                {{ $t("maintenanceNoMatch") }}
                <GizmoButton variant="secondary" @click="clearFilters">{{ $t("Clear") }}</GizmoButton>
            </div>
            <template v-else>
                <div class="window-row headings" aria-hidden="true">
                    <span>{{ $t("Status") }}</span>
                    <span>{{ $t("Title") }}</span>
                    <span>{{ $t("Date and Time") }}</span>
                    <span>{{ $t("Actions") }}</span>
                </div>
                <ul class="tw-list-none tw-m-0 tw-p-0">
                    <li v-for="item in filtered" :key="item.id" class="window-row" :class="{ ongoing: item.status === 'under-maintenance' }">
                        <GizmoStatusBadge
                            class="state"
                            :tone="states[item.status]?.tone || 'unknown'"
                            :icon="states[item.status]?.icon"
                            :text="$t('maintenanceStatus-' + item.status)"
                        />
                        <div class="identity">
                            <router-link :to="'/maintenance/edit/' + item.id">{{ item.title }}</router-link>
                            <span v-if="strategies[item.strategy]">{{ $t(strategies[item.strategy]) }}</span>
                        </div>
                        <MaintenanceTime class="window-time" :maintenance="item" />
                        <div class="actions" role="group" :aria-label="item.title">
                            <GizmoButton
                                class="toggle"
                                variant="secondary"
                                :aria-label="$t(item.active ? 'ariaPauseMaintenance' : 'ariaResumeMaintenance')"
                                :disabled="pending.includes(item.id)"
                                @click="item.active ? confirm(item, 'pause') : runAction(item, 'resume')"
                            >
                                <font-awesome-icon :icon="item.active ? 'pause' : 'play'" />
                                {{ $t(item.active ? "Pause" : "Resume") }}
                            </GizmoButton>
                            <router-link :to="'/maintenance/edit/' + item.id" class="gizmo-native-button gizmo-native-button--secondary" :aria-label="$t('ariaEditMaintenance')">
                                {{ $t("Edit") }}
                            </router-link>
                            <router-link :to="'/maintenance/clone/' + item.id" class="gizmo-native-button icon-action" :aria-label="$t('ariaCloneMaintenance')" :title="$t('Clone')">
                                <font-awesome-icon icon="clone" />
                            </router-link>
                            <GizmoIconButton
                                class="delete"
                                :label="$t('ariaDeleteMaintenance')"
                                :title="$t('Delete')"
                                :disabled="pending.includes(item.id)"
                                @click="confirm(item, 'delete')"
                            >
                                <font-awesome-icon icon="trash" />
                            </GizmoIconButton>
                        </div>
                    </li>
                </ul>
            </template>
        </div>

        <a class="learn-more" href="https://github.com/starit/uptime-gizmo/wiki/Maintenance" target="_blank" rel="noopener">
            {{ $t("Learn More") }}
            <font-awesome-icon icon="external-link-square-alt" />
        </a>
        <Confirm
            ref="confirmation"
            :btn-style="action === 'delete' ? 'btn-danger' : 'btn-primary'"
            :yes-text="$t(action === 'delete' ? 'Delete' : 'Pause')"
            :no-text="$t('Cancel')"
            @yes="runAction(selected, action)"
        >
            <p>{{ $t(action === "delete" ? "deleteMaintenanceMsg" : "pauseMaintenanceMsg") }}</p>
            <strong class="confirm-name">{{ selected?.title }}</strong>
            <MaintenanceTime v-if="selected" :maintenance="selected" />
        </Confirm>
    </div>
</template>

<script>
import { REQUEST_TIMEOUT_MS } from "../socket-requests.ts";
import { isComposing } from "../util-frontend";
import Confirm from "../components/Confirm.vue";
import MaintenanceTime from "../components/MaintenanceTime.vue";
import GizmoAlert from "../components/gizmo/GizmoAlert.vue";
import GizmoButton from "../components/gizmo/GizmoButton.vue";
import GizmoEmptyState from "../components/gizmo/GizmoEmptyState.vue";
import GizmoIconButton from "../components/gizmo/GizmoIconButton.vue";
import GizmoStatusBadge from "../components/gizmo/GizmoStatusBadge.vue";

export default {
    components: { Confirm, MaintenanceTime, GizmoAlert, GizmoButton, GizmoEmptyState, GizmoIconButton, GizmoStatusBadge },
    data() {
        return {
            query: "",
            status: "",
            loadError: "",
            selected: null,
            action: "",
            pending: [],
            states: {
                "under-maintenance": { tone: "maintenance", icon: "wrench" },
                scheduled: { tone: "maintenance", icon: "clock" },
                inactive: { tone: "unknown", icon: "pause" },
                ended: { tone: "unknown", icon: "check" },
                unknown: { tone: "unknown", icon: "question-circle" },
            },
            strategies: {
                single: "Single Maintenance Window",
                cron: "cronExpression",
                "recurring-interval": "recurringInterval",
                "recurring-weekday": "dayOfWeek",
                "recurring-day-of-month": "dayOfMonth",
            },
        };
    },
    computed: {
        statuses() {
            return Object.keys(this.states);
        },
        items() {
            return Object.values(this.$root.maintenanceList).sort((a, b) =>
                this.statuses.indexOf(a.status) - this.statuses.indexOf(b.status) || a.title.localeCompare(b.title)
            );
        },
        filtered() {
            const query = this.query.trim().toLocaleLowerCase();
            return this.items.filter(item => (!this.status || this.status === item.status) && item.title.toLocaleLowerCase().includes(query));
        },
    },
    mounted() {
        if (!this.$root.maintenanceListLoaded) {
            this.load();
        }
    },
    methods: {
        isComposing,
        load() {
            this.loadError = "";
            this.$root.emitWithTimeout(REQUEST_TIMEOUT_MS, "getMaintenanceList", (res) => {
                if (!res.ok) {
                    this.loadError = res.msg;
                }
            });
        },
        clearFilters() {
            this.query = "";
            this.status = "";
        },
        confirm(item, action) {
            this.selected = item;
            this.action = action;
            this.$refs.confirmation.show();
        },
        runAction(item, action) {
            if (this.pending.includes(item.id)) {
                return;
            }
            this.pending.push(item.id);
            this.$root.emitWithTimeout(REQUEST_TIMEOUT_MS, action + "Maintenance", item.id, (res) => {
                this.pending = this.pending.filter(id => id !== item.id);
                this.$root.toastRes(res);
            });
        },
    },
};
</script>

<style lang="scss" scoped>
.maintenance-workspace {
    max-width: 70rem;
    margin-inline: auto;
    overflow-wrap: anywhere;
}

.gizmo-page-header, .tools, .no-results, .learn-more {
    display: flex;
    flex-flow: row wrap;
    align-items: center;
    gap: 0.75rem;
}

.directory {
    padding: 0;
    container-type: inline-size;
}

.tools, .no-results {
    padding: 1rem 1.25rem;
}

.tools span, .headings, .identity span, .no-results, .learn-more {
    color: var(--color-text-muted);
    font-size: var(--text-meta);
    line-height: var(--line-meta);
}

.search {
    position: relative;
    flex: 1 1 13rem;
    max-width: 24rem;
    margin: 0;

    .search-icon {
        position: absolute;
        inset-inline-start: 0.875rem;
        top: calc(50% - 0.5em);
        color: var(--color-text-muted);
    }

    input {
        padding-inline-start: 2.375rem;
    }
}

.tools select {
    width: auto;
    max-width: min(100%, 15rem);
}

.tools span {
    margin-inline-start: auto;
    font-variant-numeric: tabular-nums;
}

.window-row {
    display: grid;
    grid-template-columns: 9.5rem minmax(0, 1fr) 16rem 18.75rem;
    align-items: center;
    gap: 1rem;
    padding: 1rem 1.25rem;
    border-top: 1px solid var(--color-border);

    &.ongoing {
        background: color-mix(in srgb, var(--status-maintenance-bg) 42%, var(--color-surface));
    }

    &:last-child {
        border-end-start-radius: var(--radius-md);
        border-end-end-radius: var(--radius-md);
    }
}

.headings {
    padding-block: 0.5rem;
    background: var(--color-surface-subtle);
    font-weight: var(--weight-medium);

    span:last-child {
        text-align: end;
    }
}

.state {
    justify-self: start;
}

.identity {
    display: grid;
    gap: 0.1875rem;

    a {
        color: var(--color-text);
        font-size: var(--text-name);
        font-weight: var(--weight-semibold);
        line-height: var(--line-name);
        text-decoration: none;

        &:hover {
            color: var(--color-interactive);
            text-decoration: underline;
        }
    }
}

.actions {
    display: grid;
    grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr) repeat(2, var(--control-height));
    width: min(100%, 18.75rem);
    gap: 0.375rem;

    .gizmo-native-button--secondary, .toggle {
        padding-inline: 0.375rem;
    }

    .icon-action {
        width: var(--control-height);
        padding: 0;
    }

    .delete {
        color: var(--status-down-fg);
    }
}

.learn-more {
    width: fit-content;
    min-height: var(--control-height);
    margin-top: 0.5rem;
    gap: 0.375rem;
    color: var(--color-interactive);
}

.confirm-name {
    display: block;
    overflow-wrap: anywhere;
}

@container (max-width: 64rem) {
    .headings {
        display: none;
    }

    .window-row:not(.headings) {
        grid-template-columns: minmax(0, 1fr) 18.75rem;
        gap: 0.375rem 1rem;
    }

    .actions {
        grid-column: 2;
        grid-row: 1 / 4;
    }

    .identity {
        display: flex;
        flex-wrap: wrap;
        align-items: baseline;
        gap: 0.25rem 0.75rem;
    }
}

@container (max-width: 42rem) {
    .window-row:not(.headings) {
        grid-template-columns: minmax(0, 1fr);
        padding: 1rem;
    }

    .actions {
        grid-column: auto;
        grid-row: auto;
        margin-top: 0.375rem;
        gap: 0.25rem;
    }

    .tools {
        gap: 0.5rem;
        padding: 0.875rem 1rem;

        .search {
            flex-basis: 100%;
            max-width: none;
        }

        select {
            flex: 1;
            max-width: none;
        }
    }
}

</style>
