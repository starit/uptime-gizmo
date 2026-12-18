<template>
    <transition name="slide-fade" appear>
        <div class="status-page-onboarding">
            <router-link to="/manage-status-page" class="back-link">
                <font-awesome-icon icon="chevron-down" />
                {{ $t("Status Pages") }}
            </router-link>
            <header class="gizmo-page-header">
                <h1 class="gizmo-page-header__title">{{ $t("Add New Status Page") }}</h1>
            </header>

            <p class="gizmo-field-help tw-mb-4">{{ $t("statusPageCreateHelp") }}</p>
            <form @submit.prevent="submit">
                <GizmoPanel density="default" :footer-full-width="true">
                    <GizmoField v-slot="{ describedby, invalid }" for-id="name" :label="$t('Name')" :required="true">
                        <GizmoInput
                            id="name"
                            v-model="title"
                            type="text"
                            required
                            :aria-describedby="describedby"
                            :aria-invalid="invalid"
                            data-testid="name-input"
                        />
                    </GizmoField>

                    <GizmoField for-id="slug" :label="$t('Slug')" :error="slugError" :required="true">
                        <template #default="{ describedby, invalid }">
                            <div class="gizmo-input-prefix">
                                <span id="basic-addon3" class="gizmo-input-prefix__label">/status/</span>
                                <GizmoInput
                                    id="slug"
                                    v-model="slug"
                                    type="text"
                                    autocapitalize="none"
                                    :spellcheck="false"
                                    required
                                    :aria-describedby="describedby"
                                    :aria-invalid="invalid"
                                    data-testid="slug-input"
                                />
                            </div>
                        </template>
                        <template #help>
                            {{ $t("statusPageInvalidPath") }}
                            <i18n-t tag="div" keypath="statusPageSpecialSlugDesc">
                                <code>default</code>
                            </i18n-t>
                        </template>
                    </GizmoField>

                    <div v-if="slug.trim() && !slugError" class="address-preview">
                        <span class="gizmo-field-label">{{ $t("statusPageLink") }}</span>
                        <bdi dir="ltr">{{ $root.baseURL }}/status/{{ slug.trim().toLowerCase() }}</bdi>
                    </div>

                    <template #footer>
                        <GizmoButton
                            id="monitor-submit-btn"
                            type="submit"
                            :loading="processing"
                            data-testid="submit-button"
                        >
                            {{ $t("Next") }}
                        </GizmoButton>
                    </template>
                </GizmoPanel>
            </form>
        </div>
    </transition>
</template>

<script>
import { REQUEST_TIMEOUT_MS } from "../socket-requests.ts";
import GizmoButton from "../components/gizmo/GizmoButton.vue";
import GizmoField from "../components/gizmo/GizmoField.vue";
import GizmoInput from "../components/gizmo/GizmoInput.vue";
import GizmoPanel from "../components/gizmo/GizmoPanel.vue";

export default {
    components: {
        GizmoButton,
        GizmoField,
        GizmoInput,
        GizmoPanel,
    },
    data() {
        return {
            title: "",
            slug: "",
            processing: false,
            taken: false,
        };
    },
    computed: {
        slugError() {
            if (this.taken) {
                return this.$t("statusPageTaken");
            }
            if (this.slug && !/^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/.test(this.slug.trim())) {
                return this.$t("statusPageInvalidPath");
            }
            return "";
        },
    },
    watch: {
        slug() {
            this.taken = false;
        },
    },
    methods: {
        /**
         * Submit form data to add new status page
         * @returns {Promise<void>}
         */
        async submit() {
            if (this.slugError || this.processing) {
                return;
            }
            this.processing = true;

            this.$root.emitWithTimeout(REQUEST_TIMEOUT_MS, "addStatusPage", this.title, this.slug, (res) => {
                this.processing = false;

                if (res.ok) {
                    location.href = "/status/" + res.slug + "?edit";
                } else {
                    if (res.msg === "statusPageTaken" || res.msg?.includes("UNIQUE constraint")) {
                        this.taken = true;
                        this.$el.querySelector("#slug").focus();
                    } else {
                        this.$root.toastRes(res);
                    }
                }
            });
        },
    },
};
</script>

<style lang="scss" scoped>
.status-page-onboarding {
    max-width: 40rem;
    margin-inline: auto;
}

#slug {
    text-transform: lowercase;
}

.back-link {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    min-height: var(--control-height);
    text-decoration: none;
    font-size: 0.875rem;

    :deep(svg) {
        transform: rotate(90deg);
    }

    &:dir(rtl) :deep(svg) {
        transform: rotate(-90deg);
    }
}

.address-preview {
    display: grid;
    overflow-wrap: anywhere;
    font-size: 0.875rem;
    color: var(--color-text-muted);
}
</style>
