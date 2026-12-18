<template>
    <GizmoDialog
        :open="open"
        size="md"
        :title="dialogTitle"
        :close-label="$t('Close')"
        :close-disabled="processing"
        :close-on-backdrop="false"
        :close-on-escape="!processing"
        @update:open="setOpen"
    >
        <GizmoAlert v-if="statusError" tone="danger">
            {{ statusError }}
            <template #actions>
                <GizmoButton variant="secondary" @click="getStatus">{{ $t("accessRetry") }}</GizmoButton>
            </template>
        </GizmoAlert>
        <p v-else-if="twoFAStatus === null" role="status">{{ $t("Loading...") }}</p>
        <form v-else id="two-factor-form" class="gizmo-form-stack" @submit.prevent="submit">
            <div v-if="uri && !twoFAStatus" class="gizmo-two-factor-setup">
                <vue-qrcode :key="uri" :value="uri" type="image/png" :quality="1" />
                <GizmoButton
                    v-if="!showURI"
                    variant="outline"
                    size="sm"
                    @click="showURI = true"
                >
                    {{ $t("Show URI") }}
                </GizmoButton>
            </div>

            <p v-if="showURI && !twoFAStatus" class="gizmo-dialog-break-text">{{ uri }}</p>

            <div v-if="!(uri && !twoFAStatus)">
                <label for="two-factor-current-password" class="gizmo-field-label">{{ $t("Current Password") }}</label>
                <input
                    id="two-factor-current-password"
                    ref="passwordField"
                    v-model="currentPassword"
                    type="password"
                    class="gizmo-native-control"
                    autocomplete="current-password"
                    required
                    :disabled="processing"
                />
            </div>

            <div v-if="uri && !twoFAStatus">
                <label for="two-factor-token" class="gizmo-field-label">{{ $t("twoFAVerifyLabel") }}</label>
                <div class="gizmo-dialog-field-row">
                    <input
                        id="two-factor-token"
                        ref="codeField"
                        v-model.trim="token"
                        type="text"
                        inputmode="numeric"
                        maxlength="6"
                        pattern="[0-9]{6}"
                        :disabled="processing"
                        class="gizmo-native-control gizmo-dialog-field-row__primary"
                        autocomplete="one-time-code"
                        required
                        @input="tokenValid = false"
                    />
                    <GizmoButton variant="outline" :disabled="processing || token.length !== 6" @click="verifyToken">
                        {{ $t("Verify Token") }}
                    </GizmoButton>
                </div>
                <p v-if="tokenValid" class="gizmo-dialog-success-copy">
                    {{ $t("tokenValidSettingsMsg") }}
                </p>
            </div>

            <div v-if="!uri && twoFAStatus === false">
                <GizmoButton type="submit" :loading="processing">
                    {{ $t("Enable 2FA") }}
                </GizmoButton>
            </div>

            <div v-if="twoFAStatus === true">
                <GizmoButton type="submit" variant="danger" :loading="processing">
                    {{ $t("Disable 2FA") }}
                </GizmoButton>
            </div>
        </form>

        <template v-if="uri && !twoFAStatus" #footer>
            <GizmoButton
                form="two-factor-form"
                type="submit"
                :loading="processing"
                :disabled="!tokenValid"
            >
                {{ $t("Save") }}
            </GizmoButton>
        </template>
    </GizmoDialog>

    <Confirm
        ref="confirmEnableTwoFA"
        :title="$t('Enable 2FA')"
        :yes-text="$t('Enable 2FA')"
        :no-text="$t('Cancel')"
        @yes="save2FA"
    >
        {{ $t("confirmEnableTwoFAMsg") }}
    </Confirm>

    <Confirm
        ref="confirmDisableTwoFA"
        btn-style="btn-danger"
        :title="$t('Disable 2FA')"
        :yes-text="$t('Disable 2FA')"
        :no-text="$t('Cancel')"
        @yes="disable2FA"
    >
        {{ $t("confirmDisableTwoFAMsg") }}
    </Confirm>
</template>

<script lang="ts">
import Confirm from "./Confirm.vue";
import GizmoAlert from "./gizmo/GizmoAlert.vue";
import GizmoButton from "./gizmo/GizmoButton.vue";
import GizmoDialog from "./gizmo/GizmoDialog.vue";
import VueQrcode from "vue-qrcode";
import { REQUEST_TIMEOUT_MS, type EmitWithTimeout } from "../socket-requests.ts";

interface SocketResult {
    msg: string;
    ok: boolean;
    status?: boolean;
    uri?: string;
    valid?: boolean;
}

interface TwoFARoot {
    emitWithTimeout: EmitWithTimeout;
    toastError: (message: string) => void;
    toastRes: (result: SocketResult) => void;
}

interface ConfirmDialogRef {
    show: () => void;
}

export default {
    components: {
        Confirm,
        GizmoAlert,
        GizmoButton,
        GizmoDialog,
        VueQrcode,
    },
    data() {
        return {
            open: false,
            currentPassword: "",
            processing: false,
            uri: null as string | null,
            tokenValid: false,
            twoFAStatus: null as boolean | null,
            statusError: "",
            token: "",
            showURI: false,
        };
    },
    computed: {
        dialogTitle() {
            if (this.twoFAStatus === null) {
                return this.$t("Setup 2FA");
            }
            const status = this.twoFAStatus === true ? this.$t("Active") : this.$t("Inactive");
            return `${this.$t("Setup 2FA")} · ${status}`;
        },
    },
    methods: {
        setOpen(open: boolean) {
            this.open = open;
        },
        show() {
            this.currentPassword = "";
            this.uri = null;
            this.token = "";
            this.tokenValid = false;
            this.showURI = false;
            this.processing = false;
            this.open = true;
            this.getStatus();
        },
        submit() {
            if (this.twoFAStatus) {
                this.confirmDisableTwoFA();
            } else if (!this.uri) {
                this.prepare2FA();
            } else if (this.tokenValid) {
                this.confirmEnableTwoFA();
            } else {
                this.verifyToken();
            }
        },
        confirmEnableTwoFA() {
            if (this.tokenValid && !this.processing) {
                (this.$refs.confirmEnableTwoFA as ConfirmDialogRef).show();
            }
        },
        confirmDisableTwoFA() {
            if (!this.processing) {
                (this.$refs.confirmDisableTwoFA as ConfirmDialogRef).show();
            }
        },
        prepare2FA() {
            if (this.processing) {
                return;
            }
            this.processing = true;
            const root = this.$root as unknown as TwoFARoot;
            root.emitWithTimeout(REQUEST_TIMEOUT_MS, "prepare2FA", this.currentPassword, (res: SocketResult) => {
                this.processing = false;
                if (res.ok) {
                    this.uri = res.uri ?? null;
                    this.token = "";
                    this.tokenValid = false;
                    this.$nextTick(() => (this.$refs.codeField as HTMLInputElement)?.focus());
                } else {
                    root.toastError(res.msg);
                }
            });
        },
        save2FA() {
            if (this.processing) {
                return;
            }
            this.processing = true;
            const root = this.$root as unknown as TwoFARoot;
            root.emitWithTimeout(REQUEST_TIMEOUT_MS, "save2FA", this.currentPassword, (res: SocketResult) => {
                this.processing = false;
                if (res.ok) {
                    root.toastRes(res);
                    this.currentPassword = "";
                    this.uri = null;
                    this.open = false;
                } else {
                    root.toastError(res.msg);
                }
            });
        },
        disable2FA() {
            if (this.processing) {
                return;
            }
            this.processing = true;
            const root = this.$root as unknown as TwoFARoot;
            root.emitWithTimeout(REQUEST_TIMEOUT_MS, "disable2FA", this.currentPassword, (res: SocketResult) => {
                this.processing = false;
                if (res.ok) {
                    root.toastRes(res);
                    this.currentPassword = "";
                    this.uri = null;
                    this.open = false;
                } else {
                    root.toastError(res.msg);
                }
            });
        },
        verifyToken() {
            if (this.processing || this.token.length !== 6) {
                return;
            }
            this.processing = true;
            const root = this.$root as unknown as TwoFARoot;
            root.emitWithTimeout(REQUEST_TIMEOUT_MS, "verifyToken", this.token, this.currentPassword, (res: SocketResult) => {
                this.processing = false;
                if (res.ok) {
                    this.tokenValid = Boolean(res.valid);
                } else {
                    root.toastError(res.msg);
                }
            });
        },
        getStatus() {
            this.twoFAStatus = null;
            this.statusError = "";
            const root = this.$root as unknown as TwoFARoot;
            root.emitWithTimeout(REQUEST_TIMEOUT_MS, "twoFAStatus", (res: SocketResult) => {
                if (res.ok) {
                    this.twoFAStatus = Boolean(res.status);
                    this.$nextTick(() => (this.$refs.passwordField as HTMLInputElement)?.focus());
                } else {
                    this.statusError = this.$t(res.msg);
                }
            });
        },
    },
};
</script>
