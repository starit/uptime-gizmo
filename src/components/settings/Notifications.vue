<template>
    <div>
        <section class="settings-section">
            <h2 id="channels" class="settings-heading" tabindex="-1">{{ $t("settingsChannels") }}</h2>
            <SettingsList
                v-slot="{ item }"
                :items="$root.notificationList"
                :add-label="$t('Setup Notification')"
                :empty-label="$t('settingsNoNotifications')"
                :description="$t('notificationDescription')"
                @add="$refs.notificationDialog.show()"
                @edit="$refs.notificationDialog.show($event)"
            >
                {{ item.name }}
                <span v-if="item.active === false" class="gizmo-inline-badge tw-ms-2">{{ $t("Disabled") }}</span>
            </SettingsList>
        </section>

        <section class="settings-section">
            <h2 id="expiry" class="settings-heading" tabindex="-1">{{ $t("settingsExpiry") }}</h2>
            <p class="gizmo-field-help tw-mb-4">{{ $t("settingsExpiryHelp") }}</p>
            <fieldset class="settings-options" :disabled="workspace.saving">
                <div class="settings-grid">
                    <ExpiryDays id="tls-days" v-model="settings.tlsExpiryNotifyDays" :title="$t('settingsCertificateExpiry')" />
                    <ExpiryDays id="domain-days" v-model="settings.domainExpiryNotifyDays" :title="$t('settingsDomainExpiry')" />
                </div>
                <GizmoButton class="tw-mt-4" :loading="workspace.saving" @click="workspace.saveForm()">
                    {{ $t("Save") }}
                </GizmoButton>
            </fieldset>
        </section>

        <section class="settings-section">
            <h2 id="toasts" class="settings-heading" tabindex="-1">{{ $t("monitorToastMessagesLabel") }}</h2>
            <p class="gizmo-field-help tw-mb-4">{{ $t("monitorToastMessagesDescription") }} {{ $t("settingsToastScope") }}</p>
            <div class="settings-grid">
                <div>
                    <label for="toastErrorTimeoutSecs" class="gizmo-field-label">
                        {{ $t("toastErrorTimeout") }}
                    </label>
                    <input
                        id="toastErrorTimeoutSecs"
                        v-model="toastErrorTimeoutSecs"
                        type="number"
                        class="gizmo-native-control"
                        min="-1"
                        step="1"
                    />
                </div>

                <div>
                    <label for="toastSuccessTimeoutSecs" class="gizmo-field-label">
                        {{ $t("toastSuccessTimeout") }}
                    </label>
                    <input
                        id="toastSuccessTimeoutSecs"
                        v-model="toastSuccessTimeoutSecs"
                        type="number"
                        class="gizmo-native-control"
                        min="-1"
                        step="1"
                    />
                </div>
            </div>
        </section>

        <NotificationDialog ref="notificationDialog" />
    </div>
</template>

<script>
import NotificationDialog from "../NotificationDialog.vue";
import GizmoButton from "../gizmo/GizmoButton.vue";
import ExpiryDays from "./ExpiryDays.vue";
import SettingsList from "./SettingsList.vue";

export default {
    components: {
        NotificationDialog,
        GizmoButton,
        ExpiryDays,
        SettingsList,
    },

    inject: [ "workspace" ],

    data() {
        return {
            toastSuccessTimeoutSecs: 20,
            toastErrorTimeoutSecs: -1,
        };
    },

    computed: {
        settings() {
            return this.workspace.settings;
        },
    },

    watch: {
        // Parse, store and apply new timeout settings.
        toastSuccessTimeoutSecs(newTimeout) {
            const parsedTimeout = parseInt(newTimeout);
            if (parsedTimeout != null && !Number.isNaN(parsedTimeout)) {
                localStorage.toastSuccessTimeout = newTimeout > 0 ? newTimeout * 1000 : newTimeout;
            }
        },
        toastErrorTimeoutSecs(newTimeout) {
            const parsedTimeout = parseInt(newTimeout);
            if (parsedTimeout != null && !Number.isNaN(parsedTimeout)) {
                localStorage.toastErrorTimeout = newTimeout > 0 ? newTimeout * 1000 : newTimeout;
            }
        },
    },

    mounted() {
        this.loadToastTimeoutSettings();
    },

    methods: {
        /**
         * Loads toast timeout settings from storage to component data.
         * @returns {void}
         */
        loadToastTimeoutSettings() {
            const successTimeout = localStorage.toastSuccessTimeout;
            if (successTimeout !== undefined) {
                const parsedTimeout = parseInt(successTimeout);
                if (parsedTimeout != null && !Number.isNaN(parsedTimeout)) {
                    this.toastSuccessTimeoutSecs = parsedTimeout > 0 ? parsedTimeout / 1000 : parsedTimeout;
                }
            }

            const errorTimeout = localStorage.toastErrorTimeout;
            if (errorTimeout !== undefined) {
                const parsedTimeout = parseInt(errorTimeout);
                if (parsedTimeout != null && !Number.isNaN(parsedTimeout)) {
                    this.toastErrorTimeoutSecs = parsedTimeout > 0 ? parsedTimeout / 1000 : parsedTimeout;
                }
            }
        },
    },
};
</script>
