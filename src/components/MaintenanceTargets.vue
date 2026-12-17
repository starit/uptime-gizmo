<template>
    <VueMultiselect
        :id="id"
        v-model="selected"
        class="maintenance-targets"
        :aria-label="label"
        :options="options"
        track-by="id"
        :label="field"
        :placeholder="placeholder"
        multiple
        :close-on-select="false"
        :clear-on-select="false"
        :preserve-search="true"
        :show-labels="false"
        :max-height="280"
        @keydown.capture="guardComposition"
        @keypress.capture="guardComposition"
        @keyup.capture="guardComposition"
    >
        <template #tag="{ option, remove }">
            <span class="selected-target">
                <span>{{ option[field] }}</span>
                <button
                    type="button"
                    class="gizmo-focus-ring"
                    :aria-label="$t('maintenanceRemove', { name: option[field] })"
                    @mousedown.prevent
                    @click.stop="remove(option)"
                >
                    <font-awesome-icon icon="times" />
                </button>
            </span>
        </template>
        <template #noResult>{{ $t("maintenanceNoTargets") }}</template>
        <template #noOptions>{{ empty }}</template>
    </VueMultiselect>
</template>

<script setup>
import VueMultiselect from "vue-multiselect";
import { isComposing } from "../util-frontend";

defineProps({
    id: { type: String, required: true },
    label: { type: String, required: true },
    options: { type: Array, required: true },
    field: { type: String, required: true },
    placeholder: { type: String, required: true },
    empty: { type: String, required: true },
});
const selected = defineModel({ type: Array, required: true });

/**
 * Leave candidate selection and deletion to the keyboard during composition.
 * @param {KeyboardEvent} event Multiselect keyboard event
 * @returns {void}
 */
function guardComposition(event) {
    if (isComposing(event)) {
        event.stopPropagation();
    }
}
</script>

<style lang="scss" scoped>
.maintenance-targets {
    min-width: 0;
    font-size: var(--text-ui);

    :deep(.multiselect__tags) {
        min-height: var(--control-height);
        padding: 0.375rem 2.5rem 0.375rem 0.5rem;
        border-color: var(--color-border-strong);
    }

    :deep(.multiselect__tags-wrap) {
        display: flex;
        flex-wrap: wrap;
        gap: 0.25rem;
        max-height: 11rem;
        overflow-y: auto;
    }

    :deep(.multiselect__option),
    :deep(.multiselect__placeholder) {
        line-height: var(--line-ui);
        white-space: normal;
        overflow-wrap: anywhere;
    }

    :deep(.multiselect__placeholder) {
        padding-block: 0.1875rem;
        font-size: var(--text-ui);
    }

    :deep(.multiselect__input) {
        background: var(--color-surface);
        font-size: 1rem;
        line-height: 1.625rem;

        &::placeholder {
            color: var(--color-text-muted);
        }
    }

    :deep(.multiselect__content) {
        width: 100%;
    }

    :deep(.multiselect__option--selected) {
        color: var(--color-interactive);
        background: var(--color-interactive-subtle);
    }

    :deep(.multiselect__option--highlight) {
        color: var(--color-text) !important;
        background: var(--color-surface-hover) !important;
        box-shadow: inset 3px 0 var(--color-interactive);
    }
}

.selected-target {
    display: inline-flex;
    align-items: center;
    min-width: 0;
    max-width: 100%;
    padding-inline-start: 0.5rem;
    background: var(--color-interactive-subtle);
    color: var(--color-text);
    border-radius: var(--radius-sm);
    line-height: var(--line-ui);
    overflow-wrap: anywhere;

    button {
        flex: none;
        width: var(--control-height-sm);
        height: var(--control-height-sm);
        color: var(--color-interactive);
        outline-offset: -3px;

        @media (max-width: 767.98px), (pointer: coarse) {
            width: var(--control-height);
            height: var(--control-height);
        }
    }
}
</style>
