<template>
    <form class="general-settings" autocomplete="off" @submit.prevent="saveGeneral">
        <fieldset class="settings-options" :disabled="workspace.saving">
            <section class="settings-section">
                <h2 id="identity" class="settings-heading" tabindex="-1">{{ $t("instanceIdentity") }}</h2>
                <div class="gizmo-field-help tw-mb-3">{{ $t("instanceIdentityDescription") }}</div>
                <div class="settings-grid tw-mb-3">
                    <div>
                        <label class="gizmo-field-label" for="instanceLabel">{{ $t("instanceLabel") }}</label>
                        <input
                            id="instanceLabel"
                            v-model="settings.instanceLabel"
                            class="gizmo-native-control"
                            type="text"
                            maxlength="40"
                            :placeholder="$t('instanceLabelPlaceholder')"
                        />
                    </div>

                    <fieldset class="settings-options">
                        <legend class="gizmo-field-label">{{ $t("instanceLabelTone") }}</legend>
                        <div class="instance-tone-options">
                            <div v-for="tone in instanceTones" :key="tone" class="gizmo-native-check">
                                <input
                                    :id="'instanceLabelTone-' + tone"
                                    v-model="settings.instanceLabelTone"
                                    class="gizmo-native-check__input"
                                    type="radio"
                                    name="instanceLabelTone"
                                    :value="tone"
                                />
                                <label class="gizmo-native-check__label" :for="'instanceLabelTone-' + tone">
                                    <span class="tw-sr-only">{{ $t("instanceLabelTone_" + tone) }}</span>
                                    <InstanceBadge
                                        :label="settings.instanceLabel || $t('instanceLabelPreview')"
                                        :tone="tone"
                                        aria-hidden="true"
                                    />
                                </label>
                            </div>
                        </div>
                    </fieldset>
                </div>
                <div>
                    <label class="gizmo-field-label" for="instanceGuide">{{ $t("instanceGuide") }}</label>
                    <textarea
                        id="instanceGuide"
                        v-model="settings.instanceGuide"
                        class="gizmo-native-control"
                        rows="3"
                        maxlength="2000"
                        :placeholder="$t('instanceGuidePlaceholder')"
                    ></textarea>
                    <div class="gizmo-field-help tw-mt-1">{{ $t("instanceGuideDescription") }}</div>
                </div>
            </section>

            <section class="settings-section">
                <h2 id="timezones" class="settings-heading" tabindex="-1">{{ $t("settingsTimezones") }}</h2>
                <div class="gizmo-field-help tw-mb-3">{{ $t("settingsTimezoneHelp") }}</div>
                <div class="settings-grid">
                    <div>
                        <label for="timezone" class="gizmo-field-label">
                            {{ $t("Display Timezone") }}
                        </label>
                        <select id="timezone" v-model="$root.userTimezone" class="gizmo-native-control gizmo-native-select">
                            <option value="auto">{{ $t("Auto") }}: {{ guessTimezone }}</option>
                            <option v-for="(timezone, index) in timezoneList" :key="index" :value="timezone.value">
                                {{ timezone.name }}
                            </option>
                        </select>
                    </div>

                    <div>
                        <label for="serverTimezone" class="gizmo-field-label">
                            {{ $t("Server Timezone") }}
                        </label>
                        <select id="serverTimezone" v-model="settings.serverTimezone" class="gizmo-native-control gizmo-native-select">
                            <option value="UTC">UTC</option>
                            <option v-for="(timezone, index) in timezoneList" :key="index" :value="timezone.value">
                                {{ timezone.name }}
                            </option>
                        </select>
                    </div>
                </div>
            </section>

            <section class="settings-section">
                <h2 id="access" class="settings-heading" tabindex="-1">{{ $t("settingsSiteAccess") }}</h2>
                <div class="tw-mb-3">
                    <label class="gizmo-field-label" for="primaryBaseURL">
                        {{ $t("Primary Base URL") }}
                    </label>

                    <div class="gizmo-inline-action">
                        <input
                            id="primaryBaseURL"
                            v-model="settings.primaryBaseURL"
                            class="gizmo-native-control"
                            name="primaryBaseURL"
                            placeholder="https://"
                            pattern="https?://.+"
                            autocomplete="new-password"
                        />
                        <button class="gizmo-native-button gizmo-native-button--outline" type="button" @click="autoGetPrimaryBaseURL">
                            {{ $t("Auto Get") }}
                        </button>
                    </div>
                </div>
                <div class="settings-grid">
                    <fieldset class="settings-options">
                        <legend class="gizmo-field-label">{{ $t("Entry Page") }}</legend>

                        <div class="gizmo-native-check">
                            <input
                                id="entryPageDashboard"
                                v-model="settings.entryPage"
                                class="gizmo-native-check__input"
                                type="radio"
                                name="entryPage"
                                value="dashboard"
                                required
                            />
                            <label class="gizmo-native-check__label" for="entryPageDashboard">
                                {{ $t("Dashboard") }}
                            </label>
                        </div>

                        <div v-for="statusPage in $root.statusPageList" :key="statusPage.id" class="gizmo-native-check">
                            <input
                                :id="'status-page-' + statusPage.id"
                                v-model="settings.entryPage"
                                class="gizmo-native-check__input"
                                type="radio"
                                name="entryPage"
                                :value="'statusPage-' + statusPage.slug"
                                required
                            />
                            <label class="gizmo-native-check__label" :for="'status-page-' + statusPage.id">
                                {{ $t("Status Page") }} - {{ statusPage.title }}
                            </label>
                        </div>
                    </fieldset>

                    <fieldset class="settings-options">
                        <legend class="gizmo-field-label">
                            {{ $t("Search Engine Visibility") }}
                        </legend>

                        <div class="gizmo-native-check">
                            <input
                                id="searchEngineIndexYes"
                                v-model="settings.searchEngineIndex"
                                class="gizmo-native-check__input"
                                type="radio"
                                name="searchEngineIndex"
                                :value="true"
                                required
                            />
                            <label class="gizmo-native-check__label" for="searchEngineIndexYes">
                                {{ $t("Allow indexing") }}
                            </label>
                        </div>
                        <div class="gizmo-native-check">
                            <input
                                id="searchEngineIndexNo"
                                v-model="settings.searchEngineIndex"
                                class="gizmo-native-check__input"
                                type="radio"
                                name="searchEngineIndex"
                                :value="false"
                                required
                            />
                            <label class="gizmo-native-check__label" for="searchEngineIndexNo">
                                {{ $t("Discourage search engines from indexing site") }}
                            </label>
                        </div>
                    </fieldset>
                </div>
            </section>

            <section class="settings-section">
                <h2 id="services" class="settings-heading" tabindex="-1">{{ $t("settingsServices") }}</h2>
                <div class="settings-grid">
                    <div>
                        <label class="gizmo-field-label" for="steamAPIKey">
                            {{ $t("Steam API Key") }}
                        </label>
                        <HiddenInput id="steamAPIKey" v-model="settings.steamAPIKey" autocomplete="new-password" />
                        <i18n-t tag="div" keypath="steamApiKeyDescriptionAt" class="gizmo-field-help tw-mt-1">
                            <template #url>
                                <a href="https://steamcommunity.com/dev" target="_blank">https://steamcommunity.com/dev</a>
                            </template>
                        </i18n-t>
                    </div>

                    <div>
                        <label class="gizmo-field-label" for="globalpingApiToken">
                            {{ $t("Globalping API Token") }}
                        </label>
                        <HiddenInput
                            id="globalpingApiToken"
                            v-model="settings.globalpingApiToken"
                            autocomplete="new-password"
                        />
                        <i18n-t keypath="globalpingApiTokenDescription" tag="div" class="gizmo-field-help tw-mt-1">
                            <a href="https://dash.globalping.io" target="_blank">https://dash.globalping.io</a>
                        </i18n-t>
                    </div>
                </div>

                <fieldset v-if="$root.info.isContainer" class="settings-options tw-mt-4">
                    <legend class="gizmo-field-label">
                        {{ $t("enableNSCD") }}
                    </legend>

                    <div class="gizmo-native-check">
                        <input
                            id="nscdEnable"
                            v-model="settings.nscd"
                            class="gizmo-native-check__input"
                            type="radio"
                            name="nscd"
                            :value="true"
                            required
                        />
                        <label class="gizmo-native-check__label" for="nscdEnable">
                            {{ $t("Enable") }}
                        </label>
                    </div>

                    <div class="gizmo-native-check">
                        <input
                            id="nscdDisable"
                            v-model="settings.nscd"
                            class="gizmo-native-check__input"
                            type="radio"
                            name="nscd"
                            :value="false"
                            required
                        />
                        <label class="gizmo-native-check__label" for="nscdDisable">
                            {{ $t("Disable") }}
                        </label>
                    </div>
                </fieldset>

                <div class="tw-mt-4">
                    <label class="gizmo-field-label" for="chromeExecutable">
                        {{ $t("chromeExecutable") }}
                    </label>

                    <div class="gizmo-inline-action">
                        <input
                            id="chromeExecutable"
                            v-model="settings.chromeExecutable"
                            class="gizmo-native-control"
                            name="chromeExecutable"
                            :placeholder="$t('chromeExecutableAutoDetect')"
                        />
                        <button class="gizmo-native-button gizmo-native-button--outline" type="button" @click="testChrome">
                            {{ $t("Test") }}
                        </button>
                    </div>

                    <div class="gizmo-field-help tw-mt-1">
                        {{ $t("chromeExecutableDescription") }}
                    </div>
                </div>
            </section>

            <div class="general-actions">
                <GizmoMenu class="section-menu" @update:open="collectSections" @close-auto-focus="focusSection">
                    <template #trigger>
                        <GizmoButton variant="secondary">
                            <font-awesome-icon icon="list" />
                            {{ $t("monitorEditorSections") }}
                        </GizmoButton>
                    </template>
                    <GizmoMenuItem v-for="heading in sections" :key="heading.id" @select="sectionTarget = heading">
                        {{ heading.textContent }}
                    </GizmoMenuItem>
                </GizmoMenu>
                <GizmoButton type="submit" :loading="workspace.saving">
                    <font-awesome-icon icon="save" />
                    {{ $t("Save") }}
                </GizmoButton>
            </div>
        </fieldset>
    </form>
</template>

<script>
import GizmoButton from "../gizmo/GizmoButton.vue";
import GizmoMenu from "../gizmo/GizmoMenu.vue";
import GizmoMenuItem from "../gizmo/GizmoMenuItem.vue";
import HiddenInput from "../../components/HiddenInput.vue";
import InstanceBadge from "../../components/InstanceBadge.vue";
import dayjs from "dayjs";
import { timezoneList } from "../../util-frontend";

export default {
    components: {
        GizmoButton,
        GizmoMenu,
        GizmoMenuItem,
        HiddenInput,
        InstanceBadge,
    },

    inject: [ "workspace" ],

    data() {
        return {
            sections: [],
            sectionTarget: null,
            timezoneList: timezoneList(),
            instanceTones: [ "neutral", "brand", "info" ],
        };
    },

    computed: {
        settings() {
            return this.workspace.settings;
        },
        guessTimezone() {
            return dayjs.tz.guess();
        },
    },

    methods: {
        /**
         * Build the menu from the translated headings in this form.
         * @param {boolean} open Whether the menu is opening
         * @returns {void}
         */
        collectSections(open) {
            if (open) {
                this.sections = Array.from(this.$el.querySelectorAll(".settings-heading"));
            }
        },

        /**
         * Let Escape return to the trigger, and move focus on selection.
         * @param {Event} event Menu focus restoration
         * @returns {void}
         */
        focusSection(event) {
            if (this.sectionTarget) {
                event.preventDefault();
                this.sectionTarget.focus({ preventScroll: true });
                this.sectionTarget.scrollIntoView({ block: "start" });
                this.sectionTarget = null;
            }
        },

        /**
         * Save the settings
         * @returns {void}
         */
        saveGeneral() {
            localStorage.timezone = this.$root.userTimezone;
            this.workspace.saveForm();
        },
        /**
         * Get the base URL of the application
         * @returns {void}
         */
        autoGetPrimaryBaseURL() {
            this.settings.primaryBaseURL = location.protocol + "//" + location.host;
        },
        /**
         * Test the chrome executable
         * @returns {void}
         */
        testChrome() {
            this.$root.getSocket().emit("testChrome", this.settings.chromeExecutable, (res) => {
                this.$root.toastRes(res);
            });
        },
    },
};
</script>

<style lang="scss" scoped>
.instance-tone-options {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem 0.875rem;

    .gizmo-native-check {
        gap: 0.375rem;
    }

    :deep(.instance-badge),
    :deep(.instance-badge__text) {
        max-width: 100%;
        white-space: normal;
        overflow-wrap: anywhere;
    }
}

.general-settings :deep(:is(input, textarea, select, button)) {
    scroll-margin-block: calc(var(--app-header-height) + 1rem) calc(var(--app-bottom-height, 0px) + 5rem);
}

.general-actions {
    position: sticky;
    bottom: var(--app-bottom-height, 0);
    z-index: 10;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    background: var(--color-surface);
    border-top: 1px solid var(--color-border);
    border-end-start-radius: var(--radius-md);
    border-end-end-radius: var(--radius-md);
    margin: 1.25rem calc(-1 * var(--settings-inset)) calc(-1 * var(--settings-inset));
    padding: 0.625rem var(--settings-inset);

    .section-menu {
        min-width: 0;
    }
}
</style>
