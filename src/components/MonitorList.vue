<template>
    <div class="monitor-list-panel">
        <div class="list-header">
            <div class="filter-row">
                <div class="search-wrapper">
                    <font-awesome-icon class="search-hint" icon="search" />
                    <button v-if="searchText" type="button" class="search-icon" :aria-label="$t('monitorInventoryClearSearch')" @click="clearSearchText">
                        <font-awesome-icon icon="times" />
                    </button>
                    <form @submit.prevent>
                        <input
                            v-model="searchText"
                            class="gizmo-native-control search-input"
                            :class="{ 'has-query': searchText }"
                            :placeholder="$t('Search...')"
                            :aria-label="$t('Search monitored sites')"
                            autocomplete="off"
                        />
                    </form>
                </div>

                <GizmoIconButton
                    class="toggle-filters"
                    :class="{ active: filterCount }"
                    :label="filterCount ? $t('monitorFilters') + ' (' + filterCount + ')' : $t('monitorFilters')"
                    :title="$t('monitorFilters')"
                    :aria-expanded="filtersOpen"
                    @click="filtersOpen = !filtersOpen"
                >
                    <font-awesome-icon icon="filter" />
                    <span v-if="filterCount" class="filter-count">{{ filterCount }}</span>
                </GizmoIconButton>
                <label class="select-all" :title="selectAll ? $t('deselectAllMonitorsAria') : $t('selectAllMonitorsAria')">
                    <input
                        v-model="selectAll"
                        class="gizmo-native-check__input"
                        type="checkbox"
                        :disabled="!sortedMonitorList.length && !selectMode"
                        :aria-label="selectAll ? $t('deselectAllMonitorsAria') : $t('selectAllMonitorsAria')"
                    />
                </label>
            </div>

            <div v-show="filtersOpen" class="filters-group">
                <MonitorListFilter
                    :filterState="filterState"
                    :allCollapsed="allGroupsCollapsed"
                    :hasGroups="!filtersActive && groupMonitors.length >= 2"
                    @update-filter="updateFilter"
                    @toggle-collapse-all="toggleCollapseAll"
                />
            </div>

            <div v-if="selectMode" class="selection-row">
                <button class="gizmo-native-button gizmo-native-button--secondary" @click="cancelSelectMode">
                    {{ $t("Cancel") }}
                </button>
                <div class="actions-wrapper">
                    <GizmoMenu align="end">
                        <template #trigger>
                            <button
                                class="gizmo-native-button gizmo-native-button--secondary"
                                type="button"
                                :aria-label="$t('Actions')"
                                :disabled="bulkActionInProgress || !selectedMonitorCount"
                            >
                                {{ $t("Actions") }}
                            </button>
                        </template>
                        <GizmoMenuItem @select="pauseDialog">
                            <font-awesome-icon icon="pause" />
                            {{ $t("Pause") }}
                        </GizmoMenuItem>
                        <GizmoMenuItem @select="resumeSelected">
                            <font-awesome-icon icon="play" />
                            {{ $t("Resume") }}
                        </GizmoMenuItem>
                        <GizmoMenuItem variant="danger" @select="$refs.confirmDelete.show()">
                            <font-awesome-icon icon="trash" />
                            {{ $t("Delete") }}
                        </GizmoMenuItem>
                    </GizmoMenu>
                </div>
                <span class="selected-count">
                    {{ $t("selectedMonitorCountMsg", selectedMonitorCount) }}
                </span>
            </div>
        </div>
        <div
            ref="monitorList"
            class="monitor-list tw-px-2"
            :class="{ scrollbar: scrollbar }"
            data-testid="monitor-list"
        >
            <div v-if="!$root.monitorListLoaded" class="tw-p-3" role="status">{{ $t("Loading...") }}</div>
            <div v-else-if="Object.keys($root.monitorList).length === 0" class="tw-text-center tw-mt-3">
                {{ $t("No Monitors, please") }}
                <router-link to="/add">{{ $t("add one") }}</router-link>
            </div>
            <div v-else-if="!sortedMonitorList.length" class="tw-p-3 tw-text-sm" role="status">
                {{ $t("monitorInventoryEmpty") }}
            </div>

            <MonitorListItem
                v-for="item in sortedMonitorList"
                :key="`${item.id}-${collapseKey}`"
                :monitor="item"
                :filters-active="filtersActive"
                :isSelectMode="selectMode"
                :isSelected="isSelected"
                :select="select"
                :deselect="deselect"
                :filter-func="filterFunc"
                :sort-func="sortFunc"
            />
        </div>
    </div>

    <Confirm ref="confirmPause" :yes-text="$t('Yes')" :no-text="$t('No')" @yes="pauseSelected">
        {{ $t("pauseMonitorMsg") }}
    </Confirm>

    <Confirm ref="confirmDelete" btn-style="btn-danger" :yes-text="$t('Yes')" :no-text="$t('No')" @yes="deleteSelected">
        {{ $t("deleteMonitorsMsg") }}
    </Confirm>
</template>

<script>
import Confirm from "../components/Confirm.vue";
import MonitorListItem from "../components/MonitorListItem.vue";
import MonitorListFilter from "./MonitorListFilter.vue";
import GizmoIconButton from "./gizmo/GizmoIconButton.vue";
import GizmoMenu from "./gizmo/GizmoMenu.vue";
import GizmoMenuItem from "./gizmo/GizmoMenuItem.vue";
import { getMonitorRelativeURL } from "../util.ts";

export default {
    components: {
        GizmoIconButton,
        GizmoMenu,
        GizmoMenuItem,
        Confirm,
        MonitorListItem,
        MonitorListFilter,
    },
    props: {
        /** Should the scrollbar be shown */
        scrollbar: {
            type: Boolean,
        },
    },
    data() {
        return {
            searchText: "",
            filtersOpen: false,
            selectMode: false,
            selectedMonitors: {},
            bulkActionInProgress: false,
            filterState: {
                status: null,
                active: null,
                tags: null,
            },
            collapseKey: 0,
        };
    },
    computed: {
        /**
         * Returns a sorted list of monitors based on the applied filters and search text.
         * @returns {Array} The sorted list of monitors.
         */
        sortedMonitorList() {
            let result = Object.values(this.$root.monitorList);

            result = result.filter((monitor) => {
                // The root list does not show children
                if (monitor.parent !== null) {
                    return false;
                }
                return true;
            });

            result = result.filter(this.filterFunc);

            result.sort(this.sortFunc);

            return result;
        },

        selectableMonitors() {
            return this.filtersActive
                ? Object.values(this.$root.monitorList).filter(this.matchesFilters)
                : this.sortedMonitorList;
        },

        selectedMonitorCount() {
            return Object.keys(this.selectedMonitors).length;
        },

        filterCount() {
            return Object.values(this.filterState).reduce((count, values) => count + (values?.length || 0), 0);
        },

        /**
         * Determines if any filters are active.
         * @returns {boolean} True if any filter is active, false otherwise.
         */
        filtersActive() {
            return this.filterCount > 0 || this.searchText !== "";
        },

        /**
         * Gets all group monitors that have children at any nesting level
         * @returns {Array} Array of group monitors with children
         */
        groupMonitors() {
            const monitors = Object.values(this.$root.monitorList);
            return monitors.filter((m) => m.type === "group" && monitors.some((child) => child.parent === m.id));
        },

        /**
         * Determines if all groups are collapsed.
         * Note: collapseKey is included to force re-computation when toggleCollapseAll()
         * updates localStorage, since Vue cannot detect localStorage changes.
         * @returns {boolean} True if all groups are collapsed
         */
        allGroupsCollapsed() {
            // collapseKey forces this computed to re-evaluate after localStorage updates
            if (this.collapseKey < 0 || this.groupMonitors.length === 0) {
                return true;
            }

            const storage = window.localStorage.getItem("monitorCollapsed");
            if (storage === null) {
                return true; // Default is collapsed
            }

            const storageObject = JSON.parse(storage);
            return this.groupMonitors.every((group) => storageObject[`monitor_${group.id}`] !== false);
        },
        selectAll: {
            get() {
                return this.selectableMonitors.length > 0 && this.selectableMonitors.every((item) => this.isSelected(item.id));
            },
            set(checked) {
                this.selectMode = checked;
                this.selectedMonitors = checked
                    ? Object.fromEntries(this.selectableMonitors.map((item) => [item.id, true]))
                    : {};
            },
        },
    },
    methods: {
        /**
         * Get URL of monitor
         * @param {number} id ID of monitor
         * @returns {string} Relative URL of monitor
         */
        monitorURL(id) {
            return getMonitorRelativeURL(id);
        },
        /**
         * Clear the search bar
         * @returns {void}
         */
        clearSearchText() {
            this.searchText = "";
        },
        /**
         * Update the MonitorList Filter
         * @param {object} newFilter Object with new filter
         * @returns {void}
         */
        updateFilter(newFilter) {
            this.filterState = newFilter;
        },
        /**
         * Toggle collapse state for all group monitors
         * If collapsing all groups while viewing a nested group, navigate to its root parent
         * @returns {void}
         */
        toggleCollapseAll() {
            const shouldCollapse = !this.allGroupsCollapsed;

            let storageObject = {};
            const storage = window.localStorage.getItem("monitorCollapsed");
            if (storage !== null) {
                storageObject = JSON.parse(storage);
            }

            this.groupMonitors.forEach((group) => {
                storageObject[`monitor_${group.id}`] = shouldCollapse;
            });

            window.localStorage.setItem("monitorCollapsed", JSON.stringify(storageObject));

            // If collapsing all and currently viewing a nested group, navigate to root parent
            if (shouldCollapse) {
                const currentMonitorId = parseInt(this.$route.params.id);
                const currentMonitor = this.$root.monitorList[currentMonitorId];

                if (currentMonitor && currentMonitor.parent !== null) {
                    // Find the root parent by traversing up the hierarchy
                    let rootParentId = currentMonitor.parent;
                    let rootParent = this.$root.monitorList[rootParentId];

                    while (rootParent && rootParent.parent !== null) {
                        rootParentId = rootParent.parent;
                        rootParent = this.$root.monitorList[rootParentId];
                    }

                    // Navigate to the root parent, then increment collapseKey to force re-render
                    this.$router.push(getMonitorRelativeURL(rootParentId)).finally(() => {
                        this.collapseKey++;
                    });
                    return;
                }
            }

            this.collapseKey++;
        },
        /**
         * Deselect a monitor
         * @param {number} id ID of monitor
         * @returns {void}
         */
        deselect(id) {
            delete this.selectedMonitors[id];
        },
        /**
         * Select a monitor
         * @param {number} id ID of monitor
         * @returns {void}
         */
        select(id) {
            this.selectedMonitors[id] = true;
        },
        /**
         * Determine if monitor is selected
         * @param {number} id ID of monitor
         * @returns {bool} Is the monitor selected?
         */
        isSelected(id) {
            return id in this.selectedMonitors;
        },
        /**
         * Disable select mode and reset selection
         * @returns {void}
         */
        cancelSelectMode() {
            this.selectMode = false;
            this.selectedMonitors = {};
        },
        /**
         * Show dialog to confirm pause
         * @returns {void}
         */
        pauseDialog() {
            this.$refs.confirmPause.show();
        },
        /**
         * Pause each selected monitor
         * @returns {void}
         */
        pauseSelected() {
            if (this.bulkActionInProgress) {
                return;
            }

            const activeMonitors = Object.keys(this.selectedMonitors).filter((id) => this.$root.monitorList[id].active);

            if (activeMonitors.length === 0) {
                this.$root.toastError(this.$t("noMonitorsPausedMsg"));
                return;
            }

            this.bulkActionInProgress = true;
            activeMonitors.forEach((id) => this.$root.getSocket().emit("pauseMonitor", id, () => {}));
            this.$root.toastSuccess(this.$t("pausedMonitorsMsg", activeMonitors.length));
            this.bulkActionInProgress = false;
            this.cancelSelectMode();
        },
        /**
         * Resume each selected monitor
         * @returns {void}
         */
        resumeSelected() {
            if (this.bulkActionInProgress) {
                return;
            }

            const inactiveMonitors = Object.keys(this.selectedMonitors).filter(
                (id) => !this.$root.monitorList[id].active
            );

            if (inactiveMonitors.length === 0) {
                this.$root.toastError(this.$t("noMonitorsResumedMsg"));
                return;
            }

            this.bulkActionInProgress = true;
            inactiveMonitors.forEach((id) => this.$root.getSocket().emit("resumeMonitor", id, () => {}));
            this.$root.toastSuccess(this.$t("resumedMonitorsMsg", inactiveMonitors.length));
            this.bulkActionInProgress = false;
            this.cancelSelectMode();
        },
        /**
         * Delete each selected monitor
         * @returns {Promise<void>}
         */
        async deleteSelected() {
            if (this.bulkActionInProgress) {
                return;
            }

            const monitorIds = Object.keys(this.selectedMonitors);

            this.bulkActionInProgress = true;
            let successCount = 0;
            let errorCount = 0;

            for (const id of monitorIds) {
                try {
                    await new Promise((resolve, reject) => {
                        this.$root.getSocket().emit("deleteMonitor", id, false, (res) => {
                            if (res.ok) {
                                successCount++;
                                resolve();
                            } else {
                                errorCount++;
                                reject();
                            }
                        });
                    });
                } catch (error) {
                    // Error already counted
                }
            }

            this.bulkActionInProgress = false;

            if (successCount > 0) {
                this.$root.toastSuccess(this.$t("deletedMonitorsMsg", successCount));
            }
            if (errorCount > 0) {
                this.$root.toastError(this.$t("bulkDeleteErrorMsg", errorCount));
            }

            this.cancelSelectMode();
        },
        /**
         * Whether a monitor should be displayed based on the filters
         * @param {object} monitor Monitor to check
         * @returns {boolean} Should the monitor be displayed
         */
        filterFunc(monitor) {
            if (this.matchesFilters(monitor)) {
                return true;
            }
            // Group monitors bypass filter if at least 1 of children matched
            return monitor.type === "group" && Object.values(this.$root.monitorList).some(
                (child) => child.parent === monitor.id && this.filterFunc(child)
            );
        },
        matchesFilters(monitor) {
            // filter by search text
            // finds monitor name, tag name or tag value
            let searchTextMatch = true;
            if (this.searchText !== "") {
                const loweredSearchText = this.searchText.toLowerCase();
                searchTextMatch =
                    monitor.name.toLowerCase().includes(loweredSearchText) ||
                    monitor.tags.find(
                        (tag) =>
                            tag.name.toLowerCase().includes(loweredSearchText) ||
                            tag.value?.toLowerCase().includes(loweredSearchText)
                    );
            }

            // filter by status
            let statusMatch = true;
            if (this.filterState.status != null && this.filterState.status.length > 0) {
                statusMatch = this.filterState.status.includes(this.$root.lastHeartbeatList[monitor.id]?.status ?? -1);
            }

            // filter by active
            let activeMatch = true;
            if (this.filterState.active != null && this.filterState.active.length > 0) {
                activeMatch = this.filterState.active.includes(Boolean(monitor.active));
            }

            // filter by tags
            let tagsMatch = true;
            if (this.filterState.tags != null && this.filterState.tags.length > 0) {
                tagsMatch =
                    monitor.tags
                        .map((tag) => tag.tag_id) // convert to array of tag IDs
                        .filter((monitorTagId) => this.filterState.tags.includes(monitorTagId)).length > 0; // perform Array Intersaction between filter and monitor's tags
            }

            return searchTextMatch && statusMatch && activeMatch && tagsMatch;
        },
        /**
         * Function used in Array.sort to order monitors in a list.
         * @param {*} m1 monitor 1
         * @param {*} m2 monitor 2
         * @returns {number} -1, 0 or 1
         */
        sortFunc(m1, m2) {
            if (m1.active !== m2.active) {
                if (m1.active === false) {
                    return 1;
                }

                if (m2.active === false) {
                    return -1;
                }
            }

            if (m1.weight !== m2.weight) {
                if (m1.weight > m2.weight) {
                    return -1;
                }

                if (m1.weight < m2.weight) {
                    return 1;
                }
            }

            return m1.name.localeCompare(m2.name);
        },
    },
};
</script>

<style lang="scss" scoped>
.monitor-list-panel {
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
    flex-direction: column;
}

.list-header {
    flex: 0 0 auto;
    padding-block: 0.5rem;
    padding-inline: 1.25rem 0.75rem;
    display: flex;
    flex-direction: column;
    gap: 0.625rem;
}

.filter-row {
    display: flex;
    align-items: center;
    gap: 0.125rem;
    width: 100%;

    .select-all {
        display: grid;
        place-items: center;
        flex: 0 0 2.5rem;
        min-height: 2.5rem;
        cursor: pointer;
    }
}

.toggle-filters {
    position: relative;
    color: var(--color-text-muted);

    &.active,
    &[aria-expanded="true"] {
        background: var(--color-interactive-subtle);
        color: var(--color-interactive);
    }
}

.filter-count {
    position: absolute;
    inset-inline-end: 0;
    top: 0;
    padding-inline: 0.25rem;
    font-size: 0.75rem;
    line-height: 1rem;
    color: var(--color-text);
    background: var(--color-surface-subtle);
    border-radius: var(--radius-sm);
}

.filters-group {
    display: flex;
    align-items: center;
    gap: 0.5rem;

    :deep(.filter-dropdown-status) {
        justify-content: space-between;
        min-width: 0;
        flex: 1 1 auto;
    }
}

.actions-wrapper {
    display: flex;
    align-items: center;
}

.selection-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    width: 100%;
}

.selected-count {
    font-size: var(--text-meta);
    overflow-wrap: anywhere;
    color: var(--color-interactive);
}

.search-wrapper {
    position: relative;
    flex: 1;
    min-width: 0;
}

.search-icon,
.search-hint {
    position: absolute;
    color: var(--color-text-muted);
}

.search-icon {
    inset-inline-end: 0;
    width: 2.5rem;
    height: 2.5rem;

    &:hover {
        color: var(--color-interactive);
    }
}

.search-hint {
    inset-inline-start: 0.75rem;
    top: 0.8125rem;
    font-size: 0.875rem;
    pointer-events: none;
}

.search-input {
    padding-inline-start: 2.25rem;
    background: var(--color-surface-subtle);
    border-color: var(--color-border);

    &.has-query { padding-inline-end: 2.5rem; }

    &:focus { background: var(--color-surface); }
}

.monitor-list {
    flex: 1 1 auto;
    min-height: 0;
    height: auto;
    overflow-y: auto;
    padding-bottom: 0.75rem;
}

</style>
