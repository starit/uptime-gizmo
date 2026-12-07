<template>
    <div>
        <div v-if="settings.disableAuth" class="tw-mt-5 tw-flex tw-items-center tw-justify-center tw-my-3">
            {{ $t("apiKeysDisabledMsg") }}
        </div>
        <div v-else>
            <div class="add-btn">
                <button class="gizmo-native-button gizmo-native-button--primary tw-me-2" type="button" @click="$refs.apiKeyDialog.show()">
                    <font-awesome-icon icon="plus" />
                    {{ $t("Add API Key") }}
                </button>
                <!-- Whoever just made a key is about to want to know what to do
                     with it, and this is the only page that says. -->
                <router-link to="/settings/api-docs" class="gizmo-field-help tw-ms-2">
                    {{ $t("apiDocsLink") }}
                </router-link>
            </div>

            <div>
                <span
                    v-if="Object.keys(keyList).length === 0"
                    class="tw-flex tw-items-center tw-justify-center tw-my-3"
                >
                    {{ $t("No API Keys") }}
                </span>

                <div v-for="(item, index) in keyList" :key="index" class="item" :class="item.status">
                    <div class="left-part">
                        <div class="circle"></div>
                        <div class="info">
                            <div class="title">
                                {{ item.name }}
                                <span v-if="item.readOnly" class="gizmo-inline-badge tw-ms-2">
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
                        <div class="gizmo-action-group" role="group">
                            <button v-if="item.active" class="gizmo-native-button btn-normal" @click="disableDialog(item.id)">
                                <font-awesome-icon icon="pause" />
                                {{ $t("Disable") }}
                            </button>

                            <button v-if="!item.active" class="gizmo-native-button gizmo-native-button--primary" @click="enableKey(item.id)">
                                <font-awesome-icon icon="play" />
                                {{ $t("Enable") }}
                            </button>

                            <button class="gizmo-native-button gizmo-native-button--danger" @click="deleteDialog(item.id)">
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

.mobile {
    .item {
        flex-direction: column;
        align-items: flex-start;
        margin-bottom: 1rem;
    }
}

.add-btn {
    padding-top: 1.25rem;
    padding-bottom: 1.25rem;
}

.item {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    text-decoration: none;
    border: 1px solid transparent;
    border-radius: var(--radius-md);
    transition: background-color 160ms ease, border-color 160ms ease;
    justify-content: space-between;
    padding: 0.875rem;
    min-height: 90px;
    margin-bottom: 0.375rem;

    &:hover {
        background-color: var(--color-surface-hover);
        border-color: var(--color-border);
    }

    &.active {
        .circle {
            background-color: var(--status-up);
        }
    }

    &.inactive {
        .circle {
            background-color: var(--status-down);
        }
    }

    &.expired {
        .left-part {
            opacity: 0.3;
        }

        .circle {
            background-color: var(--status-unknown);
        }
    }

    .left-part {
        display: flex;
        gap: 0.75rem;
        align-items: center;

        /* On a phone the row is a column aligned to the start, so the title
           sets this box's width; cap it and let the title wrap. */
        min-width: 0;
        max-width: 100%;

        .circle {
            width: 1.5rem;
            height: 1.5rem;
            border-radius: var(--radius-pill);
        }

        .info {
            min-width: 0;
            overflow-wrap: anywhere;

            .title {
                font-weight: var(--weight-bold);
                font-size: 1.1rem;
            }

            .status {
                font-size: 0.875rem;
            }
        }
    }

    .buttons {
        display: flex;
        gap: 0.5rem;
        flex-direction: row-reverse;

        /* A phone stacks the row and aligns it to the start, so this box takes
           its content's width: 310px is wider than a 320px screen's column. */
        max-width: 100%;

        .gizmo-action-group {
            width: 310px;
            max-width: 100%;
        }
    }
}

.date {
    margin-top: 0.375rem;
    display: block;
    font-size: 0.875rem;
    color: var(--color-text-muted);
    background-color: var(--color-surface-subtle);
    border-radius: var(--radius-pill);
    padding: 0 0.625rem;
    width: fit-content;

}
</style>
