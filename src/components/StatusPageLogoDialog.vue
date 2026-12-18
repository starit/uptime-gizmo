<template>
    <GizmoDialog
        :open="true"
        :title="$t('statusPageLogoUpload')"
        :description="cropper?.step === 2 ? null : $t('statusPageLogoRequirements')"
        :close-label="$t('Close')"
        @update:open="$emit('close')"
    >
        <div class="logo-cropper">
            <ImageCropUpload
                ref="cropper"
                :model-value="true"
                field="img"
                :width="256"
                :height="256"
                :max-size="10240"
                :lang-type="$i18n.locale === 'zh-TW' ? 'zh-tw' : $i18n.locale.split('-')[0]"
                :lang-ext="{ preview: $t('statusPagePreview') }"
                img-format="png"
                :no-circle="true"
                :no-square="false"
                @crop-success="$emit('crop', $event)"
            />
            <p v-if="cropper?.hasError" class="gizmo-field__error" role="alert">{{ cropper.errorMsg }}</p>
        </div>
        <template #footer>
            <template v-if="cropper?.step === 2">
                <GizmoButton variant="secondary" @click="cropper.setStep(1)">{{ $t("statusPageChooseAgain") }}</GizmoButton>
                <GizmoButton @click="cropper.prepareUpload()">{{ $t("statusPageUseLogo") }}</GizmoButton>
            </template>
            <GizmoButton v-else @click="cropper.handleClick($event)">{{ $t("statusPageChooseImage") }}</GizmoButton>
        </template>
    </GizmoDialog>
</template>

<script setup>
import { ref } from "vue";
import ImageCropUpload from "vue-image-crop-upload";
import GizmoButton from "./gizmo/GizmoButton.vue";
import GizmoDialog from "./gizmo/GizmoDialog.vue";

defineEmits(["close", "crop"]);
const cropper = ref(null);
</script>

<style lang="scss" scoped>
/* Keep the cropper's 240px coordinate system. The dialog owns scrolling
   and focus, and the preview moves below the image on narrow screens. */
.logo-cropper :deep(.vue-image-crop-upload) {
    &, .vicp-wrap {
        position: static;
        width: 100%;
        height: auto;
        padding: 0;
        box-shadow: none;
        background: transparent;
        animation: none;
    }

    .vicp-close, .vicp-operate, .vicp-error {
        display: none;
    }

    .vicp-wrap .vicp-step1 .vicp-drop-area {
        padding: 1.25rem;
        height: auto;
        border-color: var(--color-border-strong);
        background: var(--color-surface-subtle);

        .vicp-hint {
            color: var(--color-text);
            padding: 0.5rem;
        }
    }

    .vicp-crop {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-evenly;
        align-items: center;
        gap: 1rem;
    }

    .vicp-wrap .vicp-step2 .vicp-crop .vicp-crop-right .vicp-preview .vicp-preview-item {
        margin-inline: 0;

        span {
            inset-inline: 0;
            color: var(--color-text-muted);
        }
    }
}
</style>
