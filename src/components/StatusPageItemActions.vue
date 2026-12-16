<template>
    <div class="arrange">
        <span v-if="canMove" :class="monitor ? 'monitor-drag' : 'group-drag'" class="drag" aria-hidden="true">
            <font-awesome-icon icon="arrows-alt-v" />
        </span>
        <slot />
        <GizmoMenu align="end">
            <template #trigger>
                <GizmoIconButton :label="$t('Actions') + ' · ' + item.element.name" :title="$t('Actions')">
                    <span aria-hidden="true" class="more">⋯</span>
                </GizmoIconButton>
            </template>
            <GizmoMenuItem v-if="item.index > 0" @select="move(-1)">
                {{ $t("statusPageUp") }}
            </GizmoMenuItem>
            <GizmoMenuItem v-if="item.index < list.length - 1" @select="move(1)">
                {{ $t("statusPageDown") }}
            </GizmoMenuItem>
            <template v-if="monitor">
                <GizmoMenuItem
                    v-for="target in otherGroups"
                    :key="target.id ?? $root.publicGroupList.indexOf(target)"
                    @select="moveTo(target)"
                >
                    <span class="move-label">{{ $t("statusPageMoveTo", { name: target.name }) }}</span>
                </GizmoMenuItem>
            </template>
            <GizmoMenuItem variant="danger" @select="list.splice(item.index, 1)">
                <span class="move-label">{{ $t("statusPageRemove", { name: item.element.name }) }}</span>
            </GizmoMenuItem>
        </GizmoMenu>
    </div>
</template>

<script>
import GizmoIconButton from "./gizmo/GizmoIconButton.vue";
import GizmoMenu from "./gizmo/GizmoMenu.vue";
import GizmoMenuItem from "./gizmo/GizmoMenuItem.vue";

export default {
    components: { GizmoIconButton, GizmoMenu, GizmoMenuItem },
    props: {
        group: { type: Object, required: true },
        monitor: { type: Object, default: null },
    },
    emits: ["moved"],
    computed: {
        item() {
            return this.monitor || this.group;
        },
        list() {
            return this.monitor ? this.group.element.monitorList : this.$root.publicGroupList;
        },
        otherGroups() {
            return this.$root.publicGroupList.filter(group => group !== this.group.element);
        },
        canMove() {
            return this.list.length > 1 || (this.monitor && this.otherGroups.length > 0);
        },
    },
    methods: {
        move(offset) {
            const index = this.item.index;
            const [item] = this.list.splice(index, 1);
            this.list.splice(index + offset, 0, item);
        },
        moveTo(group) {
            const [item] = this.list.splice(this.item.index, 1);
            group.monitorList.push(item);
            this.$emit("moved", group);
        },
    },
};
</script>

<style scoped>
.arrange, .drag {
    display: inline-flex;
    align-items: center;
}

.drag {
    justify-content: center;
    width: 2.5rem;
    height: 2.5rem;
    color: var(--color-text-muted);
    cursor: grab;
    touch-action: none;
}

.more {
    font-size: 1.375rem;
    line-height: 1;
}

.move-label {
    max-width: min(18rem, calc(100vw - 4rem));
    white-space: normal;
    overflow-wrap: anywhere;
}
</style>
