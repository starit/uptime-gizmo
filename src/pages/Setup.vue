<template>
    <AccessPanel :title="$t('Create your admin account')" data-cy="setup-form">
        <div v-if="checking" role="status">{{ $t("Loading...") }}</div>
        <GizmoAlert v-else-if="checkFailed" tone="danger">
            {{ $t("accessNoReply") }}
            <template #actions>
                <GizmoButton variant="secondary" @click="checkSetup">{{ $t("accessRetry") }}</GizmoButton>
            </template>
        </GizmoAlert>
        <form v-else class="gizmo-form-stack" aria-labelledby="access-title" @submit.prevent="submit">
            <GizmoField for-id="floatingInput" :label="$t('Username')">
                <GizmoInput
                    id="floatingInput"
                    v-model="username"
                    type="text"
                    autocomplete="username"
                    autocapitalize="none"
                    autocorrect="off"
                    :spellcheck="false"
                    :disabled="processing"
                    required
                    data-cy="username-input"
                />
            </GizmoField>
            <GizmoField
                v-slot="{ describedby, invalid }"
                for-id="floatingPassword"
                :label="$t('Password')"
                :error="weakPassword ? $t('passwordTooWeak') : ''"
            >
                <HiddenInput
                    id="floatingPassword"
                    v-model="password"
                    autocomplete="new-password"
                    :maxlength="null"
                    :disabled="processing"
                    :aria-invalid="invalid || undefined"
                    :aria-describedby="describedby"
                    required
                    data-cy="password-input"
                />
            </GizmoField>
            <GizmoField
                v-slot="{ describedby, invalid }"
                for-id="repeat"
                :label="$t('Repeat Password')"
                :error="mismatch ? $t('PasswordsDoNotMatch') : ''"
            >
                <HiddenInput
                    id="repeat"
                    v-model="repeatPassword"
                    autocomplete="new-password"
                    :maxlength="null"
                    :disabled="processing"
                    :aria-invalid="invalid || undefined"
                    :aria-describedby="describedby"
                    required
                    data-cy="password-repeat-input"
                />
            </GizmoField>
            <GizmoAlert v-if="error" tone="danger">{{ error }}</GizmoAlert>
            <GizmoAlert v-else-if="!$root.socket.connected" role="status">{{ $t("Reconnecting...") }}</GizmoAlert>
            <GizmoButton type="submit" :loading="processing" :disabled="!$root.socket.connected" data-cy="submit-setup-form">
                {{ $t("Create") }}
            </GizmoButton>
        </form>
    </AccessPanel>
</template>

<script>
import AccessPanel from "../components/AccessPanel.vue";
import HiddenInput from "../components/HiddenInput.vue";
import GizmoAlert from "../components/gizmo/GizmoAlert.vue";
import GizmoButton from "../components/gizmo/GizmoButton.vue";
import GizmoField from "../components/gizmo/GizmoField.vue";
import GizmoInput from "../components/gizmo/GizmoInput.vue";
import { REQUEST_TIMEOUT_MS } from "../socket-requests.ts";

export default {
    components: { AccessPanel, HiddenInput, GizmoAlert, GizmoButton, GizmoField, GizmoInput },
    data() {
        return {
            checking: true,
            checkFailed: false,
            processing: false,
            username: "",
            password: "",
            repeatPassword: "",
            mismatch: false,
            weakPassword: false,
            error: "",
        };
    },
    watch: {
        password() {
            this.weakPassword = false;
            this.mismatch = false;
        },
        repeatPassword() {
            this.mismatch = false;
        },
    },
    mounted() {
        this.checkSetup();
    },
    methods: {
        checkSetup() {
            this.checking = true;
            this.$root.emitWithTimeout(REQUEST_TIMEOUT_MS, "needSetup", (needed) => {
                if (needed === false) {
                    this.$router.replace("/");
                    return;
                }
                this.checkFailed = needed !== true;
                this.checking = false;
            });
        },
        submit() {
            if (this.processing || !this.$root.socket.connected) {
                return;
            }
            this.error = "";
            if (this.password !== this.repeatPassword) {
                this.mismatch = true;
                this.$el.querySelector("#repeat").focus();
                return;
            }

            this.processing = true;
            this.$root.emitWithTimeout(REQUEST_TIMEOUT_MS, "setup", this.username, this.password, (res) => {
                if (!res.ok) {
                    this.processing = false;
                    if (res.noReply) {
                        // The server may have saved the account before the connection dropped.
                        this.error = this.$t("accessNoReply");
                        this.checkSetup();
                    } else if (res.msg === "passwordTooWeak") {
                        this.weakPassword = true;
                        this.$nextTick(() => this.$el.querySelector("#floatingPassword").focus());
                    } else {
                        this.error = res.msgi18n ? this.$root.applyTranslation(res.msg) : res.msg;
                    }
                    return;
                }
                this.$root.toastRes(res);
                this.$root.login(this.username, this.password, "", (login) => {
                    if (!login.ok) {
                        this.$root.toastError("accessLoginAgain");
                    }
                    this.$router.replace(login.ok ? "/" : "/dashboard");
                });
            });
        },
    },
};
</script>
