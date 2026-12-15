<template>
    <span class="instance-badge" :class="`instance-badge--${safeTone}`" :title="label">
        <span class="instance-badge__text">{{ label }}</span>
    </span>
</template>

<script setup lang="ts">
import { computed } from "vue";

/*
 * Names the instance next to the logo, so production and a test copy do not
 * look alike. The tones are brand and interaction colours only: status colours
 * mean up, down and maintenance and are not borrowed for decoration.
 */
const TONES = [ "neutral", "brand", "info" ] as const;
type Tone = typeof TONES[number];

const props = withDefaults(defineProps<{
    label: string;
    tone?: string;
}>(), {
    tone: "neutral",
});

const safeTone = computed<Tone>(() =>
    (TONES as readonly string[]).includes(props.tone) ? props.tone as Tone : "neutral",
);
</script>

<style lang="scss" scoped>
.instance-badge {
    display: inline-flex;
    align-items: center;
    min-width: 0;
    max-width: 14rem;
    padding: 0.1875rem 0.5rem;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-sm);
    background: var(--color-surface-subtle);
    color: var(--color-text);
    font-size: 0.8125rem;
    font-weight: var(--weight-semibold);
    line-height: 1rem;
    white-space: nowrap;
}

.instance-badge__text {
    overflow: hidden;
    text-overflow: ellipsis;
}

.instance-badge--brand {
    border-color: var(--color-brand-hover);
    background: var(--color-brand);
    color: var(--color-brand-contrast);
}

.instance-badge--info {
    border-color: var(--color-interactive);
    background: var(--color-interactive-subtle);
    color: var(--color-interactive);
}
</style>
