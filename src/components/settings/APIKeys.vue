<template>
    <div>
        <div v-if="settings.disableAuth" class="gizmo-field-help">
            {{ $t("apiKeysDisabledMsg") }}
        </div>
        <div v-else>
            <div class="add-btn">
                <button class="gizmo-native-button gizmo-native-button--primary" type="button" @click="$refs.apiKeyDialog.show()">
                    <font-awesome-icon icon="plus" />
                    {{ $t("Add API Key") }}
                </button>
                <!-- Whoever just made a key is about to want to know what to do
                     with it, and this is the only page that says. -->
                <router-link to="/settings/api-docs" class="gizmo-field-help">
                    {{ $t("apiDocsLink") }}
                </router-link>
            </div>

            <div>
                <span
                    v-if="!keyList.length"
                    class="gizmo-field-help tw-block tw-my-3"
                >
                    {{ $t("No API Keys") }}
                </span>

                <div v-for="item in keyList" :key="item.id" class="item" :class="item.status">
                    <div class="left-part">
                        <div class="circle" aria-hidden="true"></div>
                        <div class="info">
                            <div class="title">
                                {{ item.name }}
                                <span v-if="item.metricsOnly" class="gizmo-inline-badge tw-ms-2">
                                    {{ $t("apiKeyMetricsOnly") }}
                                </span>
                                <span v-else-if="item.readOnly" class="gizmo-inline-badge tw-ms-2">
                                    {{ $t("Read-only") }}
                                </span>
                            </div>
                            <div class="status">
                                {{ $t("apiKey-" + item.status) }}
                            </div>
                            <div class="date">{{ $t("createdAt", { date: item.createdDate }) }}</div>
                            <div class="date">
                                {{ $t("Expires") }}:
                                {{ item.expires || $t("Never") }}
                            </div>
                        </div>
                    </div>

                    <div class="buttons">
                        <div class="gizmo-action-group" role="group" :aria-label="item.name">
                            <button v-if="item.active" class="gizmo-native-button gizmo-native-button--outline" @click="disableDialog(item.id)">
                                <font-awesome-icon icon="pause" />
                                {{ $t("Disable") }}
                            </button>

                            <button v-if="!item.active" class="gizmo-native-button gizmo-native-button--primary" @click="enableKey(item.id)">
                                <font-awesome-icon icon="play" />
                                {{ $t("Enable") }}
                            </button>

                            <button class="gizmo-native-button gizmo-native-button--danger-outline" @click="deleteDialog(item.id)">
                                <font-awesome-icon icon="trash" />
                                {{ $t("Delete") }}
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </div>

        <div class="tw-text-center tw-mt-3 gizmo-field-help">
            <a href="https://github.com/starit/uptime-gizmo/wiki/Prometheus-API-Keys" target="_blank">
                {{ $t("Learn More") }}
            </a>
        </div>

        <Confirm ref="confirmPause" :yes-text="$t('Yes')" :no-text="$t('No')" @yes="disableKey">
            {{ $t("disableAPIKeyMsg") }}
        </Confirm>

        <Confirm ref="confirmDelete" btn-style="btn-danger" :yes-text="$t('Yes')" :no-text="$t('No')" @yes="deleteKey">
            {{ $t("deleteAPIKeyMsg") }}
        </Confirm>

        <APIKeyDialog ref="apiKeyDialog" />
    </div>
</template>

<script>
import APIKeyDialog from "../../components/APIKeyDialog.vue";
import Confirm from "../Confirm.vue";

export default {
    components: {
        APIKeyDialog,
        Confirm,
    },
    data() {
        return {
            selectedKeyID: null,
        };
    },
    computed: {
        keyList() {
            let result = Object.values(this.$root.apiKeyList);
            return result;
        },
        settings() {
            return this.$parent.$parent.$parent.settings;
        },
    },

    methods: {
        /**
         * Show dialog to confirm deletion
         * @param {number} keyID ID of monitor that is being deleted
         * @returns {void}
         */
        deleteDialog(keyID) {
            this.selectedKeyID = keyID;
            this.$refs.confirmDelete.show();
        },

        /**
         * Delete a key
         * @returns {void}
         */
        deleteKey() {
            this.$root.deleteAPIKey(this.selectedKeyID, (res) => {
                this.$root.toastRes(res);
            });
        },

        /**
         * Show dialog to confirm pause
         * @param {number} keyID ID of key to pause
         * @returns {void}
         */
        disableDialog(keyID) {
            this.selectedKeyID = keyID;
            this.$refs.confirmPause.show();
        },

        /**
         * Pause API key
         * @returns {void}
         */
        disableKey() {
            this.$root.getSocket().emit("disableAPIKey", this.selectedKeyID, (res) => {
                this.$root.toastRes(res);
            });
        },

        /**
         * Resume API key
         * @param {number} id Key to resume
         * @returns {void}
         */
        enableKey(id) {
            this.$root.getSocket().emit("enableAPIKey", id, (res) => {
                this.$root.toastRes(res);
            });
        },
    },
};
</script>

<style lang="scss" scoped>
.add-btn, .item {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.75rem;
    padding-bottom: 1rem;
}

.item {
    padding-top: 1rem;
    border-top: 1px solid var(--color-border);
}

.left-part {
    display: flex;
    align-items: baseline;
    flex: 1 1 18rem;
    min-width: 0;
    gap: 0.625rem;
}

.circle {
    flex: none;
    width: 0.625rem;
    height: 0.625rem;
    border-radius: var(--radius-pill);
    background: var(--status-unknown);

    .active & { background: var(--status-up); }
    .inactive & { background: var(--status-down); }
}

.info {
    min-width: 0;
    font-size: 0.875rem;
    color: var(--color-text-muted);
    overflow-wrap: anywhere;
}

.title {
    font-size: 1rem;
    font-weight: var(--weight-semibold);
    color: var(--color-text);
}

.status {
    margin-block: 0.25rem;
}

.date {
    display: inline-block;
    max-width: 100%;
    margin-inline-end: 0.75rem;
    font-variant-numeric: tabular-nums;
}

.buttons {
    max-width: 100%;
}
</style>
