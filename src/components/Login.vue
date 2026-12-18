<template>
    <AccessPanel :title="$t(tokenRequired ? 'Two Factor Authentication' : 'accessLoginTitle')" home-link>
        <form aria-labelledby="access-title" class="gizmo-form-stack" @submit.prevent="submit">
            <template v-if="!tokenRequired">
                <GizmoField for-id="floatingInput" :label="$t('Username')">
                    <GizmoInput
                        id="floatingInput"
                        ref="usernameInput"
                        v-model="username"
                        type="text"
                        autocomplete="username"
                        autocapitalize="none"
                        autocorrect="off"
                        :spellcheck="false"
                        required
                        :disabled="processing"
                        :aria-invalid="invalidCredentials || undefined"
                        :aria-describedby="invalidCredentials ? 'login-error' : undefined"
                    />
                </GizmoField>
                <GizmoField for-id="floatingPassword" :label="$t('Password')">
                    <HiddenInput
                        id="floatingPassword"
                        v-model="password"
                        :maxlength="null"
                        autocomplete="current-password"
                        required
                        :disabled="processing"
                        :aria-invalid="invalidCredentials || undefined"
                        :aria-describedby="invalidCredentials ? 'login-error' : undefined"
                    />
                </GizmoField>
            </template>
            <template v-else>
                <p class="otp-help">{{ $t("accessCodeHelp", { username }) }}</p>
                <GizmoField for-id="otp" :label="$t('accessCode')">
                    <input
                        id="otp"
                        ref="otpInput"
                        v-model="token"
                        class="gizmo-native-control"
                        type="text"
                        dir="ltr"
                        maxlength="6"
                        pattern="[0-9]{6}"
                        autocomplete="one-time-code"
                        inputmode="numeric"
                        required
                        :disabled="processing"
                        :aria-invalid="error === 'authInvalidToken' || undefined"
                        :aria-describedby="error ? 'login-error' : undefined"
                    />
                </GizmoField>
            </template>
            <GizmoCheckbox id="remember" v-model="$root.remember" :disabled="processing">
                {{ $t("Remember me") }}
            </GizmoCheckbox>
            <GizmoAlert v-if="error" id="login-error" tone="danger">{{ $root.applyTranslation(error) }}</GizmoAlert>
            <GizmoButton type="submit" :loading="processing" :disabled="!$root.socket.connected">
                {{ $t(tokenRequired ? "Verify Token" : "Login") }}
            </GizmoButton>
            <GizmoButton v-if="tokenRequired" variant="ghost" :disabled="processing" @click="back">
                {{ $t("accessBack") }}
            </GizmoButton>
        </form>
    </AccessPanel>
</template>

<script>
import AccessPanel from "./AccessPanel.vue";
import HiddenInput from "./HiddenInput.vue";
import GizmoAlert from "./gizmo/GizmoAlert.vue";
import GizmoButton from "./gizmo/GizmoButton.vue";
import GizmoCheckbox from "./gizmo/GizmoCheckbox.vue";
import GizmoField from "./gizmo/GizmoField.vue";
import GizmoInput from "./gizmo/GizmoInput.vue";

export default {
    components: { AccessPanel, HiddenInput, GizmoAlert, GizmoButton, GizmoCheckbox, GizmoField, GizmoInput },
    data() {
        return {
            processing: false,
            username: "",
            password: "",
            token: "",
            error: "",
            tokenRequired: false,
        };
    },
    computed: {
        invalidCredentials() {
            return this.error === "authIncorrectCreds";
        },
    },
    watch: {
        username: "clearError",
        password: "clearError",
        token: "clearError",
    },
    mounted() {
        document.title += " - Login";
    },
    unmounted() {
        document.title = document.title.replace(" - Login", "");
    },
    methods: {
        clearError() {
            this.error = "";
        },
        back() {
            this.tokenRequired = false;
            this.password = "";
            this.token = "";
            this.clearError();
            this.$nextTick(() => this.$refs.usernameInput?.$el.focus());
        },
        submit() {
            if (this.processing || !this.$root.socket.connected) {
                return;
            }
            this.clearError();
            this.processing = true;
            this.$root.login(this.username, this.password, this.token, (res) => {
                this.processing = false;
                if (res.tokenRequired) {
                    this.tokenRequired = true;
                    this.$nextTick(() => this.$refs.otpInput?.focus());
                } else if (!res.ok) {
                    this.error = res.noReply ? "accessNoReply" : res.msg;
                    if (this.tokenRequired) {
                        this.$nextTick(() => {
                            this.$refs.otpInput?.focus();
                            this.$refs.otpInput?.select();
                        });
                    }
                }
            });
        },
    },
};
</script>

<style scoped>
.otp-help {
    margin: 0;
    color: var(--color-text-muted);
    font-size: var(--text-ui);
    line-height: var(--line-ui);
}

#otp {
    letter-spacing: 0.3em;
    font-variant-numeric: tabular-nums;
}
</style>
