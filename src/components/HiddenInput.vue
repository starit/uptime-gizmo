<template>
    <div class="gizmo-inline-action">
        <GizmoInput
            :id="id"
            v-model="model"
            :type="visibility"
            :placeholder="placeholder"
            :maxlength="maxlength"
            :autocomplete="autocomplete"
            autocapitalize="none"
            autocorrect="off"
            :spellcheck="false"
            :required="required"
            :readonly="readonly"
            :disabled="disabled"
            :aria-invalid="$attrs['aria-invalid']"
            :aria-describedby="$attrs['aria-describedby']"
            :data-cy="$attrs['data-cy']"
        />

        <GizmoIconButton
            variant="secondary"
            :label="visibility === 'password' ? $t('Reveal') : $t('hideValue')"
            :aria-controls="id"
            :disabled="disabled"
            @click="visibility = visibility === 'password' ? 'text' : 'password'"
        >
            <font-awesome-icon :icon="visibility === 'password' ? 'eye' : 'eye-slash'" />
        </GizmoIconButton>
    </div>
</template>

<script>
import GizmoIconButton from "./gizmo/GizmoIconButton.vue";
import GizmoInput from "./gizmo/GizmoInput.vue";

export default {
    components: {
        GizmoIconButton,
        GizmoInput,
    },
    inheritAttrs: false,
    props: {
        /** Forwarded to the input itself so a caller's <label for> resolves. */
        id: {
            type: String,
            default: undefined,
        },
        /** The value of the input */
        modelValue: {
            type: String,
            default: "",
        },
        /** A placeholder to use */
        placeholder: {
            type: String,
            default: "",
        },
        /** Maximum length of the input */
        maxlength: {
            type: Number,
            default: 255,
        },
        /** Should the field auto complete */
        autocomplete: {
            type: String,
            default: "new-password",
        },
        /** Is the input required? */
        required: {
            type: Boolean,
        },
        /** Should the input be read only? */
        readonly: Boolean,
        /** Whether the field and its reveal control are disabled */
        disabled: {
            type: Boolean,
            default: false,
        },
    },
    emits: ["update:modelValue"],
    data() {
        return {
            visibility: "password",
        };
    },
    computed: {
        model: {
            get() {
                return this.modelValue;
            },
            set(value) {
                this.$emit("update:modelValue", value);
            },
        },
    },
};
</script>
