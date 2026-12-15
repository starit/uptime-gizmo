<template>
    <div v-if="needsSettings && loadFailed" class="gizmo-native-alert gizmo-native-alert--danger" role="alert">
        <p>{{ $t("settingsLoadFailed") }}</p>
        <button type="button" class="gizmo-native-button gizmo-native-button--secondary" @click="loadSettings">
            {{ $t("Retry") }}
        </button>
    </div>
    <p v-else-if="needsSettings && !settingsLoaded" class="gizmo-field-help" role="status">{{ $t("Loading...") }}</p>
    <router-view v-else v-slot="{ Component }">
        <transition name="settings-fade" appear>
            <component :is="Component" @vue:mounted="$emit('ready')" />
        </transition>
    </router-view>
</template>

<script>
import { REQUEST_TIMEOUT_MS } from "../../socket-requests.ts";

// Each page gets its own server snapshot. Searching within a page keeps the
// current draft, while switching pages can never submit another form's edits.
export default {
    provide() {
        return { workspace: this };
    },

    props: {
        needsSettings: Boolean,
    },
    emits: [ "ready" ],

    data() {
        return {
            settings: {},
            settingsLoaded: false,
            loadFailed: false,
            saving: false,
        };
    },

    mounted() {
        if (this.needsSettings) {
            this.loadSettings();
        }
    },

    methods: {
        /**
         * Load settings from server
         * @returns {void}
         */
        loadSettings() {
            if (this.loadFailed) {
                this.settingsLoaded = false;
            }
            this.loadFailed = false;
            this.$root.emitWithTimeout(REQUEST_TIMEOUT_MS, "getSettings", (res) => {
                this.saving = false;
                if (!res?.ok || !res.data) {
                    this.loadFailed = true;
                    return;
                }
                this.settings = res.data;

                if (this.settings.checkUpdate === undefined) {
                    this.settings.checkUpdate = true;
                }

                if (this.settings.searchEngineIndex === undefined) {
                    this.settings.searchEngineIndex = false;
                }

                if (this.settings.entryPage === undefined) {
                    this.settings.entryPage = "dashboard";
                }

                if (this.settings.nscd === undefined) {
                    this.settings.nscd = true;
                }

                if (this.settings.keepDataPeriodDays === undefined) {
                    this.settings.keepDataPeriodDays = 180;
                }

                if (this.settings.tlsExpiryNotifyDays === undefined) {
                    this.settings.tlsExpiryNotifyDays = [7, 14, 21];
                }

                if (this.settings.domainExpiryNotifyDays === undefined) {
                    this.settings.domainExpiryNotifyDays = [7, 14, 21];
                }

                if (this.settings.trustProxy === undefined) {
                    this.settings.trustProxy = false;
                }

                if (!this.settings.instanceLabelTone) {
                    this.settings.instanceLabelTone = "neutral";
                }

                this.settingsLoaded = true;
            });
        },

        /**
         * Keep manual edits on failure and wait for refreshed server values.
         * @returns {void}
         */
        saveForm() {
            if (!this.saving) {
                this.saveSettings(undefined, undefined, true);
            }
        },

        /**
         * Callback for saving settings
         * @callback saveSettingsCB
         * @returns {void}
         */

        /**
         * Save Settings
         * @param {saveSettingsCB} callback Callback for socket response
         * @param {string} currentPassword Only need for disableAuth to true
         * @param {boolean} manual Whether the caller has a save button to retry with
         * @returns {void}
         */
        saveSettings(callback, currentPassword, manual = false) {
            const valid = this.validateSettings();
            if (valid.success) {
                if (manual) {
                    this.saving = true;
                }
                this.$root.emitWithTimeout(REQUEST_TIMEOUT_MS, "setSettings", this.settings, currentPassword, (res) => {
                    this.$root.toastRes(res);
                    if (manual && !res.ok) {
                        this.saving = false;
                        return;
                    }
                    this.loadSettings();

                    if (callback && !res.noReply) {
                        callback();
                    }
                });
            } else {
                this.$root.toastError(valid.msg);
            }
        },

        /**
         * Ensure settings are valid
         * @returns {object} Contains success state and error msg
         */
        validateSettings() {
            if (this.settings.keepDataPeriodDays < 0) {
                return {
                    success: false,
                    msg: this.$t("dataRetentionTimeError"),
                };
            }
            return {
                success: true,
                msg: "",
            };
        },
    },
};
</script>
