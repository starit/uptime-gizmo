<template>
    <div class="settings-workspace">
        <nav v-if="showSubMenu" class="gizmo-workspace-panel settings-menu" :aria-label="$t('Settings')">
            <h1 ref="menuTitle" tabindex="-1">{{ $t("Settings") }}</h1>
            <div class="settings-search">
                <font-awesome-icon class="search-icon" icon="search" />
                <input
                    ref="search"
                    v-model="query"
                    class="gizmo-native-control"
                    type="search"
                    :aria-label="$t('settingsSearch')"
                    :placeholder="$t('settingsSearch')"
                    @keydown.esc="!isComposing($event) && clearSearch()"
                />
                <button v-if="query" type="button" :aria-label="$t('monitorInventoryClearSearch')" @click="clearSearch">
                    <font-awesome-icon icon="times" />
                </button>
            </div>

            <div ref="items" class="settings-groups">
                <p v-if="!menuGroups.length" class="gizmo-field-help tw-p-3" role="status">{{ $t("settingsNoMatches") }}</p>
                <div v-for="group in menuGroups" :key="group.title" class="settings-group">
                    <h2>{{ $t(group.title) }}</h2>
                    <router-link
                        v-for="item in group.items"
                        :key="item.key"
                        class="settings-link"
                        :to="item.to"
                        @click="item.to === $route.fullPath && focusPage()"
                    >
                        <div class="menu-item">
                            <font-awesome-icon class="item-icon" :icon="item.icon" fixed-width />
                            <span>
                                {{ item.title }}
                                <span v-if="item.match" class="gizmo-field-help tw-block">{{ item.match }}</span>
                            </span>
                            <font-awesome-icon v-if="$root.isMobile" class="menu-next" icon="chevron-down" />
                        </div>
                    </router-link>
                </div>
                <button
                    v-if="$root.isMobile && !query && $root.loggedIn && $root.socket.token !== 'autoLogin'"
                    type="button"
                    class="menu-item logout"
                    @click="$root.logout"
                >
                    <font-awesome-icon class="item-icon" icon="sign-out-alt" fixed-width />
                    {{ $t("Logout") }}
                </button>
            </div>
        </nav>

        <div v-if="currentPage" class="gizmo-workspace-panel settings-content">
            <header class="settings-content-header">
                <router-link v-if="$root.isMobile" to="/settings" class="back-link">
                    <font-awesome-icon class="back-icon" icon="chevron-down" />
                    {{ $t("Settings") }}
                </router-link>
                <h1 ref="pageTitle" tabindex="-1">{{ subMenus[currentPage].title }}</h1>
            </header>

            <SettingsPanel
                :key="currentPage"
                :needs-settings="needsSettings"
                @ready="$route.hash && focusPage()"
            />
        </div>
    </div>
</template>

<script>
import SettingsPanel from "../components/settings/SettingsPanel.vue";
import { isComposing } from "../util-frontend";

const groups = {
    settingsPreferences: [ "general", "appearance", "users", "security" ],
    settingsMonitoring: [ "notifications", "tags", "monitor-history" ],
    settingsConnections: [ "proxies", "reverse-proxy", "docker-hosts", "remote-browsers", "web3", "ai", "api-keys" ],
    settingsSystem: [ "backup", "about" ],
};

// Index public labels only. Values may include credentials or private names.
const topics = {
    general: {
        identity: [ "instanceIdentity", "instanceGuide" ],
        timezones: [ "Display Timezone", "Server Timezone", "settingsTimezones" ],
        access: [ "settingsSiteAccess", "Primary Base URL", "Entry Page", "Search Engine Visibility" ],
        services: [ "settingsServices", "Steam API Key", "Globalping API Token", "chromeExecutable" ],
    },
    appearance: {
        preferences: [ "settingsBrowserPreferences", "Language", "Theme", "Theme - Heartbeat Bar", "styleElapsedTime" ],
        themes: [ "Custom Themes", "Import Theme", "Generate Theme" ],
    },
    security: {
        password: [ "Change Password" ],
        twoFactor: [ "Two Factor Authentication", "2FA Settings" ],
    },
    notifications: {
        channels: [ "settingsChannels", "Setup Notification" ],
        toasts: [ "monitorToastMessagesLabel", "toastErrorTimeout", "toastSuccessTimeout" ],
        expiry: [ "settingsCertificateExpiry", "settingsDomainExpiry", "settingsExpiry" ],
    },
    "monitor-history": {
        retention: [ "settingsRetention", "settingsRetentionDays" ],
        maintenance: [ "Shrink Database" ],
    },
    "reverse-proxy": { headers: [ "HTTP Headers", "Trust Proxy" ] },
};

export default {
    components: {
        SettingsPanel,
    },

    data() {
        return {
            query: "",
        };
    },

    computed: {
        currentPage() {
            return this.$route.path.split("/")[2] || null;
        },

        showSubMenu() {
            return !this.$root.isMobile || !this.currentPage;
        },

        needsSettings() {
            return [ "general", "notifications", "monitor-history", "security", "reverse-proxy", "ai", "api-keys", "about" ].includes(this.currentPage);
        },

        menuGroups() {
            const query = this.query.trim().toLocaleLowerCase();
            const result = [];
            for (const [ title, keys ] of Object.entries(groups)) {
                const items = [];
                for (const key of keys) {
                    if (key === "backup" && !this.$root.info.isAdmin) {
                        continue;
                    }
                    const item = this.subMenus[key];
                    const to = `/settings/${key}`;
                    if (item.title.toLocaleLowerCase().includes(query)) {
                        items.push({ ...item, key, to });
                        continue;
                    }
                    if (key === "security" && this.$root.socket.token === "autoLogin") {
                        continue;
                    }
                    for (const [ id, labels ] of Object.entries(topics[key] || {})) {
                        if (id === "maintenance" && this.$root.info.dbType !== "sqlite") {
                            continue;
                        }
                        const match = labels.map(label => this.$t(label)).find(label => label.toLocaleLowerCase().includes(query));
                        if (match) {
                            items.push({ ...item, key, to: `${to}#${id}`, match });
                            break;
                        }
                    }
                }
                if (items.length) {
                    result.push({ title, items });
                }
            }
            if (this.$root.isMobile) {
                const items = [
                    { key: "status", to: "/manage-status-page", title: this.$t("Status Pages"), icon: "window-restore" },
                    { key: "maintenance", to: "/maintenance", title: this.$t("Maintenance"), icon: "wrench" },
                ].filter(item => item.title.toLocaleLowerCase().includes(query));
                if (items.length) {
                    result.unshift({ title: "settingsShortcuts", items });
                }
            }
            return result;
        },

        subMenus() {
            return {
                general: {
                    title: this.$t("General"),
                    icon: "cog",
                },
                users: {
                    title: this.$t("Users"),
                    icon: "users",
                },
                appearance: {
                    title: this.$t("Appearance"),
                    icon: "palette",
                },
                ai: {
                    title: this.$t("AI"),
                    icon: "robot",
                },
                web3: {
                    title: this.$t("Web3"),
                    icon: "cubes",
                },
                notifications: {
                    title: this.$t("Notifications"),
                    icon: "bullhorn",
                },
                "reverse-proxy": {
                    title: this.$t("Reverse Proxy"),
                    icon: "network-wired",
                },
                tags: {
                    title: this.$t("Tags"),
                    icon: "tags",
                },
                "monitor-history": {
                    title: this.$t("Monitor History"),
                    icon: "heartbeat",
                },
                backup: {
                    title: this.$t("configurationBackupMenu"),
                    icon: "save",
                },
                "docker-hosts": {
                    title: this.$t("Docker Hosts"),
                    icon: "cubes",
                },
                "remote-browsers": {
                    title: this.$t("Remote Browsers"),
                    icon: "desktop",
                },
                security: {
                    title: this.$t("Security"),
                    icon: "lock",
                },
                "api-keys": {
                    title: this.$t("API Keys"),
                    icon: "key",
                },
                "api-docs": {
                    title: this.$t("API Documentation"),
                    icon: "book",
                },
                proxies: {
                    title: this.$t("Proxies"),
                    icon: "network-wired",
                },
                about: {
                    title: this.$t("About"),
                    icon: "info-circle",
                },
            };
        },
    },

    watch: {
        "$route.fullPath"() {
            this.loadGeneralPage();
            this.$nextTick(this.focusPage);
        },
        query() {
            this.$nextTick(() => {
                if (this.$refs.items) {
                    this.$refs.items.scrollTop = 0;
                    if (!this.query) {
                        this.revealCurrentItem();
                    }
                }
            });
        },
        "$root.isMobile"() {
            this.loadGeneralPage();
            this.$nextTick(this.revealCurrentItem);
        },
    },

    mounted() {
        this.loadGeneralPage();
        this.revealCurrentItem();
    },

    methods: {
        isComposing,
        /**
         * Clear the filter without moving focus out of the search box.
         * @returns {void}
         */
        clearSearch() {
            this.query = "";
            this.$refs.search.focus();
        },

        /**
         * Keep the active link in view within the independently scrolling rail.
         * @returns {void}
         */
        revealCurrentItem() {
            const list = this.$refs.items;
            const active = list?.querySelector(".active");
            if (active && !this.$root.isMobile) {
                const bounds = list.getBoundingClientRect();
                const item = active.getBoundingClientRect();
                list.scrollTop += Math.max(0, item.bottom - bounds.bottom) + Math.min(0, item.top - bounds.top);
            }
        },

        /**
         * Start a new task at its title, or at the section found by search.
         * @returns {void}
         */
        focusPage() {
            this.revealCurrentItem();
            const section = Array.from(this.$el.querySelectorAll(".settings-heading[id]")).find(
                heading => "#" + heading.id === this.$route.hash
            );
            if (section) {
                section.focus({ preventScroll: true });
                section.scrollIntoView({ block: "start" });
            } else {
                window.scrollTo(0, 0);
                (this.$refs.pageTitle || this.$refs.menuTitle)?.focus({ preventScroll: true });
            }
        },

        /**
         * Load the general settings page
         * For desktop only, on mobile do nothing
         * @returns {void}
         */
        loadGeneralPage() {
            if (this.$route.path.replace(/\/$/, "") === "/settings" && !this.$root.isMobile) {
                this.$router.replace("/settings/general");
            }
        },
    },
};
</script>

<style lang="scss" scoped>
.settings-workspace {
    --settings-inset: clamp(1rem, 2vw, 1.5rem);

    display: grid;
    grid-template-columns: clamp(14rem, 22%, 17rem) minmax(0, 1fr);
    gap: 1rem;
    align-items: start;
    max-width: 1240px;
    margin-inline: auto;
    overflow-wrap: anywhere;

    h1 {
        margin: 0;
    }
}

.settings-menu {
    position: sticky;
    top: calc(var(--app-header-height) + 1rem);
    display: flex;
    flex-direction: column;
    max-height: calc(100dvh - var(--app-header-height) - 2rem);
    padding: 0.5rem;

    h1 {
        margin: 0.5rem 0.625rem 0.75rem;
    }

    .settings-link {
        display: block;
        color: var(--color-text);
        text-decoration: none;
    }

    .settings-link:focus-visible,
    button:focus-visible {
        outline: 2px solid var(--color-focus-ring);
        outline-offset: -2px;
        border-radius: var(--radius-sm);
    }
}

.settings-search {
    position: relative;
    margin: 0 0.375rem 0.5rem;
    color: var(--color-text-muted);

    .search-icon, button {
        position: absolute;
        inset-block-start: 50%;
        transform: translateY(-50%);
    }

    .search-icon {
        inset-inline-start: 0.75rem;
        pointer-events: none;
    }

    input {
        padding-inline: 2.25rem 2.5rem;
    }

    input::-webkit-search-cancel-button {
        display: none;
    }

    button {
        inset-inline-end: 0;
        width: 2.5rem;
        height: 100%;
        color: inherit;
        background: none;
        border: 0;
    }
}

.settings-groups {
    overflow-y: auto;
    scrollbar-width: thin;
}

.settings-group {
    h2 {
        margin: 0.625rem 0.75rem 0.25rem;
        font-size: var(--text-meta);
        font-weight: var(--weight-medium);
        line-height: var(--line-meta);
        color: var(--color-text-muted);
    }

    + .settings-group {
        margin-top: 0.5rem;
        border-top: 1px solid var(--color-border);
    }
}

.menu-item {
    display: flex;
    align-items: center;
    gap: 0.625rem;
    min-height: var(--control-height);
    padding: 0.5rem 0.75rem;
    border-radius: var(--radius-sm);
    font-size: var(--text-name);
    line-height: var(--line-name);

    .item-icon {
        flex: none;
        color: var(--color-text-muted);
    }

    &:hover {
        background: var(--color-surface-hover);
    }

    .active & {
        padding-inline-start: calc(0.75rem - 4px);
        border-inline-start: 4px solid var(--color-interactive);
        border-start-start-radius: 0;
        border-end-start-radius: 0;
        background: var(--color-interactive-subtle);
        font-weight: var(--weight-semibold);

        .item-icon {
            color: var(--color-interactive);
        }
    }
}

.menu-next {
    margin-inline-start: auto;
    transform: rotate(-90deg);
    font-size: 0.75rem;

    &:dir(rtl) {
        transform: rotate(90deg);
    }
}

.logout {
    width: 100%;
    margin-top: 0.75rem;
    background: none;
    border: 0;

    &, .item-icon {
        color: var(--status-down-fg);
    }
}

.settings-content {
    container-type: inline-size;
    padding: var(--settings-inset);
}

.settings-content-header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.75rem;
    padding: 0.875rem var(--settings-inset);
    margin: calc(-1 * var(--settings-inset)) calc(-1 * var(--settings-inset)) 1.25rem;
    border-bottom: 1px solid var(--color-border);

    .back-link {
        display: inline-flex;
        align-items: center;
        gap: 0.375rem;
        min-height: var(--control-height);
        padding-inline-end: 0.75rem;
        border-inline-end: 1px solid var(--color-border);
        font-size: 0.875rem;
        text-decoration: none;
    }

    .back-icon {
        transform: rotate(90deg);

        &:dir(rtl) {
            transform: rotate(-90deg);
        }
    }
}

@media (prefers-reduced-motion: no-preference) {
    .settings-content :deep(.settings-fade-enter-active) {
        transition: opacity 120ms ease;
    }

    .settings-content :deep(.settings-fade-enter-from) {
        opacity: 0;
    }
}

.settings-content :deep(.settings-section + .settings-section) {
    padding-top: 1.25rem;
    margin-top: 1.25rem;
    border-top: 1px solid var(--color-border);
}

.settings-content :deep(.settings-heading) {
    margin: 0 0 0.875rem;
    scroll-margin-top: calc(var(--app-header-height) + 1rem);
    font-weight: var(--weight-semibold);
    font-size: 1.125rem;
    line-height: 1.4;
}

.settings-content :deep(.settings-grid) {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 19rem), 1fr));
    gap: 1rem 1.5rem;
}

.settings-content :deep(.settings-grid > *) {
    min-width: 0;
}

.settings-content :deep(.settings-options) {
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
}

.settings-content :deep(.settings-options .gizmo-native-check__label) {
    display: flex;
    align-items: center;
    min-height: var(--control-height);
}

.settings-content :deep(.settings-options .gizmo-native-check) {
    align-items: center;
}

.settings-content :deep(.settings-options .gizmo-native-check__input) {
    align-self: center;
    margin-block: 0;
}

@media (max-width: 767.98px) {
    .settings-workspace {
        --settings-inset: 0.875rem;

        grid-template-columns: minmax(0, 1fr);
    }

    .settings-menu {
        position: static;
        max-height: none;
    }

    .settings-content-header {
        padding-block: 0.5rem;
        margin-bottom: 1rem;
    }

    .menu-item {
        min-height: 2.875rem;
        font-size: 1rem;
    }
}
</style>
