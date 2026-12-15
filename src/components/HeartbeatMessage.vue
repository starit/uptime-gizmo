<template>
    <div class="heartbeat-message">
        <span v-observe-overflow="value => clipped = value" class="message-text" :aria-hidden="clipped || undefined">{{ message }}</span>
        <template v-if="clipped || open">
            <button type="button" class="message-preview" aria-haspopup="dialog" :aria-label="message" @click="open = true">
                <font-awesome-icon icon="external-link-square-alt" aria-hidden="true" />
            </button>
            <GizmoDialog v-model:open="open" :title="$t('Message')" :close-label="$t('Close')">
                <div class="message-full">{{ message }}</div>
            </GizmoDialog>
        </template>
    </div>
</template>

<script setup>
import { ref } from "vue";
import GizmoDialog from "./gizmo/GizmoDialog.vue";
import vObserveOverflow from "./gizmo/observeOverflow.js";

defineProps({
    message: { type: String, default: "" },
});

const open = ref(false);
const clipped = ref(false);
</script>

<style scoped>
.heartbeat-message,
.message-full {
    min-width: 0;
    overflow-wrap: anywhere;
}

.heartbeat-message {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-auto-flow: column;
    align-items: center;
    position: relative;
}

.message-text,
.message-full {
    white-space: pre-wrap;
}

.message-text {
    /* stylelint-disable-next-line value-no-vendor-prefix */
    display: -webkit-box;
    /* stylelint-disable-next-line value-no-vendor-prefix */
    -webkit-box-orient: vertical;
    -webkit-line-clamp: var(--message-lines, 3);
    overflow: hidden;
}

.message-preview {
    display: grid;
    place-items: center;
    min-width: var(--control-height);
    min-height: var(--control-height);
    color: var(--color-interactive);
}

.message-preview::after {
    content: "";
    position: absolute;
    inset: 0;
}
</style>
