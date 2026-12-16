<template>
    <div
        class="status-notice incident"
        :class="noticeClass"
        :inert="posting"
        :aria-busy="posting"
        data-testid="incident-edit"
    >
        <strong>{{ $t("Title") }}:</strong>
        <Editable
            :model-value="modelValue.title"
            tag="h4"
            :contenteditable="true"
            :noNL="true"
            class="status-notice__title"
            :aria-label="$t('Title')"
            data-testid="incident-title"
            @update:model-value="updateField('title', $event)"
        />

        <strong>{{ $t("Content") }}:</strong>
        <Editable
            :model-value="modelValue.content"
            tag="div"
            :contenteditable="true"
            class="content"
            :aria-label="$t('Content')"
            data-testid="incident-content-editable"
            @update:model-value="updateField('content', $event)"
        />
        <div class="gizmo-field-help">
            {{ $t("markdownSupported") }}
        </div>

        <p class="post-hint">{{ $t("statusPagePostHint") }}</p>
        <div class="incident-actions">
            <GizmoButton :loading="posting" data-testid="post-incident-button" @click="$emit('post')">
                <font-awesome-icon icon="bullhorn" />
                {{ $t("Post") }}
            </GizmoButton>

            <button class="gizmo-native-button gizmo-native-button--secondary" @click="$emit('cancel')">
                <font-awesome-icon icon="times" />
                {{ $t("Cancel") }}
            </button>

            <GizmoMenu>
                <template #trigger>
                    <button class="gizmo-native-button gizmo-native-button--secondary" type="button">
                        {{ $t("Style") }}: {{ $t(modelValue.style) }}
                    </button>
                </template>
                <GizmoMenuItem
                    v-for="style in incidentStyles"
                    :key="style"
                    @select="updateField('style', style)"
                >
                    {{ $t(style) }}
                </GizmoMenuItem>
            </GizmoMenu>
        </div>
    </div>
</template>

<script>
import GizmoButton from "./gizmo/GizmoButton.vue";
import GizmoMenu from "./gizmo/GizmoMenu.vue";
import GizmoMenuItem from "./gizmo/GizmoMenuItem.vue";

export default {
    name: "IncidentEditForm",
    components: {
        GizmoButton,
        GizmoMenu,
        GizmoMenuItem,
    },
    props: {
        posting: Boolean,
        noticeClass: { type: String, default: "" },
        modelValue: {
            type: Object,
            required: true,
        },
    },
    emits: ["update:modelValue", "post", "cancel"],
    data() {
        return {
            incidentStyles: ["info", "warning", "danger", "primary", "light", "dark"],
        };
    },
    methods: {
        updateField(field, value) {
            this.$emit("update:modelValue", {
                ...this.modelValue,
                [field]: value,
            });
        },
    },
};
</script>

<style lang="scss" scoped>
.post-hint {
    margin: 1rem 0 0.5rem;
    font-size: 0.875rem;
}

.incident-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
}

.incident {
    .content {
        &[contenteditable="true"] {
            min-height: 60px;
        }
    }
}
</style>
