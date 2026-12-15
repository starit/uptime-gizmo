<template>
    <div class="settings-list">
        <div class="list-toolbar">
            <div v-if="!items.length || description" class="list-copy">
                <p v-if="!items.length" class="tw-m-0">{{ emptyLabel }}</p>
                <p v-if="description" class="gizmo-field-help">{{ description }}</p>
            </div>
            <GizmoButton @click="$emit('add')">
                <font-awesome-icon icon="plus" />
                {{ addLabel }}
            </GizmoButton>
        </div>

        <ul v-if="items.length" class="gizmo-list-group tw-mt-3 tw-mb-0">
            <li v-for="item in items" :key="item.id" class="gizmo-list-group__item">
                <div class="item-name"><slot :item="item" /></div>
                <div class="item-actions">
                    <a href="#" @click.prevent="$emit('edit', item.id)">{{ $t("Edit") }}</a>
                    <a v-if="canClone" href="#" @click.prevent="$emit('clone', item.id)">{{ $t("Clone") }}</a>
                </div>
            </li>
        </ul>
    </div>
</template>

<script setup>
import GizmoButton from "../gizmo/GizmoButton.vue";

defineProps({
    items: { type: Array, required: true },
    addLabel: { type: String, required: true },
    emptyLabel: { type: String, required: true },
    description: { type: String, default: "" },
    canClone: Boolean,
});

defineEmits([ "add", "edit", "clone" ]);
</script>

<style lang="scss" scoped>
.list-toolbar, .gizmo-list-group__item, .item-actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.5rem 1rem;
}

.list-copy, .item-name {
    min-width: 0;
    flex: 1 1 14rem;
    font-size: 0.9375rem;
}

.item-name {
    overflow-wrap: anywhere;
    font-weight: var(--weight-semibold);
}

.item-actions {
    gap: 0.25rem;
    margin-inline-start: auto;

    a {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-height: var(--control-height);
        min-width: var(--control-height);
        padding-inline: 0.5rem;
        border-radius: var(--radius-sm);
        font-size: 0.875rem;
        font-weight: var(--weight-semibold);
        text-decoration: none;

        &:hover {
            background: var(--color-interactive-subtle);
        }
    }
}
</style>
