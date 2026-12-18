<template>
    <PopoverRoot @update:open="onOpenChange">
        <PopoverTrigger as-child>
            <button type="button" class="filter-dropdown-status" :class="{ active: filterActive }">
                <span class="filter-label"><slot name="status"></slot></span>
                <font-awesome-icon class="filter-dropdown-caret" icon="angle-down" />
            </button>
        </PopoverTrigger>
        <PopoverPortal>
            <PopoverContent
                class="gizmo-menu filter-dropdown-menu"
                :aria-label="label"
                align="start"
                :side-offset="4"
                :collision-padding="8"
            >
                <slot name="dropdown"></slot>
            </PopoverContent>
        </PopoverPortal>
    </PopoverRoot>
</template>

<script setup>
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from "reka-ui";

defineProps({
    filterActive: Boolean,
    label: { type: String, required: true },
});

const emit = defineEmits(["openMenu"]);

/**
 * Refresh the available tags on demand.
 * @param {boolean} open Whether the popover is visible.
 * @returns {void}
 */
function onOpenChange(open) {
    if (open) {
        emit("openMenu");
    }
}
</script>

<style lang="scss" scoped>
/* Reka portals the content outside this component without its scoped attribute. */
:global(.gizmo-menu.filter-dropdown-menu) {
    z-index: 1300;
    max-height: min(22rem, var(--reka-popover-content-available-height, calc(100dvh - 1rem)));
}

.filter-label {
    display: flex;
    align-items: center;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;

    :deep(.gizmo-status__label) {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
}

.filter-dropdown-status {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    min-height: 2.5rem;

    /* Tight, because these share a narrow rail with the search field. */
    padding: 0.375rem 0.5rem;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-sm);
    background: var(--color-surface);
    color: var(--color-text);
    font-size: 0.875rem;
    line-height: 1.375rem;
    white-space: nowrap;
    cursor: pointer;
    transition: border-color 140ms var(--easing-out), box-shadow 140ms var(--easing-out);

    &:hover {
        border-color: var(--color-border-strong);
    }

    /*
     * A filter is on. A ring rather than a fill: the trigger usually holds a
     * status badge or a tag chip, and a blue wash behind a green badge made
     * three colours out of a two-state control. The halo is the same idiom the
     * inputs use for focus, one step quieter. The global :focus-visible rule
     * supplies the keyboard ring, so there is no :focus rule here — the old one
     * also fired on mouse clicks and doubled up with this border.
     */
    &.active {
        border-color: var(--color-interactive);
        box-shadow: 0 0 0 2px color-mix(in srgb, var(--color-interactive) 18%, transparent);
    }
}

.filter-dropdown-caret {
    flex: none;
    color: var(--color-text-muted);
    font-size: 0.8125rem;
}
</style>
