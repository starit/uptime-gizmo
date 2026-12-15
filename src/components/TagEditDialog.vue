<template>
    <GizmoDialog
        :open="open"
        size="lg"
        :title="tag.id === null ? $t('Add New Tag') : $t('Edit Tag')"
        :close-label="$t('Close')"
        :close-disabled="processing"
        :close-on-backdrop="false"
        :close-on-escape="!processing"
        @update:open="setOpen"
    >
        <form id="tag-edit-form" class="gizmo-form-stack" @submit.prevent="submit">
            <div>
                <label for="tag-name" class="gizmo-field-label">{{ $t("Name") }}</label>
                <input
                    id="tag-name"
                    v-model="tag.name"
                    type="text"
                    class="gizmo-native-control"
                    :class="{ 'gizmo-native-control--invalid': nameInvalid }"
                    :aria-invalid="nameInvalid"
                    :aria-describedby="nameInvalid ? 'tag-name-error' : undefined"
                    required
                    autofocus
                />
                <div id="tag-name-error" class="gizmo-field-error" role="alert">
                    {{ $t("Tag with this name already exist.") }}
                </div>
            </div>

            <div class="tag-color-fields">
                <div>
                    <label for="tag-color" class="gizmo-field-label">{{ $t("color") }}</label>
                    <VueMultiselect
                        id="tag-color"
                        v-model="selectedColor"
                        :options="colorOptions"
                        :placeholder="$t('color')"
                        track-by="color"
                        label="name"
                        select-label=""
                        deselect-label=""
                    >
                        <template #option="{ option }">
                            <Tag :item="option" size="sm" />
                        </template>
                        <template #singleLabel="{ option }">
                            <Tag :item="option" size="sm" />
                        </template>
                    </VueMultiselect>
                </div>
                <div>
                    <label for="tag-color-hex" class="gizmo-field-label">{{ $t("settingsTagHex") }}</label>
                    <input
                        id="tag-color-hex"
                        v-model="tag.color"
                        type="text"
                        dir="ltr"
                        class="gizmo-native-control"
                        pattern="#(?:[0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})"
                        maxlength="7"
                        required
                    />
                </div>
            </div>

            <div>
                <h3 class="gizmo-field-label">{{ $t("Monitors", selectedMonitors.length) }}</h3>
                <div v-if="selectedMonitors.length" class="tag-monitors-list">
                    <div v-for="monitor in selectedMonitors" :key="monitor.id" class="tag-monitors-list-row">
                        <router-link class="monitor-link" :to="monitorURL(monitor.id)" @click="setOpen(false)">
                            {{ monitor.name }}
                        </router-link>
                        <button
                            type="button"
                            class="gizmo-native-button gizmo-native-button--danger-outline"
                            :aria-label="$t('settingsTagRemove', { name: monitor.name })"
                            @click="removeMonitor(monitor.id)"
                        >
                            <font-awesome-icon icon="times" />
                        </button>
                    </div>
                </div>
            </div>
            <div v-if="allMonitorList.length > 0">
                <label class="gizmo-field-label" for="tag-monitor">{{ $t("Add a monitor") }}</label>
                <VueMultiselect
                    id="tag-monitor"
                    v-model="selectedAddMonitor"
                    :options="allMonitorList"
                    :placeholder="$t('Add a monitor')"
                    label="name"
                    track-by="id"
                    :show-labels="false"
                >
                    <template #option="{ option }">
                        <span>
                            {{ option.name }}
                            <Tag v-for="monitorTag in option.tags" :key="monitorTag.id" :item="monitorTag" size="sm" />
                        </span>
                    </template>
                </VueMultiselect>
            </div>
        </form>

        <template #footer>
            <GizmoButton
                v-if="tag && tag.id !== null"
                class="gizmo-dialog__leading-action"
                variant="danger"
                :disabled="processing"
                @click="deleteConfirm"
            >
                {{ $t("Delete") }}
            </GizmoButton>
            <GizmoButton form="tag-edit-form" type="submit" :loading="processing">
                {{ $t("Save") }}
            </GizmoButton>
        </template>
    </GizmoDialog>

    <Confirm ref="confirmDelete" btn-style="btn-danger" :yes-text="$t('Yes')" :no-text="$t('No')" @yes="deleteTag">
        {{ $t("confirmDeleteTagMsg") }}
    </Confirm>
</template>

<script>
import Confirm from "./Confirm.vue";
import GizmoButton from "./gizmo/GizmoButton.vue";
import GizmoDialog from "./gizmo/GizmoDialog.vue";
import Tag from "./Tag.vue";
import VueMultiselect from "vue-multiselect";
import { colorOptions } from "../util-frontend";
import { getMonitorRelativeURL } from "../util.ts";
import { REQUEST_TIMEOUT_MS } from "../socket-requests.ts";

export default {
    components: {
        VueMultiselect,
        Confirm,
        GizmoButton,
        GizmoDialog,
        Tag,
    },
    props: {
        updated: {
            type: Function,
            default: () => {},
        },
        existingTags: {
            type: Array,
            default: () => [],
        },
    },
    data() {
        return {
            open: false,
            processing: false,
            tag: {
                id: null,
                name: "",
                color: "",
                // Do not set default value here, please scroll to show()
            },
            monitors: [],
            removingMonitor: [],
            addingMonitor: [],
            selectedAddMonitor: null,
            nameInvalid: false,
        };
    },

    computed: {
        colorOptions() {
            const presets = colorOptions(this);
            if (this.tag.color && !presets.some(option => option.color === this.tag.color)) {
                presets.push({ name: this.$t("Custom"), color: this.tag.color });
            }
            return presets;
        },
        selectedColor: {
            get() {
                return this.colorOptions.find(option => option.color === this.tag.color) || null;
            },
            set(option) {
                this.tag.color = option?.color || "";
            },
        },
        selectedMonitors() {
            return this.monitors
                .concat(
                    Object.values(this.$root.monitorList).filter((monitor) => this.addingMonitor.includes(monitor.id))
                )
                .filter((monitor) => !this.removingMonitor.includes(monitor.id));
        },
        allMonitorList() {
            return Object.values(this.$root.monitorList).filter((monitor) => !this.selectedMonitors.includes(monitor));
        },
    },

    watch: {
        "tag.name"(to, from) {
            if (to != null) {
                this.validate();
            }
        },
        /**
         * Selected a monitor and add to the list.
         * @param {object} monitor Monitor to add
         * @returns {void}
         */
        selectedAddMonitor(monitor) {
            if (monitor) {
                if (this.removingMonitor.includes(monitor.id)) {
                    this.removingMonitor = this.removingMonitor.filter((id) => id !== monitor.id);
                } else {
                    this.addingMonitor.push(monitor.id);
                }
                this.selectedAddMonitor = null;
            }
        },
    },

    methods: {
        setOpen(open) {
            this.open = open;
        },
        /**
         * Show confirmation for deleting a tag
         * @returns {void}
         */
        deleteConfirm() {
            this.$refs.confirmDelete.show();
        },

        /**
         * Reset the editTag form
         * @returns {void}
         */
        reset() {
            this.tag = {
                id: null,
                name: "",
                color: "",
            };
            this.monitors = [];
            this.removingMonitor = [];
            this.addingMonitor = [];
        },

        /**
         * Check for existing tags of the same name, set invalid input
         * @returns {boolean} True if editing tag is valid
         */
        validate() {
            this.nameInvalid = false;
            const sameName = this.existingTags.find((existingTag) => existingTag.name === this.tag.name);
            if (sameName != null && sameName.id !== this.tag.id) {
                this.nameInvalid = true;
                return false;
            }
            return true;
        },

        /**
         * Load tag information for display in the edit dialog
         * @param {object} tag tag object to edit
         * @returns {void}
         */
        show(tag) {
            if (this.processing) {
                return;
            }
            if (tag) {
                this.tag.id = tag.id;
                this.tag.name = tag.name;
                this.tag.color = tag.color;
                this.monitors = this.monitorsByTag(tag.id);
                this.removingMonitor = [];
                this.addingMonitor = [];
                this.selectedAddMonitor = null;
            }

            this.open = true;
        },

        /**
         * Submit tag and monitorTag changes to server
         * @returns {Promise<void>}
         */
        async submit() {
            if (this.processing) {
                return;
            }
            this.processing = true;
            let editResult = true;

            if (!this.validate()) {
                this.processing = false;
                return;
            }

            if (this.tag.id == null) {
                await this.addTagAsync(this.tag).then((res) => {
                    if (!res.ok) {
                        this.$root.toastRes(res);
                        editResult = false;
                    } else {
                        this.tag.id = res.tag.id;
                        this.updated();
                    }
                });
            }

            if (!editResult) {
                this.processing = false;
                return;
            }

            const monitorTagChanges = [
                ...this.addingMonitor.map((monitorId) => () => this.addMonitorTagAsync(this.tag.id, monitorId, "")),
                ...this.removingMonitor.flatMap((monitorId) =>
                    (this.monitors.find((monitor) => monitor.id === monitorId)?.tags ?? []).map(
                        (monitorTag) => () => this.deleteMonitorTagAsync(this.tag.id, monitorId, monitorTag.value)
                    )
                ),
            ];
            // Awaited one by one, so every failure is known before editTag
            // decides whether to close the dialog.
            for (const change of monitorTagChanges) {
                const res = await change();
                if (!res.ok) {
                    this.$root.toastError(res.msg);
                    editResult = false;
                    if (res.noReply) {
                        // The connection is gone: each further request would
                        // only wait out its own timeout.
                        this.processing = false;
                        return;
                    }
                }
            }

            this.$root.emitWithTimeout(REQUEST_TIMEOUT_MS, "editTag", this.tag, (res) => {
                this.$root.toastRes(res);
                this.processing = false;

                if (res.ok && editResult) {
                    this.updated();
                    this.open = false;
                }
            });
        },

        /**
         * Delete the editing tag from server
         * @returns {Promise<void>}
         */
        async deleteTag() {
            if (this.processing) {
                return;
            }
            this.processing = true;
            await this.deleteTagAsync(this.tag.id).then((res) => {
                this.$root.toastRes(res);
                this.processing = false;

                if (res.ok) {
                    this.updated();
                    this.open = false;
                }
            });
        },

        /**
         * Remove a monitor from the monitors list locally
         * @param {number} id id of the tag to remove
         * @returns {void}
         */
        removeMonitor(id) {
            if (this.addingMonitor.includes(id)) {
                this.addingMonitor = this.addingMonitor.filter((x) => x !== id);
            } else {
                this.removingMonitor.push(id);
            }
        },

        /**
         * Get monitors which has a specific tag locally
         * @param {number} tagId id of the tag to filter
         * @returns {object[]} list of monitors which has a specific tag
         */
        monitorsByTag(tagId) {
            return Object.values(this.$root.monitorList).filter((monitor) => {
                return monitor.tags.find((monitorTag) => monitorTag.tag_id === tagId);
            });
        },

        /**
         * Get URL of monitor
         * @param {number} id ID of monitor
         * @returns {string} Relative URL of monitor
         */
        monitorURL(id) {
            return getMonitorRelativeURL(id);
        },

        /**
         * Add a tag asynchronously
         * @param {object} newTag Object representing new tag to add
         * @returns {Promise<void>}
         */
        addTagAsync(newTag) {
            return new Promise((resolve) => {
                this.$root.emitWithTimeout(REQUEST_TIMEOUT_MS, "addTag", newTag, resolve);
            });
        },

        /**
         * Delete a tag asynchronously
         * @param {number} tagId ID of tag to delete
         * @returns {Promise<void>}
         */
        deleteTagAsync(tagId) {
            return new Promise((resolve) => {
                this.$root.emitWithTimeout(REQUEST_TIMEOUT_MS, "deleteTag", tagId, resolve);
            });
        },

        /**
         * Add a tag to a monitor asynchronously
         * @param {number} tagId ID of tag to add
         * @param {number} monitorId ID of monitor to add tag to
         * @param {string} value Value of tag
         * @returns {Promise<void>}
         */
        addMonitorTagAsync(tagId, monitorId, value) {
            return new Promise((resolve) => {
                this.$root.emitWithTimeout(REQUEST_TIMEOUT_MS, "addMonitorTag", tagId, monitorId, value, resolve);
            });
        },
        /**
         * Delete a tag from a monitor asynchronously
         * @param {number} tagId ID of tag to remove
         * @param {number} monitorId ID of monitor to remove tag from
         * @param {string} value Value of tag
         * @returns {Promise<void>}
         */
        deleteMonitorTagAsync(tagId, monitorId, value) {
            return new Promise((resolve) => {
                this.$root.emitWithTimeout(REQUEST_TIMEOUT_MS, "deleteMonitorTag", tagId, monitorId, value, resolve);
            });
        },
    },
};
</script>

<style lang="scss" scoped>
.tag-color-fields {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 11rem), 1fr));
    gap: 1rem;
}

.tag-monitors-list {
    max-height: 40vh;
    overflow-y: auto;
}

.tag-monitors-list-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    padding-block: 0.5rem;
    border-bottom: 1px solid var(--color-border);

    .monitor-link {
        min-width: 0;
        overflow-wrap: anywhere;
    }
}

#tag-edit-form :deep(.multiselect__tags) {
    min-height: var(--control-height);
}

#tag-edit-form :deep(.multiselect__option),
#tag-edit-form :deep(.gizmo-tag__text) {
    white-space: normal;
    line-height: 1.4;
    overflow-wrap: anywhere;
}
</style>
