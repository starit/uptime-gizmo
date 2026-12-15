<template>
    <div>
        <div v-if="settingsLoaded">
            <template v-if="!settings.disableAuth">
                <form class="settings-section" @submit.prevent="savePassword">
                    <h2 id="password" class="settings-heading" tabindex="-1">{{ $t("Change Password") }}</h2>
                    <div class="tw-mb-3">
                        <label for="current-password" class="gizmo-field-label">
                            {{ $t("Current Password") }}
                        </label>
                        <input
                            id="current-password"
                            v-model="password.currentPassword"
                            type="password"
                            class="gizmo-native-control"
                            autocomplete="current-password"
                            required
                        />
                    </div>

                    <div class="settings-grid tw-mb-4">
                        <div>
                            <label for="new-password" class="gizmo-field-label">
                                {{ $t("New Password") }}
                            </label>
                            <input
                                id="new-password"
                                v-model="password.newPassword"
                                type="password"
                                class="gizmo-native-control"
                                autocomplete="new-password"
                                required
                            />
                        </div>

                        <div>
                            <label for="repeat-new-password" class="gizmo-field-label">
                                {{ $t("Repeat New Password") }}
                            </label>
                            <input
                                id="repeat-new-password"
                                v-model="password.repeatNewPassword"
                                type="password"
                                class="gizmo-native-control"
                                :class="{ 'gizmo-native-control--invalid': invalidPassword }"
                                :aria-invalid="invalidPassword"
                                :aria-describedby="invalidPassword ? 'repeat-new-password-error' : undefined"
                                autocomplete="new-password"
                                required
                            />
                            <div id="repeat-new-password-error" class="gizmo-field-error" role="alert">
                                {{ $t("passwordNotMatchMsg") }}
                            </div>
                        </div>
                    </div>
                    <button class="gizmo-native-button gizmo-native-button--primary" type="submit">
                        {{ $t("Update Password") }}
                    </button>
                </form>

                <section class="settings-section">
                    <h2 id="twoFactor" class="settings-heading" tabindex="-1">{{ $t("Two Factor Authentication") }}</h2>
                    <button class="gizmo-native-button gizmo-native-button--outline" type="button" @click="$refs.TwoFADialog.show()">
                        {{ $t("2FA Settings") }}
                    </button>
                </section>
            </template>

            <section class="settings-section">
                <h2 class="settings-heading">{{ $t("settingsAuth") }}</h2>
                <button
                    v-if="settings.disableAuth"
                    id="enableAuth-btn"
                    class="gizmo-native-button gizmo-native-button--primary"
                    @click="enableAuth"
                >
                    {{ $t("Enable Auth") }}
                </button>
                <template v-else>
                    <p class="gizmo-field-help tw-mb-3">{{ $t("settingsDisableHelp") }}</p>
                    <button
                        id="disableAuth-btn"
                        class="gizmo-native-button gizmo-native-button--danger-outline"
                        @click="confirmDisableAuth"
                    >
                        {{ $t("Disable Auth") }}
                    </button>
                </template>
            </section>

            <div v-if="!settings.disableAuth" class="settings-section">
                <button id="logout-btn" class="gizmo-native-button gizmo-native-button--outline" @click="$root.logout">
                    {{ $t("logoutCurrentUser", { username: $root.username }) }}
                </button>
            </div>
        </div>

        <TwoFADialog ref="TwoFADialog" />

        <Confirm
            ref="confirmDisableAuth"
            btn-style="btn-danger"
            :yes-text="$t('I understand, please disable')"
            :no-text="$t('Leave')"
            @yes="disableAuth"
        >
            <i18n-t tag="p" keypath="disableauth.message1">
                <template #disableAuth>
                    <strong>{{ $t("disable authentication") }}</strong>
                </template>
            </i18n-t>
            <i18n-t tag="p" keypath="disableauth.message2">
                <template #intendThirdPartyAuth>
                    <strong>{{ $t("where you intend to implement third-party authentication") }}</strong>
                </template>
            </i18n-t>
            <p>{{ $t("Please use this option carefully!") }}</p>

            <div class="tw-mb-3">
                <label for="current-password2" class="gizmo-field-label">
                    {{ $t("Current Password") }}
                </label>
                <input
                    id="current-password2"
                    v-model="password.currentPassword"
                    type="password"
                    class="gizmo-native-control"
                    required
                />
            </div>
        </Confirm>
    </div>
</template>

<script>
import Confirm from "../../components/Confirm.vue";
import TwoFADialog from "../../components/TwoFADialog.vue";

export default {
    components: {
        Confirm,
        TwoFADialog,
    },

    data() {
        return {
            invalidPassword: false,
            password: {
                currentPassword: "",
                newPassword: "",
                repeatNewPassword: "",
            },
        };
    },

    computed: {
        settings() {
            return this.$parent.$parent.$parent.settings;
        },
        saveSettings() {
            return this.$parent.$parent.$parent.saveSettings;
        },
        settingsLoaded() {
            return this.$parent.$parent.$parent.settingsLoaded;
        },
    },

    watch: {
        "password.repeatNewPassword"() {
            this.invalidPassword = false;
        },
    },

    methods: {
        /**
         * Check new passwords match before saving them
         * @returns {void}
         */
        savePassword() {
            if (this.password.newPassword !== this.password.repeatNewPassword) {
                this.invalidPassword = true;
            } else {
                this.$root.getSocket().emit("changePassword", this.password, (res) => {
                    this.$root.toastRes(res);
                    if (res.ok) {
                        this.password.currentPassword = "";
                        this.password.newPassword = "";
                        this.password.repeatNewPassword = "";

                        // Update token of the current session
                        if (res.token) {
                            this.$root.storage().token = res.token;
                            this.$root.socket.token = res.token;
                        }
                    }
                });
            }
        },

        /**
         * Disable authentication for web app access
         * @returns {void}
         */
        disableAuth() {
            this.settings.disableAuth = true;

            // Need current password to disable auth
            // Set it to empty if done
            this.saveSettings(() => {
                this.password.currentPassword = "";
                this.$root.username = null;
                this.$root.socket.token = "autoLogin";
            }, this.password.currentPassword);
        },

        /**
         * Enable authentication for web app access
         * @returns {void}
         */
        enableAuth() {
            this.settings.disableAuth = false;
            this.saveSettings();
            this.$root.storage().removeItem("token");
            location.reload();
        },

        /**
         * Show confirmation dialog for disable auth
         * @returns {void}
         */
        confirmDisableAuth() {
            this.$refs.confirmDisableAuth.show();
        },
    },
};
</script>
