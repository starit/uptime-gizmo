<template>
    <transition name="slide-fade" appear>
        <div class="management-workspace">
            <h1 class="management-workspace-title tw-mb-3">
                {{ $t("Status Pages") }}
            </h1>

            <div>
                <router-link to="/add-status-page" class="gizmo-native-button gizmo-native-button--primary tw-mb-3">
                    <font-awesome-icon icon="plus" />
                    {{ $t("New Status Page") }}
                </router-link>
            </div>

            <div class="shadow-box management-workspace-surface">
                <template v-if="$root.statusPageListLoaded">
                    <span
                        v-if="Object.keys($root.statusPageList).length === 0"
                        class="tw-flex tw-items-center tw-justify-center tw-my-3"
                    >
                        {{ $t("No status pages") }}
                    </span>

                    <!-- use <a> instead of <router-link>, because the heartbeat won't load. -->
                    <a
                        v-for="statusPage in $root.statusPageList"
                        :key="statusPage.slug"
                        :href="'/status/' + statusPage.slug"
                        class="item"
                    >
                        <img :src="icon(statusPage.icon)" alt class="logo tw-me-2" />
                        <div class="info">
                            <div class="title">{{ statusPage.title }}</div>
                            <div class="slug">/status/{{ statusPage.slug }}</div>
                        </div>
                        <div class="actions">
                            <button
                                class="gizmo-native-button gizmo-native-button--danger delete-status-page"
                                @click.stop.prevent="deleteDialog(statusPage.slug)"
                            >
                                <font-awesome-icon icon="trash" />
                                <span>{{ $t("Delete") }}</span>
                            </button>
                        </div>
                    </a>
                </template>
                <div v-else class="tw-flex tw-items-center tw-justify-center tw-my-3 spinner">
                    <font-awesome-icon icon="spinner" size="2x" spin />
                </div>
            </div>
        </div>
    </transition>
    <Confirm
        ref="confirmDelete"
        btn-style="btn-danger"
        :yes-text="$t('Yes')"
        :no-text="$t('No')"
        @yes="deleteStatusPage"
    >
        {{ $t("deleteStatusPageMsg") }}
    </Confirm>
</template>

<script>
import Confirm from "../components/Confirm.vue";
import { getResBaseURL } from "../util-frontend";

export default {
    components: {
        Confirm,
    },
    data() {
        return {
            selectedStatusSlug: "",
        };
    },
    computed: {},
    mounted() {},
    methods: {
        /**
         * Get the correct URL for the icon
         * @param {string} icon Path for icon
         * @returns {string} Correctly formatted path including port numbers
         */
        icon(icon) {
            if (icon === "/icon.svg" || icon === "/icon-512x512.png") {
                return icon;
            } else {
                return getResBaseURL() + icon;
            }
        },
        deleteDialog(slug) {
            this.$data.selectedStatusSlug = slug;
            this.$refs.confirmDelete.show();
        },
        deleteStatusPage() {
            this.$root.getSocket().emit("deleteStatusPage", this.$data.selectedStatusSlug, (res) => {
                if (res.ok) {
                    this.$root.toastSuccess(this.$t("successDeleted"));
                    window.location.reload();
                } else {
                    this.$root.toastError(res.msg);
                }
            });
        },
    },
};
</script>

<style lang="scss" scoped>
.management-workspace {
    max-width: 960px;
}

.management-workspace-title {
    letter-spacing: -0.035em;
}

.management-workspace-surface {
    padding: 0.75rem;
    border: 1px solid var(--color-border);
}

.item {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    text-decoration: none;
    color: var(--color-text);
    border: 1px solid transparent;
    border-radius: var(--radius-md);
    transition: background-color 160ms ease, border-color 160ms ease;
    padding: 0.75rem;

    &:hover {
        background-color: var(--color-surface-hover);
        border-color: var(--color-border);

        & .actions {
            visibility: visible;
        }
    }

    $logo-width: 70px;

    .logo {
        width: $logo-width;
        height: $logo-width;

        // Better when the image is loading
        min-height: 1px;
    }

    .info {
        flex: 1 1 auto;

        /* Let a long title or slug wrap instead of pushing the delete button
           off the screen. */
        min-width: 0;
        overflow-wrap: anywhere;

        .title {
            font-weight: var(--weight-bold);
        font-size: 1.1rem;
        }

        .slug {
            font-size: 0.875rem;
        }
    }

    .actions {
        visibility: hidden;
        display: flex;
        align-items: center;

        .delete-status-page {
            flex: 1 1 auto;
            display: inline-flex;
            align-items: center;
            gap: 0.25rem;
        }
    }
}

@media (max-width: 770px) {
    .item {
        /* Give the title the room on a phone; 70px of logo left it a column. */
        .logo {
            width: 48px;
            height: 48px;
        }

        .actions {
            visibility: visible;

            .gizmo-native-button {
                padding: 10px;
            }

            span {
                display: none;
            }
        }
    }
}
</style>
