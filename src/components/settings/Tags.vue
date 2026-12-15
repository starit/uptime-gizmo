<template>
    <div>
        <button class="gizmo-native-button gizmo-native-button--primary" type="button" :disabled="processing || loadFailed" @click="addTag">
            <font-awesome-icon icon="plus" />
            {{ $t("Add New Tag") }}
        </button>
        <div v-if="loadFailed" role="alert" class="gizmo-native-alert gizmo-native-alert--danger tw-mt-4">
            <p>{{ $t("settingsTagsLoadFailed") }}</p>
            <button type="button" class="gizmo-native-button gizmo-native-button--secondary" @click="getExistingTags">
                {{ $t("Retry") }}
            </button>
        </div>
        <p v-else-if="!tagsList.length" class="gizmo-field-help tw-mt-4" role="status">
            {{ processing ? $t("Loading...") : $t("No tags found.") }}
        </p>
        <ul v-else class="gizmo-list-group tw-mt-4 tw-mb-0" :aria-busy="processing">
            <li v-for="(tag, index) in tagsList" :key="tag.id" class="gizmo-list-group__item tags-list-row">
                <button
                    type="button"
                    class="tag-edit gizmo-focus-ring"
                    :disabled="processing"
                    @click="editTag(index)"
                >
                    <Tag :item="tag" />
                    <span class="tag-count">{{ $t("Monitors", monitorsByTag(tag.id).length) }}</span>
                    <span class="tw-text-interactive">{{ $t("Edit") }}</span>
                </button>
                <button
                    type="button"
                    class="gizmo-native-button gizmo-native-button--danger-outline"
                    :aria-label="$t('Delete') + ' · ' + tag.name"
                    :disabled="processing"
                    @click="deleteConfirm(index)"
                >
                    <font-awesome-icon icon="trash" />
                </button>
            </li>
        </ul>

        <TagEditDialog ref="tagEditDialog" :updated="tagsUpdated" :existing-tags="tagsList" />
        <Confirm ref="confirmDelete" btn-style="btn-danger" :yes-text="$t('Yes')" :no-text="$t('No')" @yes="deleteTag">
            {{ $t("confirmDeleteTagMsg") }}
        </Confirm>
    </div>
</template>

<script>
import { REQUEST_TIMEOUT_MS } from "../../socket-requests.ts";
import TagEditDialog from "../../components/TagEditDialog.vue";
import Tag from "../Tag.vue";
import Confirm from "../Confirm.vue";

export default {
    components: {
        Confirm,
        TagEditDialog,
        Tag,
    },

    data() {
        return {
            processing: false,
            tagsList: [],
            loadFailed: false,
            deletingTag: null,
        };
    },

    mounted() {
        this.getExistingTags();
    },

    methods: {
        /**
         * Reflect tag changes in the UI by fetching data. Callback for the edit tag dialog.
         * @returns {void}
         */
        tagsUpdated() {
            this.getExistingTags();
            this.$root.getMonitorList();
        },

        /**
         * Get list of tags from server
         * @returns {void}
         */
        getExistingTags() {
            this.processing = true;
            this.loadFailed = false;
            this.$root.emitWithTimeout(REQUEST_TIMEOUT_MS, "getTags", (res) => {
                this.processing = false;
                if (res.ok) {
                    this.tagsList = res.tags;
                } else {
                    this.loadFailed = true;
                }
            });
        },

        /**
         * Show confirmation for deleting a tag
         * @param {number} index index of the tag to delete in the local tagsList
         * @returns {void}
         */
        deleteConfirm(index) {
            this.deletingTag = this.tagsList[index];
            this.$refs.confirmDelete.show();
        },

        /**
         * Show dialog for adding a new tag
         * @returns {void}
         */
        addTag() {
            this.$refs.tagEditDialog.reset();
            this.$refs.tagEditDialog.show();
        },

        /**
         * Show dialog for editing a tag
         * @param {number} index index of the tag to edit in the local tagsList
         * @returns {void}
         */
        editTag(index) {
            this.$refs.tagEditDialog.show(this.tagsList[index]);
        },

        /**
         * Delete the tag "deletingTag" from server
         * @returns {void}
         */
        deleteTag() {
            this.processing = true;
            this.$root.emitWithTimeout(REQUEST_TIMEOUT_MS, "deleteTag", this.deletingTag.id, (res) => {
                this.$root.toastRes(res);
                this.processing = false;

                if (res.ok) {
                    this.tagsUpdated();
                }
            });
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
    },
};
</script>

<style lang="scss" scoped>
.tags-list-row, .tag-edit {
    display: flex;
    align-items: center;
    gap: 0.75rem;
}

.tag-edit {
    flex: 1;
    flex-wrap: wrap;
    min-width: 0;
    min-height: var(--control-height);
    padding: 0;
    border: 0;
    background: none;
    font-size: 0.875rem;
    text-align: start;

    :deep(.gizmo-tag__text) {
        white-space: normal;
        overflow-wrap: anywhere;
    }

    &:hover .tw-text-interactive {
        text-decoration: underline;
    }
}

.tag-count {
    margin-inline-start: auto;
    color: var(--color-text-muted);
    font-variant-numeric: tabular-nums;
}
</style>
