<template>
    <div class="heartbeat-message">
        <template v-if="message && message.length > 64">
            <button type="button" class="message-preview" aria-haspopup="dialog" @click="open = true">
                <span>{{ message.slice(0, 64) }}…</span>
                <font-awesome-icon class="message-icon" icon="external-link-square-alt" aria-hidden="true" />
            </button>
            <GizmoDialog v-model:open="open" :title="$t('Message')" :close-label="$t('Close')">
                <div class="message-full">{{ message }}</div>
            </GizmoDialog>
        </template>
        <template v-else>{{ message }}</template>
    </div>
</template>

<script setup>
import { ref } from "vue";
import GizmoDialog from "./gizmo/GizmoDialog.vue";

defineProps({
    message: { type: String, default: "" },
});

const open = ref(false);
</script>

<style scoped>
.heartbeat-message,
.message-full {
    min-width: 0;
    overflow-wrap: anywhere;
}

.message-full {
    white-space: pre-wrap;
}

.message-preview {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 0.375rem;
    width: 100%;
    min-height: 2.5rem;
    text-align: start;
    color: inherit;
}

.message-preview span {
    /* stylelint-disable-next-line value-no-vendor-prefix */
    display: -webkit-box;
    /* stylelint-disable-next-line value-no-vendor-prefix */
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    overflow: hidden;
}

.message-icon,
.message-preview:hover {
    color: var(--color-interactive);
}
</style>
