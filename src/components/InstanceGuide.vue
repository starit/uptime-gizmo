<template>
    <details class="instance-guide" :open="open" @toggle="onToggle">
        <summary class="instance-guide__summary">
            <font-awesome-icon icon="info-circle" class="instance-guide__icon" aria-hidden="true" />
            <span class="instance-guide__title">{{ $t("instanceGuideTitle") }}</span>
        </summary>
        <!-- Plain text with line breaks kept; never rendered as HTML. -->
        <div class="instance-guide__body" tabindex="0">{{ guide }}</div>
    </details>
</template>

<script setup lang="ts">
import { ref, watch } from "vue";

/*
 * The operator's notes for this instance: what it is for and the steps to
 * follow here. Open by default; once someone folds it away it stays folded
 * until the text changes, so an edited guide is seen again.
 */
const props = defineProps<{
    guide: string;
}>();

const STORAGE_KEY = "instanceGuideCollapsed";

/**
 * A short fingerprint of the guide text, enough to tell an edit apart.
 * @param {string} text Guide text
 * @returns {string} Hex fingerprint
 */
function fingerprint(text: string): string {
    let hash = 5381;
    for (let i = 0; i < text.length; i++) {
        hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0;
    }
    return (hash >>> 0).toString(16);
}

/**
 * Whether the current guide text was folded away earlier.
 * @returns {boolean} True when it should start closed
 */
function wasCollapsed(): boolean {
    try {
        return localStorage.getItem(STORAGE_KEY) === fingerprint(props.guide);
    } catch {
        return false;
    }
}

const open = ref(!wasCollapsed());

watch(() => props.guide, () => {
    open.value = !wasCollapsed();
});

/**
 * Remember whether the guide is folded away.
 * @param {Event} event Native toggle event of the details element
 * @returns {void}
 */
function onToggle(event: Event) {
    open.value = (event.target as HTMLDetailsElement).open;
    try {
        if (open.value) {
            localStorage.removeItem(STORAGE_KEY);
        } else {
            localStorage.setItem(STORAGE_KEY, fingerprint(props.guide));
        }
    } catch {
        // Storage can be unavailable (private mode); folding still works.
    }
}
</script>

<style lang="scss" scoped>
.instance-guide {
    --guide-icon: 1rem;
    --guide-gap: 0.5rem;
    --guide-inset: 0.875rem;

    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-surface);
}

.instance-guide__summary {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--guide-gap);
    min-height: 2.5rem;
    padding: 0.5rem var(--guide-inset);
    color: var(--color-text);
    font-weight: 600;
    cursor: pointer;
    list-style: none;

    &::-webkit-details-marker {
        display: none;
    }

    &::after {
        content: "";
        width: 0.45rem;
        height: 0.45rem;
        margin-left: auto;
        border-right: 2px solid var(--color-text-muted);
        border-bottom: 2px solid var(--color-text-muted);
        transform: rotate(45deg);
        transition: transform 0.15s ease;
    }

    &:focus-visible {
        outline: 2px solid var(--color-focus-ring);
        outline-offset: 2px;
        border-radius: var(--radius-md);
    }
}

.instance-guide[open] .instance-guide__summary::after {
    transform: rotate(-135deg);
}

.instance-guide__icon {
    width: var(--guide-icon);
    color: var(--color-interactive);
}

/* A long guide scrolls inside the panel rather than pushing the stats and
   events below the fold during an incident. */
.instance-guide__body {
    max-height: 12rem;
    overflow-y: auto;
    padding: 0 var(--guide-inset) 0.75rem;
    padding-inline-start: calc(var(--guide-inset) + var(--guide-icon) + var(--guide-gap));
    color: var(--color-text-muted);
    font-size: var(--text-ui);
    font-weight: var(--weight-normal);
    line-height: 1.5;
    white-space: pre-line;
    overflow-wrap: anywhere;

    &:focus-visible {
        outline: 2px solid var(--color-focus-ring);
        outline-offset: -2px;
    }
}
</style>
