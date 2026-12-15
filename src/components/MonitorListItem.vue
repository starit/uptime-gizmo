<template>
    <div>
        <div
            class="draggable-item"
            :style="depthMargin"
            :class="{ 'drag-over': dragOverCount > 0 }"
            @dragstart="onDragStart"
            @dragenter.prevent="onDragEnter"
            @dragleave.prevent="onDragLeave"
            @dragover.prevent
            @drop.prevent="onDrop"
        >
            <!-- Checkbox -->
            <label v-if="isSelectMode" class="select-input-wrapper">
                <input
                    class="gizmo-native-check__input select-input"
                    type="checkbox"
                    :aria-label="$t('Check/Uncheck') + ' ' + monitor.name"
                    :checked="isSelected(monitor.id)"
                    @click.stop="toggleSelection"
                />
            </label>

            <button
                v-if="hasChildren && !filtersActive"
                type="button"
                class="collapse-padding"
                :aria-expanded="!isCollapsed"
                :aria-label="$t(isCollapsed ? 'monitorInventoryExpandGroup' : 'monitorInventoryCollapseGroup', { name: monitor.name })"
                @click="changeCollapsed"
            >
                <font-awesome-icon icon="chevron-down" class="animated" :class="{ collapsed: isCollapsed }" />
            </button>
            <router-link :to="monitorURL(monitor.id)" class="item" :class="{ 'is-paused': !monitor.active, 'is-current': String(monitor.id) === $route.params.id }">
                <div class="monitor-row" :class="monitorStyle">
                    <!--
                        Reading order for a monitoring tool: what state is it in,
                        what is it, what has it been doing, and only then the
                        reference figure. The percentage used to come first, which
                        put the least changeable number where the eye lands.
                    -->
                    <div class="monitor-row__identity small-padding tw-flex tw-gap-2 tw-items-center">
                        <span class="monitor-row__state" :class="`monitor-row__state--${stateTone}`" :title="stateLabel">
                            <span class="tw-sr-only">{{ stateLabel }}</span>
                        </span>
                        <div class="tw-flex tw-items-center tw-gap-2 tw-flex-1" style="min-width: 0">
                            <div class="tw-flex-1" style="min-width: 0">
                                <div class="monitor-row__name" :title="monitor.name">{{ monitor.name }}</div>
                                <div v-if="monitor.tags.length > 0" class="tags tw-gap-1">
                                    <Tag :item="monitor.tags[0]" size="sm" />
                                    <span v-if="monitor.tags.length > 1" class="tag-count" :title="otherTags">
                                        +{{ monitor.tags.length - 1 }}
                                    </span>
                                </div>
                            </div>
                        </div>
                    </div>
                    <div
                        v-show="$root.userHeartbeatBar == 'normal'"
                        :key="$root.userHeartbeatBar"
                        class="monitor-row__heartbeat"
                    >
                        <HeartbeatBar ref="heartbeatBar" size="small" :monitor-id="monitor.id" />
                    </div>
                    <!--
                        pill=false, so the figure takes this column's colour
                        rather than the monitor's state colour. A green 27% beside
                        a green dot said "fine" about a number that was not; the
                        dot says the state, this says how much.
                    -->
                    <div class="monitor-row__uptime">
                        <Uptime :monitor="monitor" type="24" />
                    </div>
                </div>

                <div v-if="$root.userHeartbeatBar == 'bottom'" class="monitor-row monitor-row--bottom">
                    <div class="bottom-style">
                        <HeartbeatBar ref="heartbeatBar" size="small" :monitor-id="monitor.id" />
                    </div>
                </div>
            </router-link>
        </div>

        <transition name="slide-fade-up">
            <div v-if="hasChildren && (filtersActive || !isCollapsed)" class="childs">
                <MonitorListItem
                    v-for="item in sortedChildMonitorList"
                    :key="item.id"
                    :monitor="item"
                    :filters-active="filtersActive"
                    :isSelectMode="isSelectMode"
                    :isSelected="isSelected"
                    :select="select"
                    :deselect="deselect"
                    :depth="depth + 1"
                    :filter-func="filterFunc"
                    :sort-func="sortFunc"
                />
            </div>
        </transition>
    </div>
</template>

<script>
import HeartbeatBar from "../components/HeartbeatBar.vue";
import Tag from "../components/Tag.vue";
import Uptime from "../components/Uptime.vue";
import { getMonitorRelativeURL } from "../util.ts";

export default {
    name: "MonitorListItem",
    components: {
        Uptime,
        HeartbeatBar,
        Tag,
    },
    props: {
        /** Monitor this represents */
        monitor: {
            type: Object,
            default: null,
        },
        filtersActive: Boolean,
        /** If the user is in select mode */
        isSelectMode: {
            type: Boolean,
            default: false,
        },
        /** How many ancestors are above this monitor */
        depth: {
            type: Number,
            default: 0,
        },
        /** Callback to determine if monitor is selected */
        isSelected: {
            type: Function,
            default: () => {},
        },
        /** Callback fired when monitor is selected */
        select: {
            type: Function,
            default: () => {},
        },
        /** Callback fired when monitor is deselected */
        deselect: {
            type: Function,
            default: () => {},
        },
        /** Function to filter child monitors */
        filterFunc: {
            type: Function,
            default: () => {},
        },
        /** Function to sort child monitors */
        sortFunc: {
            type: Function,
            default: () => {},
        },
    },
    data() {
        return {
            isCollapsed: true,
            dragOverCount: 0,
        };
    },
    computed: {
        otherTags() {
            return this.monitor.tags.slice(1).map((tag) => tag.name).join(", ");
        },
        sortedChildMonitorList() {
            let result = Object.values(this.$root.monitorList);

            // Get children
            result = result.filter((childMonitor) => childMonitor.parent === this.monitor.id);

            // Run filter on children
            result = result.filter(this.filterFunc);

            result.sort(this.sortFunc);

            return result;
        },
        hasChildren() {
            return this.sortedChildMonitorList.length > 0;
        },
        depthMargin() {
            return {
                marginInlineStart: `${16 * Math.min(this.depth, 3)}px`,
            };
        },
        /**
         * The state to show at the start of the row.
         * @returns {string} a tone name matching the status tokens
         */
        stateTone() {
            if (!this.monitor.active) {
                return "paused";
            }
            const beat = this.$root.lastHeartbeatList?.[this.monitor.id];
            return { 0: "down", 1: "up", 2: "pending", 3: "maintenance" }[beat?.status] ?? "unknown";
        },

        /**
         * The same state in words, for anyone not reading the colour.
         * @returns {string} translated status name
         */
        stateLabel() {
            return {
                up: this.$t("Up"),
                down: this.$t("Down"),
                pending: this.$t("Pending"),
                maintenance: this.$t("statusMaintenance"),
                paused: this.$t("pauseDashboardHome"),
                unknown: this.$t("Unknown"),
            }[this.stateTone];
        },

        monitorStyle() {
            return {
                "monitor-row--split": this.$root.userHeartbeatBar === "normal",
                "monitor-row--uptime-end": this.$root.userHeartbeatBar !== "normal",
            };
        },
    },
    beforeMount() {
        // Always unfold if monitor is accessed directly
        if (this.monitor.childrenIDs.includes(parseInt(this.$route.params.id))) {
            this.isCollapsed = false;
            return;
        }

        // Set collapsed value based on local storage
        let storage = window.localStorage.getItem("monitorCollapsed");
        if (storage === null) {
            return;
        }

        let storageObject = JSON.parse(storage);
        if (storageObject[`monitor_${this.monitor.id}`] == null) {
            return;
        }

        this.isCollapsed = storageObject[`monitor_${this.monitor.id}`];
    },
    methods: {
        /**
         * Changes the collapsed value of the current monitor and saves
         * it to local storage
         * @returns {void}
         */
        changeCollapsed() {
            this.isCollapsed = !this.isCollapsed;

            // Save collapsed value into local storage
            let storage = window.localStorage.getItem("monitorCollapsed");
            let storageObject = {};
            if (storage !== null) {
                storageObject = JSON.parse(storage);
            }
            storageObject[`monitor_${this.monitor.id}`] = this.isCollapsed;

            window.localStorage.setItem("monitorCollapsed", JSON.stringify(storageObject));
        },
        /**
         * Initializes the drag operation if the monitor is draggable.
         * @param {DragEvent} event - The dragstart event triggered by the browser.
         * @returns {void} This method does not return anything.
         */
        onDragStart(event) {
            try {
                event.dataTransfer.setData("text/monitor-id", String(this.monitor.id));
                event.dataTransfer.effectAllowed = "move";
            } catch (e) {
                // ignore
            }
        },

        onDragEnter(event) {
            if (this.monitor.type !== "group") {
                return;
            }

            this.dragOverCount++;
        },

        onDragLeave(event) {
            if (this.monitor.type !== "group") {
                return;
            }

            this.dragOverCount = Math.max(0, this.dragOverCount - 1);
        },

        async onDrop(event) {
            this.dragOverCount = 0;

            // Only groups accept drops
            if (this.monitor.type !== "group") {
                return;
            }

            const draggedId = event.dataTransfer.getData("text/monitor-id");
            if (!draggedId) {
                return;
            }

            const draggedMonitorId = parseInt(draggedId);
            if (isNaN(draggedMonitorId) || draggedMonitorId === this.monitor.id) {
                return;
            }

            const draggedMonitor = this.$root.monitorList[draggedMonitorId];
            if (!draggedMonitor) {
                return;
            }

            // Save original parent so we can revert locally if server returns error
            const originalParent = draggedMonitor.parent;

            // Prepare a full monitor object (clone) and set new parent
            const monitorToSave = JSON.parse(JSON.stringify(draggedMonitor));
            monitorToSave.parent = this.monitor.id;

            // Optimistically update local state so UI updates immediately
            this.$root.monitorList[draggedMonitorId].parent = this.monitor.id;

            // Send updated monitor state via socket
            try {
                this.$root.getSocket().emit("editMonitor", monitorToSave, (res) => {
                    if (!res || !res.ok) {
                        // Revert local change on error
                        if (this.$root.monitorList[draggedMonitorId]) {
                            this.$root.monitorList[draggedMonitorId].parent = originalParent;
                        }
                        if (res && res.msg) {
                            this.$root.toastError(res.msg);
                        }
                    } else {
                        this.$root.toastRes(res);
                    }
                });
            } catch (e) {
                // revert on exception
                if (this.$root.monitorList[draggedMonitorId]) {
                    this.$root.monitorList[draggedMonitorId].parent = originalParent;
                }
            }
        },
        /**
         * Get URL of monitor
         * @param {number} id ID of monitor
         * @returns {string} Relative URL of monitor
         */
        monitorURL(id) {
            return getMonitorRelativeURL(id);
        },
        /**
         * Toggle selection of monitor
         * @returns {void}
         */
        toggleSelection() {
            if (this.isSelected(this.monitor.id)) {
                this.deselect(this.monitor.id);
            } else {
                this.select(this.monitor.id);
            }
        },
    },
};
</script>

<style lang="scss" scoped>
.small-padding {
    min-width: 0;
}

.monitor-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-items: center;
    gap: 0.75rem;
}

/*
 * Name takes leftover width. The bar is a compact sparkline, not a second
 * title; a 7rem column left about six characters on a typical rail.
 */
.monitor-row--split {
    grid-template-columns: minmax(0, 1fr) 4.25rem auto;
    gap: 0.5rem;
}

.monitor-row--uptime-end {
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 0.5rem;
}

.monitor-row__name {
    /* stylelint-disable-next-line value-no-vendor-prefix -- the two-line clamp needs the legacy box display; no unprefixed equivalent is honoured by Safari or Firefox yet */
    display: -webkit-box;
    overflow: hidden;
    overflow-wrap: anywhere;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    line-height: 1.25;
}

.monitor-row__uptime {
    color: var(--color-text-muted);
    font-size: 0.8rem;
    font-variant-numeric: tabular-nums;
    text-align: end;

}

/* Current state, before the name: the first thing a monitoring list should say. */
.monitor-row__state {
    flex: none;
    width: 0.5rem;
    height: 0.5rem;
    border-radius: 50%;
    background: var(--color-border-strong);
}

.monitor-row__state--up { background: var(--status-up); }
.monitor-row__state--down { background: var(--status-down); }
.monitor-row__state--pending { background: var(--status-degraded); }
.monitor-row__state--maintenance { background: var(--status-maintenance); }
.monitor-row__state--unknown { background: var(--status-unknown); }

.monitor-row__state--paused {
    background: transparent;
    box-shadow: inset 0 0 0 2px var(--color-border-strong);
}

.monitor-row__identity,
.monitor-row__heartbeat { min-width: 0; }
.monitor-row--bottom { margin-top: 0.375rem; }


.tags {
    margin-top: 0.15rem;
    padding-left: 0;
    display: flex;
    align-items: center;
    gap: 0.2rem;
    overflow: hidden;

    /* Quieter than the name they belong to. */
    font-size: 0.75rem;
}

.tag-count {
    flex: none;
    color: var(--color-text-muted);
    font-variant-numeric: tabular-nums;
}

.collapsed {
    transform: rotate(-90deg);
}

.animated {
    transition: transform 0.2s ease-in;
}

.select-input-wrapper,
.collapse-padding {
    display: grid;
    place-items: center;
    flex: 0 0 2.5rem;
    min-height: 2.5rem;
    color: var(--color-text-muted);
}

.collapse-padding:hover {
    color: var(--color-interactive);
    background: var(--color-surface-hover);
    border-radius: var(--radius-sm);
}

.drag-over {
    outline: 2px dashed var(--color-interactive);
    outline-offset: 2px;
    border-radius: var(--radius-md);
    background-color: var(--color-interactive-subtle);
}

.monitor-list .drag-over .item {
    background: var(--color-interactive-subtle);
}

.draggable-item {
    display: flex;
    align-items: center;
    cursor: grab;
    position: relative;

    .item {
        display: block;
        flex: 1;
        min-width: 0;
        margin-block: 0.125rem;
        padding: 0.625rem 0.5rem;
        font-size: 0.9375rem;
        container-type: inline-size;
        color: var(--color-text);
        background: var(--color-surface);
        border: 1px solid transparent;
        border-radius: var(--radius-md);
        transition: background-color 160ms ease, border-color 160ms ease;

        &:hover {
            color: var(--color-text);
            background: var(--color-surface-hover);
            border-color: var(--color-border);
        }

        &.is-current {
            color: var(--color-interactive);
            background: var(--color-interactive-subtle);
        }

        &.is-paused {
            color: var(--color-text-muted);
        }
    }
}

@container (max-width: 14rem) {
    .monitor-row--split {
        grid-template-columns: minmax(0, 1fr) auto;
    }

    .monitor-row__heartbeat {
        grid-column: 1 / -1;
        grid-row: 2;
    }
}

.bottom-style {
    margin-left: -0.625rem;
    margin-top: 0.375rem;
}
</style>
