<template>
    <AccessPanel :title="$t('setupDatabaseChooseDatabase')" wide>
        <GizmoAlert v-if="phase === 'failed'" tone="danger">
            {{ $t("accessDatabaseUnavailable") }}
            <template #actions>
                <GizmoButton variant="secondary" @click="checkDatabase()">{{ $t("accessRetry") }}</GizmoButton>
            </template>
        </GizmoAlert>
        <div v-else-if="phase !== 'choose'" class="database-progress" role="status">
            <span class="gizmo-spinner-inline" aria-hidden="true"></span>
            {{ phase === "checking" ? $t("Loading...") : $t("settingUpDatabaseMSG") }}
        </div>
        <form v-else class="gizmo-form-stack" aria-labelledby="access-title" @submit.prevent="submit">
            <div class="database-options" role="radiogroup" aria-labelledby="access-title">
                <label v-for="option in options" :key="option.type" class="database-option">
                    <input
                        :id="option.id"
                        v-model="dbConfig.type"
                        type="radio"
                        name="database"
                        :value="option.type"
                        :aria-labelledby="option.id + '-name'"
                        :aria-describedby="option.id + '-help'"
                        @change="error = ''"
                    />
                    <span>
                        <strong :id="option.id + '-name'">{{ option.name }}</strong>
                        <span :id="option.id + '-help'" class="gizmo-field-help">{{ $t(option.help) }}</span>
                    </span>
                </label>
            </div>

            <template v-if="dbConfig.type === 'mariadb'">
                <div v-if="!info.isEnabledMariaDBSocket" class="gizmo-dialog-address-row">
                    <GizmoField for-id="db-hostname" :label="$t('Hostname')">
                        <GizmoInput id="db-hostname" v-model="dbConfig.hostname" autocapitalize="none" :spellcheck="false" required />
                    </GizmoField>
                    <GizmoField for-id="db-port" :label="$t('Port')">
                        <GizmoInput id="db-port" v-model="dbConfig.port" inputmode="numeric" required />
                    </GizmoField>
                </div>
                <i18n-t v-else keypath="mariadbSocketPathDetectedHelptext" tag="div" class="gizmo-field-help">
                    <code>UPTIME_GIZMO_DB_SOCKET</code>
                </i18n-t>
                <GizmoField for-id="db-name" :label="$t('dbName')">
                    <GizmoInput id="db-name" v-model="dbConfig.dbName" autocapitalize="none" :spellcheck="false" required />
                </GizmoField>
                <GizmoField for-id="db-username" :label="$t('Username')">
                    <GizmoInput id="db-username" v-model="dbConfig.username" autocapitalize="none" :spellcheck="false" required />
                </GizmoField>
                <GizmoField for-id="db-password" :label="$t('Password')">
                    <HiddenInput id="db-password" v-model="dbConfig.password" autocomplete="off" :maxlength="null" required />
                </GizmoField>
                <div>
                    <GizmoSwitch id="sslCheck" v-model="dbConfig.ssl" aria-describedby="ssl-help">
                        {{ $t("enableSSL") }}
                    </GizmoSwitch>
                    <p id="ssl-help" class="gizmo-field-help">{{ $t("mariadbUseSSLHelptext") }}</p>
                </div>
                <GizmoField
                    v-if="dbConfig.ssl"
                    v-slot="{ describedby }"
                    for-id="caInput"
                    :label="$t('mariadbCaCertificateLabel')"
                    :help="$t('mariadbCaCertificateHelptext')"
                >
                    <textarea
                        id="caInput"
                        v-model="dbConfig.ca"
                        class="gizmo-native-control"
                        placeholder="-----BEGIN CERTIFICATE-----"
                        autocapitalize="none"
                        :spellcheck="false"
                        :aria-describedby="describedby"
                        rows="5"
                    ></textarea>
                </GizmoField>
            </template>
            <GizmoAlert v-if="error" tone="danger">{{ error }}</GizmoAlert>
            <GizmoButton type="submit" :disabled="!dbConfig.type">{{ $t("Next") }}</GizmoButton>
        </form>
    </AccessPanel>
</template>

<script>
import axios from "axios";
import AccessPanel from "../components/AccessPanel.vue";
import HiddenInput from "../components/HiddenInput.vue";
import GizmoAlert from "../components/gizmo/GizmoAlert.vue";
import GizmoButton from "../components/gizmo/GizmoButton.vue";
import GizmoField from "../components/gizmo/GizmoField.vue";
import GizmoInput from "../components/gizmo/GizmoInput.vue";
import GizmoSwitch from "../components/gizmo/GizmoSwitch.vue";
import { REQUEST_TIMEOUT_MS } from "../socket-requests.ts";

export default {
    components: { AccessPanel, HiddenInput, GizmoAlert, GizmoButton, GizmoField, GizmoInput, GizmoSwitch },
    data() {
        return {
            phase: "checking",
            info: {},
            error: "",
            timer: null,
            controller: new AbortController(),
            dbConfig: {
                type: undefined,
                port: 3306,
                hostname: "",
                username: "",
                password: "",
                dbName: "kuma",
                ssl: false,
                ca: "",
            },
        };
    },
    computed: {
        options() {
            const options = [
                { type: "mariadb", id: "btnradio2", name: "MariaDB/MySQL", help: "setupDatabaseMariaDB" },
                { type: "sqlite", id: "btnradio1", name: "SQLite", help: "setupDatabaseSQLite" },
            ];
            if (this.info.isEnabledEmbeddedMariaDB) {
                options.unshift({ type: "embedded-mariadb", id: "btnradio3", name: "Embedded MariaDB", help: "setupDatabaseEmbeddedMariaDB" });
            }
            return options;
        },
        requestOptions() {
            return { signal: this.controller.signal, timeout: REQUEST_TIMEOUT_MS };
        },
    },
    mounted() {
        this.checkDatabase();
    },
    beforeUnmount() {
        clearTimeout(this.timer);
        this.controller.abort();
    },
    methods: {
        async checkDatabase(attempt = 0) {
            if (!attempt) {
                this.phase = "checking";
            }
            try {
                const { data } = await axios.get("/setup-database-info", this.requestOptions);
                if (data?.needSetup === false) {
                    location.href = "/setup";
                    return;
                }
                if (data?.needSetup !== true) {
                    this.phase = "failed";
                    return;
                }
                this.info = data;
                if (!data.runningSetup) {
                    this.phase = "choose";
                    return;
                }
            } catch {
                // The setup server closes before the main server starts listening.
                if (!attempt || this.controller.signal.aborted) {
                    this.phase = "failed";
                    return;
                }
            }
            this.waitForServer(attempt);
        },
        waitForServer(attempt) {
            if (attempt >= 30) {
                this.phase = "failed";
                return;
            }
            this.phase = "starting";
            this.timer = setTimeout(() => this.checkDatabase(attempt + 1), 2000);
        },
        async submit() {
            if (!this.dbConfig.type || this.phase !== "choose") {
                return;
            }
            this.phase = "saving";
            this.error = "";
            try {
                // Switching back to a local database must not submit external credentials.
                const { type } = this.dbConfig;
                const dbConfig = type === "mariadb" ? this.dbConfig : { type };
                await axios.post("/setup-database", { dbConfig }, this.requestOptions);
                this.waitForServer(0);
            } catch (error) {
                if (this.controller.signal.aborted) {
                    return;
                }
                this.error = typeof error.response?.data === "string" ? error.response.data : this.$t("accessDatabaseUnavailable");
                // Lost acknowledgements should only retry the status check, never the submission.
                if (!error.response) {
                    await this.checkDatabase();
                } else {
                    this.phase = "choose";
                }
            }
        },
    },
};
</script>

<style scoped lang="scss">
.database-options {
    display: grid;
    gap: 0.625rem;
}

.database-option {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: start;
    gap: 0.75rem;
    padding: 0.875rem;
    font-size: var(--text-name);
    line-height: var(--line-name);
    border: 1px solid var(--color-border-strong);
    border-radius: var(--radius-md);
    cursor: pointer;

    &:has(:checked) {
        background: var(--color-interactive-subtle);
        border-color: var(--color-interactive);
    }

    &:has(:focus-visible) {
        outline: 2px solid var(--color-focus-ring);
        outline-offset: 2px;
    }

    input {
        width: 1rem;
        height: 1rem;
        margin-block-start: 0.1875rem;
        accent-color: var(--color-interactive);
    }

    .gizmo-field-help {
        display: block;
        margin-block-start: 0.125rem;
    }
}

.database-progress {
    display: flex;
    gap: 0.75rem;
    align-items: center;
    color: var(--color-text-muted);
    font-size: var(--text-ui);
}
</style>
