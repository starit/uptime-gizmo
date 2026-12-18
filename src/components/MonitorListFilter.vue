<template>
    <div class="monitor-list-filter">
        <MonitorListFilterDropdown :label="$t('Status')" :filter-active="!!(filterState.status?.length || filterState.active?.length)">
            <template #status>
                <Status v-if="filterState.status?.length === 1" :status="filterState.status[0]" />
                <span v-else-if="!filterState.status?.length && filterState.active?.length === 1">
                    {{ filterState.active[0] ? $t("Running") : $t("filterActivePaused") }}
                </span>
                <span v-else>{{ $t("Status") }}</span>
            </template>
            <template #dropdown>
                <button
                    v-for="item in statuses"
                    :key="item.key"
                    class="gizmo-menu__item"
                    type="button"
                    :aria-pressed="!!filterState.status?.includes(item.value)"
                    @click="toggleFilter('status', item.value)"
                >
                    <Status :status="item.value" />
                    <span>{{ $root.stats[item.key] }}</span>
                    <font-awesome-icon v-if="filterState.status?.includes(item.value)" icon="check" />
                </button>
                <hr class="filter-dropdown-divider" />
                <button
                    v-for="active in [true, false]"
                    :key="String(active)"
                    class="gizmo-menu__item"
                    type="button"
                    :aria-pressed="!!filterState.active?.includes(active)"
                    @click="toggleFilter('active', active)"
                >
                    <span>{{ active ? $t("Running") : $t("filterActivePaused") }}</span>
                    <span>{{ active ? $root.stats.active : $root.stats.pause }}</span>
                    <font-awesome-icon v-if="filterState.active?.includes(active)" icon="check" />
                </button>
            </template>
        </MonitorListFilterDropdown>
        <MonitorListFilterDropdown :label="$t('Tags')" :filter-active="!!filterState.tags?.length" @open-menu="getExistingTags">
            <template #status>
                <Tag v-if="selectedTag" :item="selectedTag" size="sm" :constrained="true" />
                <span v-else>{{ $t("Tags") }}</span>
            </template>
            <template #dropdown>
                <button
                    v-for="tag in tagsList"
                    :key="tag.id"
                    class="gizmo-menu__item"
                    type="button"
                    :aria-pressed="!!filterState.tags?.includes(tag.id)"
                    @click="toggleFilter('tags', tag.id)"
                >
                    <Tag :item="tag" size="sm" :constrained="true" />
                    <span>{{ getTaggedMonitorCount(tag) }}</span>
                    <font-awesome-icon v-if="filterState.tags?.includes(tag.id)" icon="check" />
                </button>
                <div v-if="!tagsList.length" class="gizmo-menu__item">{{ $t("No tags found.") }}</div>
            </template>
        </MonitorListFilterDropdown>
        <button
            v-if="hasGroups"
            type="button"
            class="gizmo-native-button gizmo-native-button--secondary btn-collapse-all"
            :title="allCollapsed ? $t('Expand All Groups') : $t('Collapse All Groups')"
            @click="$emit('toggle-collapse-all')"
        >
            <font-awesome-icon :icon="allCollapsed ? 'folder' : 'folder-open'" fixed-width />
        </button>
    </div>
</template>

<script>
import { DOWN, MAINTENANCE, PENDING, UP } from "../util.ts";
import MonitorListFilterDropdown from "./MonitorListFilterDropdown.vue";
import Status from "./Status.vue";
import Tag from "./Tag.vue";

export default {
    components: {
        MonitorListFilterDropdown,
        Status,
        Tag,
    },
    props: {
        filterState: {
            type: Object,
            required: true,
        },
        allCollapsed: {
            type: Boolean,
            default: true,
        },
        hasGroups: {
            type: Boolean,
            default: false,
        },
    },
    emits: ["updateFilter", "toggle-collapse-all"],
    data() {
        return {
            tagsList: [],
            statuses: [
                { key: "up", value: UP },
                { key: "down", value: DOWN },
                { key: "pending", value: PENDING },
                { key: "maintenance", value: MAINTENANCE },
                { key: "unknown", value: -1 },
            ],
        };
    },
    computed: {
        selectedTag() {
            return this.filterState.tags?.length === 1
                ? this.tagsList.find((tag) => tag.id === this.filterState.tags[0])
                : null;
        },
    },
    mounted() {
        this.getExistingTags();
    },
    methods: {
        toggleFilter(key, value) {
            const selected = this.filterState[key] || [];
            const values = selected.includes(value) ? selected.filter((entry) => entry !== value) : [...selected, value];
            this.$emit("updateFilter", { ...this.filterState, [key]: values.length ? values : null });
        },
        getExistingTags() {
            this.$root.getSocket().emit("getTags", (res) => {
                if (res.ok) {
                    this.tagsList = res.tags;
                }
            });
        },
        getTaggedMonitorCount(tag) {
            return Object.values(this.$root.monitorList).filter((monitor) => {
                return monitor.tags.find((monitorTag) => monitorTag.tag_id === tag.id);
            }).length;
        },
    },
};
</script>

<style lang="scss" scoped>
.monitor-list-filter {
    display: contents;
}

.gizmo-menu__item {
    width: 100%;
    min-height: 2.5rem;
    font-variant-numeric: tabular-nums;

    > :first-child {
        margin-inline-end: auto;
        min-width: 0;
    }

    :deep(.gizmo-tag__text) {
        white-space: normal;
        text-align: start;
    }

    &:hover,
    &:focus-visible {
        background: var(--color-surface-hover);
        outline-offset: -2px;
    }

    &[aria-pressed="true"] {
        background: var(--color-interactive-subtle);
        color: var(--color-interactive);
    }
}

.filter-dropdown-divider {
    margin-block: 0.25rem;
}

.btn-collapse-all {
    flex: none;
    width: 2.5rem;
    padding: 0;
}
</style>
