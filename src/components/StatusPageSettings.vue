<template>
    <aside class="sidebar" data-testid="edit-sidebar" :aria-label="$t('statusPageConfigure')">
        <div class="sidebar-nav">
            <select class="gizmo-native-control gizmo-native-select" :aria-label="$t('monitorEditorSections')" @change="jump">
                <option value="">{{ $t("monitorEditorSections") }}</option>
                <option v-for="id in sections" :key="id" :value="id">{{ $t(id) }}</option>
            </select>
        </div>
        <div ref="body" class="sidebar-body">
            <section>
                <h2 id="statusPageContent" tabindex="-1">{{ $t("statusPageContent") }}</h2>
                <div>
                    <label for="title" class="gizmo-field-label">{{ $t("Title") }}</label>
                    <input id="title" v-model="config.title" type="text" class="gizmo-native-control" />
                </div>
                <div>
                    <label for="description" class="gizmo-field-label">{{ $t("Description") }}</label>
                    <textarea
                        id="description"
                        v-model="config.description"
                        class="gizmo-native-control"
                        data-testid="description-input"
                    ></textarea>
                    <div class="gizmo-field-help">{{ $t("markdownSupported") }}</div>
                </div>
                <div>
                    <label for="footer-text" class="gizmo-field-label">{{ $t("Footer Text") }}</label>
                    <textarea
                        id="footer-text"
                        v-model="config.footerText"
                        class="gizmo-native-control"
                        data-testid="footer-text-input"
                    ></textarea>
                    <div class="gizmo-field-help">{{ $t("markdownSupported") }}</div>
                </div>
            </section>

            <section class="sidebar-header-appearance" data-testid="header-appearance">
                <h2 id="statusPageHeaderAppearance" tabindex="-1">{{ $t("statusPageHeaderAppearance") }}</h2>
                <div class="field-pair">
                    <div>
                        <label for="switch-theme" class="gizmo-field-label">{{ $t("Theme") }}</label>
                        <select id="switch-theme" v-model="config.theme" class="gizmo-native-control gizmo-native-select" data-testid="theme-select">
                            <option value="auto">{{ $t("Auto") }}</option>
                            <option value="light">{{ $t("Light") }}</option>
                            <option value="dark">{{ $t("Dark") }}</option>
                            <option v-for="theme in $root.info?.customThemes ?? []" :key="theme.id" :value="theme.id">
                                {{ theme.name }}
                            </option>
                        </select>
                    </div>
                    <div>
                        <label for="status-font" class="gizmo-field-label">{{ $t("statusPageFont") }}</label>
                        <select
                            id="status-font"
                            v-model="config.font"
                            class="gizmo-native-control gizmo-native-select"
                            data-testid="font-select"
                        >
                            <option value="sans">{{ $t("statusPageTitleFontSans") }}</option>
                            <option value="serif">{{ $t("statusPageTitleFontSerif") }}</option>
                            <option value="mono">{{ $t("statusPageTitleFontMono") }}</option>
                            <option value="display">{{ $t("statusPageTitleFontDisplay") }}</option>
                        </select>
                    </div>
                    <div>
                        <label for="title-size" class="gizmo-field-label">{{ $t("statusPageTitleSize") }}</label>
                        <select
                            id="title-size"
                            v-model="config.titleSize"
                            class="gizmo-native-control gizmo-native-select"
                            data-testid="title-size-select"
                        >
                            <option value="sm">{{ $t("statusPageTitleSizeSmall") }}</option>
                            <option value="md">{{ $t("statusPageTitleSizeMedium") }}</option>
                            <option value="lg">{{ $t("statusPageTitleSizeLarge") }}</option>
                        </select>
                    </div>
                    <div>
                        <label for="text-size" class="gizmo-field-label">{{ $t("statusPageTextSize") }}</label>
                        <select
                            id="text-size"
                            v-model="config.textSize"
                            class="gizmo-native-control gizmo-native-select"
                            data-testid="text-size-select"
                        >
                            <option value="sm">{{ $t("statusPageTitleSizeSmall") }}</option>
                            <option value="md">{{ $t("statusPageTitleSizeMedium") }}</option>
                            <option value="lg">{{ $t("statusPageTitleSizeLarge") }}</option>
                        </select>
                    </div>
                    <div>
                        <label for="logo-position" class="gizmo-field-label">{{ $t("statusPageLogoPosition") }}</label>
                        <select
                            id="logo-position"
                            v-model="config.iconPosition"
                            class="gizmo-native-control gizmo-native-select"
                            data-testid="logo-position-select"
                        >
                            <option value="left">{{ $t("statusPageLogoPositionLeft") }}</option>
                            <option value="above">{{ $t("statusPageLogoPositionAbove") }}</option>
                            <option value="hidden">{{ $t("statusPageLogoPositionHidden") }}</option>
                        </select>
                    </div>
                    <div>
                        <label for="logo-size" class="gizmo-field-label">{{ $t("statusPageLogoSize") }}</label>
                        <select
                            id="logo-size"
                            v-model="config.iconSize"
                            class="gizmo-native-control gizmo-native-select"
                            data-testid="logo-size-select"
                        >
                            <option value="sm">{{ $t("statusPageLogoSizeSmall") }}</option>
                            <option value="md">{{ $t("statusPageLogoSizeMedium") }}</option>
                            <option value="lg">{{ $t("statusPageLogoSizeLarge") }}</option>
                        </select>
                    </div>
                </div>
                <div class="gizmo-action-group">
                    <GizmoButton variant="secondary" @click="$emit('upload')">
                        <font-awesome-icon icon="upload" />
                        {{ $t("statusPageLogoUpload") }}
                    </GizmoButton>
                    <GizmoButton variant="ghost" @click="$emit('reset')">{{ $t("statusPageLogoReset") }}</GizmoButton>
                </div>
            </section>

            <section class="display-options">
                <h2 id="statusPageVisibility" tabindex="-1">{{ $t("statusPageVisibility") }}</h2>
                <div class="gizmo-native-check gizmo-native-switch">
                    <input
                        id="showTags"
                        v-model="config.showTags"
                        class="gizmo-native-check__input"
                        type="checkbox"
                        data-testid="show-tags-checkbox"
                    />
                    <label class="gizmo-native-check__label" for="showTags">{{ $t("Show Tags") }}</label>
                </div>
                <div class="gizmo-native-check gizmo-native-switch">
                    <input
                        id="show-certificate-expiry"
                        v-model="config.showCertificateExpiry"
                        class="gizmo-native-check__input"
                        type="checkbox"
                        data-testid="show-certificate-expiry-checkbox"
                    />
                    <label class="gizmo-native-check__label" for="show-certificate-expiry">
                        {{ $t("showCertificateExpiry") }}
                    </label>
                </div>
                <div class="gizmo-native-check gizmo-native-switch">
                    <input
                        id="show-only-last-heartbeat"
                        v-model="config.showOnlyLastHeartbeat"
                        class="gizmo-native-check__input"
                        type="checkbox"
                    />
                    <label class="gizmo-native-check__label" for="show-only-last-heartbeat">
                        {{ $t("showOnlyLastHeartbeat") }}
                    </label>
                </div>
                <div class="gizmo-native-check gizmo-native-switch">
                    <input
                        id="show-powered-by"
                        v-model="config.showPoweredBy"
                        class="gizmo-native-check__input"
                        type="checkbox"
                        data-testid="show-powered-by-checkbox"
                    />
                    <label class="gizmo-native-check__label" for="show-powered-by">{{ $t("Show Powered By") }}</label>
                </div>
            </section>

            <section>
                <h2 id="statusPagePublishing" tabindex="-1">{{ $t("statusPagePublishing") }}</h2>
                <div>
                    <label for="slug" class="gizmo-field-label">{{ $t("Slug") }}</label>
                    <div class="gizmo-input-group" dir="ltr">
                        <span id="basic-addon3" class="gizmo-input-group__text slug-prefix">/status/</span>
                        <input
                            id="slug"
                            ref="slugInput"
                            v-model="config.slug"
                            type="text"
                            autocapitalize="none"
                            :spellcheck="false"
                            :aria-invalid="!!slugError"
                            :aria-describedby="slugError ? 'slug-error' : undefined"
                            class="gizmo-native-control"
                        />
                    </div>
                    <p v-if="slugError" id="slug-error" role="alert" class="gizmo-field__error">{{ slugError }}</p>
                </div>
                <div>
                    <div class="domain-heading">
                        <span class="gizmo-field-label">{{ $t("Domain Names") }}</span>
                        <GizmoButton variant="secondary" @click="addDomain">
                            <font-awesome-icon icon="plus" />
                            {{ $t("Add a domain") }}
                        </GizmoButton>
                    </div>
                    <div v-for="(domain, index) in config.domainNameList" :key="index" class="domain-row">
                        <input
                            ref="domains"
                            v-model="config.domainNameList[index]"
                            class="gizmo-native-control"
                            :aria-label="$t('Domain Names') + ' ' + (index + 1)"
                            placeholder="example.com"
                            autocapitalize="none"
                            :spellcheck="false"
                        />
                        <GizmoIconButton :label="$t('Remove domain', [domain])" @click="config.domainNameList.splice(index, 1)">
                            <font-awesome-icon icon="times" />
                        </GizmoIconButton>
                    </div>
                </div>
                <div>
                    <label for="auto-refresh-interval" class="gizmo-field-label">{{ $t("Refresh Interval") }}</label>
                    <input
                        id="auto-refresh-interval"
                        v-model="config.autoRefreshInterval"
                        type="number"
                        class="gizmo-native-control"
                        :min="5"
                        data-testid="refresh-interval-input"
                    />
                    <div class="gizmo-field-help">
                        {{ $t("Refresh Interval Description", [config.autoRefreshInterval]) }}
                    </div>
                </div>
                <div>
                    <label for="rss-title" class="gizmo-field-label">{{ $t("RSS Title") }}</label>
                    <input
                        id="rss-title"
                        v-model="config.rssTitle"
                        type="text"
                        class="gizmo-native-control"
                        data-testid="rss-title-input"
                    />
                    <div class="gizmo-field-help">
                        {{ $t("Leave blank to use status page title") }}
                    </div>
                </div>
            </section>

            <section>
                <h2 id="statusPageTracking" tabindex="-1">{{ $t("statusPageTracking") }}</h2>
                <div>
                    <label for="analyticsType" class="gizmo-field-label">{{ $t("Analytics Type") }}</label>
                    <select
                        id="analyticsType"
                        v-model="config.analyticsType"
                        class="gizmo-native-control gizmo-native-select"
                        data-testid="analytics-type-select"
                    >
                        <option :value="null">{{ $t("None") }}</option>
                        <option value="google">Google</option>
                        <option value="umami">Umami</option>
                        <option value="plausible">Plausible</option>
                        <option value="matomo">Matomo</option>
                        <option value="rybbit">Rybbit</option>
                    </select>
                </div>
                <div v-if="!!config.analyticsType">
                    <label for="analyticsId" class="gizmo-field-label">{{ $t("Analytics ID") }}</label>
                    <input
                        id="analyticsId"
                        v-model="config.analyticsId"
                        type="text"
                        class="gizmo-native-control"
                        data-testid="analytics-id-input"
                    />
                </div>

                <div v-if="!!config.analyticsType && config.analyticsType !== 'google'">
                    <label for="analyticsScriptUrl" class="gizmo-field-label">{{ $t("Analytics Script URL") }}</label>
                    <input
                        id="analyticsScriptUrl"
                        v-model="config.analyticsScriptUrl"
                        type="url"
                        class="gizmo-native-control"
                        data-testid="analytics-script-url-input"
                    />
                </div>
            </section>

            <section>
                <h2 id="custom-css" tabindex="-1">{{ $t("Custom CSS") }}</h2>
                <prism-editor
                    v-model="config.customCSS"
                    class="css-editor"
                    data-testid="custom-css-input"
                    :highlight="highlighter"
                    line-numbers
                />
            </section>

            <section>
                <button class="gizmo-native-button gizmo-native-button--danger-outline" type="button" @click="$emit('delete')">
                    <font-awesome-icon icon="trash" />
                    {{ $t("Delete") }}
                </button>
            </section>
        </div>
    </aside>
</template>

<script setup>
import { nextTick, ref } from "vue";
import { highlight, languages } from "prismjs/components/prism-core";
import "prismjs/components/prism-css";
import "prismjs/themes/prism-tomorrow.css";
import { PrismEditor } from "vue-prism-editor";
import "vue-prism-editor/dist/prismeditor.min.css";
import GizmoButton from "./gizmo/GizmoButton.vue";
import GizmoIconButton from "./gizmo/GizmoIconButton.vue";

const config = defineModel({ type: Object, required: true });
defineProps({ slugError: { type: String, default: "" } });
defineEmits([ "delete", "upload", "reset" ]);
const slugInput = ref(null);
defineExpose({ focusSlug });
const body = ref(null);
const domains = ref([]);
const sections = [ "statusPageContent", "statusPageHeaderAppearance", "statusPageVisibility", "statusPagePublishing", "statusPageTracking", "Custom CSS" ];

/**
 * Keep the path and its validation message visible together.
 * @returns {void}
 */
function focusSlug() {
    slugInput.value.focus({ preventScroll: true });
    slugInput.value.scrollIntoView({ block: "center" });
}

/**
 * Move focus into the scrollable form without changing the public URL.
 * @param {Event} event Section selection
 * @returns {void}
 */
function jump(event) {
    const key = event.target.value;
    if (!key) {
        return;
    }
    const heading = body.value.querySelector("#" + (key === "Custom CSS" ? "custom-css" : key));
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: "start" });
    event.target.value = "";
}

/**
 * Focus the newly added domain.
 * @returns {Promise<void>}
 */
async function addDomain() {
    config.value.domainNameList.push("");
    await nextTick();
    domains.value.at(-1)?.focus();
}

/**
 * Highlight the CSS draft.
 * @param {string} code Styles entered by the operator
 * @returns {string} Highlighted code
 */
function highlighter(code) {
    return highlight(code, languages.css);
}
</script>

<style lang="scss" scoped>
.sidebar {
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    min-height: 0;
    min-width: 0;
    border-inline-end: 1px solid var(--color-border);
    background: var(--color-surface);
    overflow-wrap: anywhere;
}

.sidebar-nav {
    padding: 0.75rem 1rem;
    border-bottom: 1px solid var(--color-border);
}

.sidebar-body {
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
    scroll-padding-block: 1rem;
    padding: 0 1rem env(safe-area-inset-bottom);

    section {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: 0.875rem;
        padding-block: 1.125rem;
    }

    section + section {
        border-top: 1px solid var(--color-border);
    }

    h2 {
        margin: 0;
        color: var(--color-text);
        font-size: 1.0625rem;
        font-weight: var(--weight-semibold);
    }

    .display-options {
        gap: 0.25rem;

        h2 {
            margin-bottom: 0.5rem;
        }
    }

    .gizmo-native-check {
        align-items: center;
    }

    .gizmo-native-check__input {
        align-self: center;
        margin-top: 0;
    }

    .gizmo-native-check__label {
        display: flex;
        align-items: center;
        min-height: var(--control-height);
    }
}

.field-pair {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 8rem), 1fr));
    gap: 0.75rem;

    > div {
        display: flex;
        flex-direction: column;
        justify-content: flex-end;
        min-width: 0;
    }
}

.slug-prefix {
    flex-shrink: 0;
    white-space: nowrap;
}

#slug-error {
    margin-top: 0.375rem;
}

.domain-heading, .domain-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    margin-top: 0.5rem;
}

.domain-heading {
    flex-wrap: wrap;
    margin: 0;
}
</style>
