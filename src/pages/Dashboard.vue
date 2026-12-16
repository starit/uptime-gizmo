<template>
    <div class="dashboard-shell" :class="{ 'has-rail': showMonitorRail, 'dashboard-shell--inventory': isInventoryPage }">
        <aside v-if="showMonitorRail" class="monitor-rail" :aria-label="$t('monitorInventory')">
            <div class="monitor-rail-action">
                <span class="rail-title">{{ $t("monitorInventory") }}</span>
                <router-link v-if="showAdd" to="/add" class="gizmo-native-button gizmo-native-button--primary">
                    <font-awesome-icon icon="plus" />
                    {{ $t("Add New Monitor") }}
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
        showAdd() {
            return this.$route.name !== "DashboardHome" || Object.keys(this.$root.monitorList).length > 0;
        },
        hasMonitorNavigation() {
            return !this.$root.isMobile && !this.isInventoryPage && !this.$route.path.startsWith("/settings")
                && ![ "/manage-status-page", "/add-status-page" ].includes(this.$route.path);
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
        grid-template-columns: clamp(20rem, 24vw, 23rem) minmax(0, 1fr);
        gap: clamp(1rem, 1.6vw, 1.75rem);
        width: min(100% - 2rem, 1580px);
    }
}

.dashboard-shell--inventory {
    width: min(100% - 2rem, 1680px);
}

.monitor-rail {
    position: sticky;
    top: calc(var(--app-header-height) + 1rem);
    align-self: start;
    display: flex;
    flex-direction: column;
    min-height: 0;
    max-height: calc(100dvh - var(--app-header-height) - 2rem);
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
}

.monitor-rail-action,
.monitor-picker {
    display: flex;
    gap: 0.5rem;
    align-items: center;
    justify-content: space-between;
}

.monitor-rail-action {
    padding: 0.875rem 1rem 0;
}

.rail-title {
    color: var(--color-text);
    font-weight: var(--weight-semibold);
    font-size: 1.0625rem;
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
