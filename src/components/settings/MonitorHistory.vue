<template>
    <div>
        <form class="settings-section" @submit.prevent="workspace.saveForm()">
            <h2 id="retention" class="settings-heading" tabindex="-1">{{ $t("settingsRetention") }}</h2>
            <label for="keepDataPeriodDays" class="gizmo-field-label">{{ $t("settingsRetentionDays") }}</label>
            <div class="tw-flex tw-flex-wrap tw-gap-2">
                <input
                    id="keepDataPeriodDays"
                    v-model="settings.keepDataPeriodDays"
                    type="number"
                    class="gizmo-native-control tw-max-w-48"
                    :class="{ 'gizmo-native-control--invalid': settings.keepDataPeriodDays < 0 }"
                    :aria-invalid="settings.keepDataPeriodDays < 0"
                    aria-describedby="retention-help"
                    :disabled="workspace.saving"
                    required
                    min="0"
                    step="1"
                />
                <GizmoButton type="submit" :loading="workspace.saving">
                    {{ $t("Save") }}
                </GizmoButton>
            </div>
            <div id="retention-help" class="tw-mt-2" aria-live="polite">
                <div v-if="settings.keepDataPeriodDays < 0" class="gizmo-field__error">
                    {{ $t("dataRetentionTimeError") }}
                </div>
                <div v-else class="gizmo-field-help">
                    <span v-if="settings.keepDataPeriodDays > 0">{{ $t("clearDataOlderThan", [settings.keepDataPeriodDays]) }}</span>
                    {{ $t("infiniteRetention") }}
                </div>
            </div>
        </form>

        <section v-if="$root.info.dbType === 'sqlite'" class="settings-section">
            <h2 id="maintenance" class="settings-heading" tabindex="-1">{{ $t("settingsMaintenance") }}</h2>
            <button class="gizmo-native-button gizmo-native-button--outline" type="button" @click="shrinkDatabase">
                {{ $t("Shrink Database") }} <span v-if="databaseSizeDisplay">({{ databaseSizeDisplay }})</span>
            </button>
            <i18n-t tag="div" keypath="shrinkDatabaseDescriptionSqlite" class="gizmo-field-help tw-mt-2">
                <template #vacuum>
                    <code>VACUUM</code>
                </template>
                <template #auto_vacuum>
                    <code>AUTO_VACUUM</code>
                </template>
            </i18n-t>
        </section>

        <section class="settings-section">
            <p id="clear-stats-help" class="gizmo-field-help tw-mb-3">{{ $t("settingsClearHelp") }}</p>
            <button
                id="clearAllStats-btn"
                class="gizmo-native-button gizmo-native-button--danger-outline"
                type="button"
                aria-describedby="clear-stats-help"
                @click="confirmClearStatistics"
            >
                {{ $t("Clear all statistics") }}
            </button>
        </section>
        <Confirm
            ref="confirmClearStatistics"
            btn-style="btn-danger"
            :yes-text="$t('Yes')"
            :no-text="$t('No')"
            @yes="clearStatistics"
        >
            {{ $t("confirmClearStatisticsMsg") }}
        </Confirm>
    </div>
</template>

<script>
import GizmoButton from "../gizmo/GizmoButton.vue";
import Confirm from "../../components/Confirm.vue";
import { log } from "../../util.ts";

export default {
    components: {
        GizmoButton,
        Confirm,
    },

    inject: [ "workspace" ],

    data() {
        return {
            databaseSize: null,
        };
    },

    computed: {
        settings() {
            return this.workspace.settings;
        },
        databaseSizeDisplay() {
            if (!Number.isFinite(this.databaseSize)) {
                return "";
            }
            return Math.round((this.databaseSize / 1024 / 1024) * 10) / 10 + " MB";
        },
    },

    mounted() {
        this.loadDatabaseSize();
    },

    methods: {
        /**
         * Get the current size of the database
         * @returns {void}
         */
        loadDatabaseSize() {
            log.debug("monitorhistory", "load database size");
            this.$root.getSocket().emit("getDatabaseSize", (res) => {
                if (res.ok) {
                    this.databaseSize = res.size;
                    log.debug("monitorhistory", "database size: " + res.size);
                } else {
                    log.debug("monitorhistory", res);
                }
            });
        },

        /**
         * Request that the database is shrunk
         * @returns {void}
         */
        shrinkDatabase() {
            this.$root.getSocket().emit("shrinkDatabase", (res) => {
                if (res.ok) {
                    this.loadDatabaseSize();
                    this.$root.toastSuccess("Done");
                } else {
                    log.debug("monitorhistory", res);
                }
            });
        },

        /**
         * Show the dialog to confirm clearing stats
         * @returns {void}
         */
        confirmClearStatistics() {
            this.$refs.confirmClearStatistics.show();
        },

        /**
         * Send the request to clear stats
         * @returns {void}
         */
        clearStatistics() {
            this.$root.clearStatistics((res) => {
                if (res.ok) {
                    this.$router.go();
                } else {
                    this.$root.toastError(res.msg);
                }
            });
        },
    },
};
</script>
