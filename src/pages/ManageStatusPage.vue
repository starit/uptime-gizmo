<template>
    <div class="management-workspace">
        <header class="gizmo-page-header">
            <h1 class="gizmo-page-header__title">{{ $t("Status Pages") }}</h1>
            <router-link to="/add-status-page" class="gizmo-native-button gizmo-native-button--primary">
                <font-awesome-icon icon="plus" />
                {{ $t("New Status Page") }}
            </router-link>
        </header>

        <div v-if="!$root.statusPageListLoaded" class="gizmo-field-help" role="status">{{ $t("Loading...") }}</div>
        <GizmoEmptyState v-else-if="!pages.length" :title="$t('No status pages')" :description="$t('statusPageStart')" />
        <div v-else class="gizmo-workspace-panel page-directory">
            <div class="directory-tools">
                <label class="gizmo-field__label" for="page-search">{{ $t("statusPageFind") }}</label>
                <input
                    id="page-search"
                    v-model="query"
                    type="search"
                    :placeholder="$t('Search...')"
                    class="gizmo-native-control"
                    @keydown.esc="!isComposing($event) && (query = '')"
                />
                <span class="gizmo-field-help" role="status">{{ filteredPages.length }} / {{ pages.length }}</span>
            </div>

            <p v-if="!filteredPages.length" class="gizmo-field-help tw-p-4" role="status">{{ $t("statusPageNoMatch") }}</p>
            <ul v-else class="tw-list-none tw-m-0 tw-p-0">
                <li v-for="page in filteredPages" :key="page.slug" class="page-row">
                    <!-- A full navigation loads the public heartbeat feed independently of the dashboard. -->
                    <a :href="'/status/' + page.slug" class="page-identity">
                        <img :src="icon(page.icon)" alt="" width="44" height="44" />
                        <span>
                            <strong>{{ page.title }}</strong>
                            <bdi class="page-address">/status/{{ page.slug }}</bdi>
                            <bdi v-for="domain in page.domainNameList" :key="domain" class="page-address">{{ domain }}</bdi>
                        </span>
                    </a>
                    <div class="page-actions" role="group" :aria-label="page.title">
                        <a :href="'/status/' + page.slug" class="gizmo-native-button gizmo-native-button--secondary">
                            <font-awesome-icon icon="eye" />
                            {{ $t("statusPageView") }}
                        </a>
                        <a :href="'/status/' + page.slug + '?edit'" class="gizmo-native-button gizmo-native-button--outline">
                            <font-awesome-icon icon="edit" />
                            {{ $t("Edit") }}
                        </a>
                        <GizmoIconButton
                            class="delete-status-page"
                            :label="$t('Delete') + ' · ' + page.title"
                            :title="$t('Delete')"
                            @click="deleteDialog(page)"
                        >
                            <font-awesome-icon icon="trash" />
                        </GizmoIconButton>
                    </div>
                </li>
            </ul>
        </div>
        <Confirm
            ref="confirmDelete"
            btn-style="btn-danger"
            :title="$t('statusPageDeleteTitle')"
            :yes-text="$t('Delete')"
            :no-text="$t('Cancel')"
            @yes="deleteStatusPage"
        >
            <p>{{ $t("deleteStatusPageMsg") }}</p>
            <strong class="confirm-title">{{ selectedPage?.title }}</strong>
            <bdi class="page-address">/status/{{ selectedPage?.slug }}</bdi>
        </Confirm>
    </div>
</template>

<script>
import { REQUEST_TIMEOUT_MS } from "../socket-requests.ts";
import Confirm from "../components/Confirm.vue";
import GizmoEmptyState from "../components/gizmo/GizmoEmptyState.vue";
import GizmoIconButton from "../components/gizmo/GizmoIconButton.vue";
import { getResBaseURL, isComposing } from "../util-frontend";

export default {
    components: {
        Confirm,
        GizmoEmptyState,
        GizmoIconButton,
    },
    data() {
        return {
            selectedPage: null,
            query: "",
        };
    },
    computed: {
        pages() {
            return Object.values(this.$root.statusPageList);
        },
        filteredPages() {
            const search = this.query.trim().toLocaleLowerCase();
            return this.pages.filter(page =>
                [ page.title, "/status/" + page.slug, ...(page.domainNameList || []) ].some(value => value?.toLocaleLowerCase().includes(search))
            );
        },
    },
    methods: {
        isComposing,
        /**
         * Get the correct URL for the icon
         * @param {string} icon Path for icon
         * @returns {string} Correctly formatted path including port numbers
         */
        icon(icon) {
            if (!icon) {
                return "/icon-512x512.png";
            }
            if (icon === "/icon.svg" || icon === "/icon-512x512.png") {
                return icon;
            } else {
                return getResBaseURL() + icon;
            }
        },
        deleteDialog(page) {
            this.selectedPage = page;
            this.$refs.confirmDelete.show();
        },
        deleteStatusPage() {
            this.$root.emitWithTimeout(REQUEST_TIMEOUT_MS, "deleteStatusPage", this.selectedPage.slug, (res) => {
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
    max-width: 64rem;
    margin-inline: auto;
}

.gizmo-page-header {
    flex-direction: row;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.75rem;
    margin-bottom: 1rem;
}

.page-directory {
    padding: 0;
}

.directory-tools, .page-row, .page-identity, .page-actions {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    min-width: 0;
}

.directory-tools, .page-row {
    flex-wrap: wrap;
    padding: 1rem 1.25rem;
}

.directory-tools {
    input {
        flex: 1 1 12rem;
        max-width: 26rem;
    }

    span {
        margin: 0;
        margin-inline-start: auto;
        font-size: var(--text-meta);
        font-variant-numeric: tabular-nums;
    }
}

.page-row {
    border-top: 1px solid var(--color-border);
}

.page-identity {
    flex: 1 1 20rem;
    text-decoration: none;
    color: var(--color-text);
    overflow-wrap: anywhere;

    img {
        flex: none;
        object-fit: contain;
    }

    strong {
        font-size: var(--text-name);
        font-weight: var(--weight-medium);
        line-height: var(--line-name);
    }

    &:hover strong {
        color: var(--color-interactive);
        text-decoration: underline;
    }
}

.confirm-title {
    overflow-wrap: anywhere;
}

.page-address {
    display: block;
    font-size: var(--text-meta);
    line-height: var(--line-meta);
    color: var(--color-text-muted);
    overflow-wrap: anywhere;
}

.page-actions {
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-inline-start: auto;
}

.delete-status-page {
    color: var(--color-text-muted);

    &:hover, &:focus-visible {
        color: var(--status-down-fg);
        background: var(--status-down-bg);
    }
}

@media (max-width: 43rem) {
    .directory-tools, .page-row {
        padding: 0.875rem;
    }

    .directory-tools {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
        row-gap: 0.375rem;

        input {
            grid-area: 2 / 1 / 3 / -1;
            max-width: none;
        }
    }

    .page-actions {
        width: 100%;

        a {
            flex: 1 1 auto;
        }
    }
}
</style>
