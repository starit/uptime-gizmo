<template>
    <form :aria-labelledby="id + '-label'" @submit.prevent="addDay">
        <h3 :id="id + '-label'" class="gizmo-field-label">{{ title }}</h3>
        <div class="expiry-days">
            <p v-if="!modelValue.length" class="gizmo-field-help">{{ $t("settingsExpiryEmpty") }}</p>
            <button
                v-for="day in modelValue"
                :key="day"
                class="gizmo-native-button gizmo-native-button--secondary"
                type="button"
                :aria-label="$t('Remove the expiry notification') + ' · ' + $t('days', day)"
                @click="removeDay(day)"
            >
                {{ $t("days", day) }}
                <font-awesome-icon icon="times" />
            </button>
        </div>

        <label class="gizmo-field-label" :for="id">{{ $t("settingsExpiryDays") }}</label>
        <div class="gizmo-inline-action">
            <input
                :id="id"
                ref="input"
                v-model="draft"
                class="gizmo-native-control"
                :class="{ 'gizmo-native-control--invalid': duplicate }"
                :aria-invalid="duplicate"
                :aria-describedby="duplicate ? id + '-error' : undefined"
                type="number"
                inputmode="numeric"
                required
                min="1"
                step="1"
            />
            <GizmoButton variant="outline" type="submit">
                <font-awesome-icon icon="plus" />
                {{ $t("Add") }}
            </GizmoButton>
        </div>
        <p v-if="duplicate" :id="id + '-error'" class="gizmo-field__error tw-mt-1" role="alert">
            {{ $t("settingsExpiryDuplicate") }}
        </p>
    </form>
</template>

<script setup>
import { computed, ref } from "vue";
import GizmoButton from "../gizmo/GizmoButton.vue";

const props = defineProps({
    id: { type: String, required: true },
    title: { type: String, required: true },
    modelValue: { type: Array, required: true },
});
const emit = defineEmits([ "update:modelValue" ]);
const input = ref(null);
const draft = ref("");
const duplicate = computed(() => props.modelValue.includes(draft.value));

/**
 * Update the draft list only. Both expiry lists are saved together.
 * @returns {void}
 */
function addDay() {
    if (draft.value > 0 && !duplicate.value) {
        emit("update:modelValue", [ ...props.modelValue, draft.value ].sort((a, b) => a - b));
        draft.value = "";
    }
    input.value.focus();
}

/**
 * Keep focus in this editor after its remove button disappears.
 * @param {number} day Reminder to remove
 * @returns {void}
 */
function removeDay(day) {
    emit("update:modelValue", props.modelValue.filter(value => value !== day));
    input.value.focus();
}
</script>

<style lang="scss" scoped>
.expiry-days {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    min-height: var(--control-height);
    margin-bottom: 0.75rem;
    font-variant-numeric: tabular-nums;

    button {
        padding-inline: 0.625rem;
    }
}
</style>
