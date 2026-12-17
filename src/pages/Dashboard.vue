<template>
    <div class="dashboard-shell" :class="{ 'has-rail': showMonitorRail, 'dashboard-shell--inventory': isInventoryPage }">
        <aside v-if="showMonitorRail" class="monitor-rail" :aria-label="$t('monitorInventory')">
            <div class="monitor-rail-action">
                <h2 class="rail-title">
                    {{ $t("monitorInventory") }}
                    <span v-if="$root.monitorListLoaded">{{ monitorCount }}</span>
                </h2>
                <router-link to="/list" class="rail-all">{{ $t("viewAllMonitors") }}</router-link>
                <router-link v-if="showAdd" to="/add" class="rail-add" :aria-label="$t('Add New Monitor')" :title="$t('Add New Monitor')">
                    <font-awesome-icon icon="plus" />
                </router-link>
            </div>
            <MonitorList :scrollbar="true" />
        </aside>

        <section ref="container" class="workspace-canvas">
            <div v-if="useMonitorPicker" class="monitor-picker">
                <button
                    type="button"
                    class="gizmo-native-button gizmo-native-button--secondary"
                    aria-haspopup="dialog"
                    @click="pickerOpen = true"
                >
                    <font-awesome-icon icon="list" />
                    {{ $t("monitorInventory") }}
                </button>
                <router-link v-if="showAdd" to="/add" class="gizmo-native-button gizmo-native-button--primary">
                    <font-awesome-icon icon="plus" />
                    {{ $t("Add New Monitor") }}
                </router-link>
                <GizmoDialog v-model:open="pickerOpen" :title="$t('monitorInventory')" :close-label="$t('Close')" size="sm">
                    <div class="picker-list">
                        <MonitorList :scrollbar="true" />
                    </div>
                </GizmoDialog>
            </div>
            <router-view :key="workspaceKey" :calculatedHeight="height" />
        </section>
    </div>
</template>

<script>
import MonitorList from "../components/MonitorList.vue";
import GizmoDialog from "../components/gizmo/GizmoDialog.vue";

export default {
    components: {
        MonitorList,
        GizmoDialog,
    },
    data() {
        return {
            height: 0,
            pickerOpen: false,
        };
    },
    computed: {
        workspaceKey() {
            // Settings keeps its menu and search across pages, but keys each form separately.
            if (this.$route.path.startsWith("/settings")) {
                return "/settings";
            }
            return this.isInventoryPage ? this.$route.path : this.$route.fullPath;
        },
        isInventoryPage() {
            return this.$route.path === "/list";
        },
        monitorCount() {
            return Object.keys(this.$root.monitorList).length;
        },
        showAdd() {
            return this.$route.name !== "DashboardHome" || this.monitorCount > 0;
        },
        hasMonitorNavigation() {
            return !this.$root.isMobile && !this.isInventoryPage && !this.$route.path.startsWith("/settings")
                && ![ "/manage-status-page", "/add-status-page", "/add-maintenance" ].includes(this.$route.path)
                && !this.$route.path.startsWith("/maintenance");
        },
        showMonitorRail() {
            return this.hasMonitorNavigation && this.$root.windowWidth >= 1120;
        },
        useMonitorPicker() {
            return this.hasMonitorNavigation && !this.showMonitorRail;
        },
    },
    watch: {
        "$route.fullPath"() {
            this.pickerOpen = false;
        },
        useMonitorPicker() {
            this.pickerOpen = false;
        },
    },
    mounted() {
        this.height = this.$refs.container.offsetHeight;
    },
};
</script>

<style lang="scss" scoped>
.dashboard-shell {
    width: min(100% - 2rem, 1240px);
    margin: 0 auto;

    &.has-rail {
        display: grid;
        grid-template-columns: 20rem minmax(0, 1fr);
        width: 100%;

        .workspace-canvas {
            width: 100%;
            max-width: 82rem;
            margin-inline: auto;
            padding: 1.375rem clamp(1.25rem, 2vw, 1.75rem);
        }
    }
}

.dashboard-shell--inventory {
    width: min(100% - 2rem, 1680px);
}

.monitor-rail {
    position: sticky;
    top: var(--app-header-height);
    align-self: start;
    display: flex;
    flex-direction: column;
    min-width: 0;
    height: calc(100dvh - var(--app-header-height));
    background: var(--color-surface);
    border-inline-end: 1px solid var(--color-border);
}

.monitor-rail-action,
.monitor-picker {
    display: flex;
    gap: 0.5rem;
    align-items: center;
    justify-content: space-between;
}

.monitor-rail-action {
    padding-top: 0.75rem;
    padding-inline: 1.25rem 0.75rem;
    gap: 0.25rem;
}

.rail-title {
    min-width: 0;
    margin: 0;
    font-size: 1.0625rem;

    span {
        margin-inline-start: 0.25rem;
        font-size: var(--text-ui);
        font-weight: var(--weight-normal);
        font-variant-numeric: tabular-nums;
        color: var(--color-text-muted);
    }
}

.rail-all, .rail-add {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: var(--control-height);
    border-radius: var(--radius-sm);
    color: var(--color-interactive);
    font-size: var(--text-ui);
    font-weight: var(--weight-medium);
    text-decoration: none;

    &:hover {
        background: var(--color-interactive-subtle);
    }
}

.rail-all {
    margin-inline-start: auto;
    padding-inline: 0.375rem;
    white-space: nowrap;
}

.rail-add {
    width: var(--control-height);
    flex: none;
}

.monitor-picker {
    margin-bottom: 1rem;
}

.picker-list {
    display: flex;
    flex-direction: column;
    max-height: 65dvh;
}

.workspace-canvas {
    min-width: 0;
}

@media (max-width: 767.98px) {
    .dashboard-shell {
        width: calc(100% - 1.5rem);
    }
}
</style>
