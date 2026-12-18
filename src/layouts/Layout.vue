<template>
    <div :class="classes" class="app-shell">
        <div v-if="!$root.socket.connected && !$root.socket.firstConnect" class="lost-connection" role="alert">
            <div class="lost-connection__inner">
                {{ $root.connectionErrorMsg }}
                <div v-if="$root.showReverseProxyGuide">
                    {{ $t("Using a Reverse Proxy?") }}
                    <a href="https://github.com/starit/uptime-gizmo/wiki/Reverse-Proxy" target="_blank">
                        {{ $t("Check how to config it for WebSocket") }}
                    </a>
                </div>
            </div>
        </div>

        <header v-if="$root.loggedIn" class="app-header" :class="{ 'app-header-mobile': $root.isMobile }">
            <div class="app-identity">
                <router-link
                    to="/dashboard"
                    class="app-brand"
                >
                    <BrandLogo class="app-brand-logo" />
                    <img class="app-brand-mark" :src="$root.isDark ? '/favicon-dark-48x48.png' : '/favicon-light-48x48.png'" :alt="$root.appName" />
                </router-link>
                <InstanceBadge v-if="instanceLabel" :label="instanceLabel" :tone="$root.info.instanceLabelTone" />
            </div>

            <nav v-if="!$root.isMobile" class="app-nav" :aria-label="$t('Dashboard')">
                <router-link to="/dashboard" class="app-nav-link" :class="{ active: onDashboard }" :title="$t('Dashboard')">
                    <font-awesome-icon class="app-nav-icon" icon="tachometer-alt" />
                    <span>{{ $t("Dashboard") }}</span>
                </router-link>
                <router-link to="/list" class="app-nav-link" :class="{ active: onMonitors }" :title="$t('monitorInventory')">
                    <font-awesome-icon class="app-nav-icon" icon="list" />
                    <span>{{ $t("monitorInventory") }}</span>
                </router-link>
                <router-link to="/manage-status-page" class="app-nav-link" :class="{ active: onStatusPages }" :title="$t('Status Pages')">
                    <font-awesome-icon class="app-nav-icon" icon="window-restore" />
                    <span>{{ $t("Status Pages") }}</span>
                </router-link>
            </nav>

            <a
                v-if="!$root.isMobile && hasNewVersion"
                target="_blank"
                href="https://github.com/starit/uptime-gizmo/releases"
                :aria-label="$t('New Update')"
                :title="$t('New Update')"
                class="gizmo-native-button gizmo-native-button--primary app-header-update"
            >
                <font-awesome-icon icon="arrow-alt-circle-up" />
                <span>{{ $t("New Update") }}</span>
            </a>

            <ul class="app-tools">
                <li class="app-nav-item">
                    <GizmoMenu align="end">
                        <template #trigger>
                            <button class="theme-trigger" type="button" :aria-label="$t('Theme')" :title="$t('Theme')">
                                <font-awesome-icon icon="palette" />
                            </button>
                        </template>
                        <GizmoMenuItem
                            v-for="mode in themeChoices"
                            :key="mode.id"
                            :class="{ active: $root.userTheme === mode.id }"
                            @select="$root.userTheme = mode.id"
                        >
                            {{ mode.name }}
                            <font-awesome-icon v-if="$root.userTheme === mode.id" icon="check" />
                        </GizmoMenuItem>
                    </GizmoMenu>
                </li>
                <li v-if="!$root.isMobile" class="app-nav-item">
                    <div class="dropdown-profile-pic">
                        <GizmoMenu align="end">
                            <template #trigger>
                                <button type="button" class="profile-menu-trigger" :aria-label="$t('User')">
                                    <span class="profile-pic">{{ $root.usernameFirstChar }}</span>
                                    <font-awesome-icon icon="angle-down" />
                                </button>
                            </template>

                            <i18n-t
                                v-if="$root.username != null"
                                tag="div"
                                keypath="signedInDisp"
                                class="gizmo-menu__label"
                            >
                                <strong>{{ $root.username }}</strong>
                            </i18n-t>
                            <div v-else class="gizmo-menu__label">
                                {{ $t("signedInDispDisabled") }}
                            </div>
                            <div class="gizmo-menu__separator" role="separator"></div>

                            <GizmoMenuItem as-child>
                                <router-link
                                    to="/maintenance"
                                    :class="{ active: onMaintenance }"
                                >
                                    <font-awesome-icon icon="wrench" />
                                    {{ $t("Maintenance") }}
                                </router-link>
                            </GizmoMenuItem>
                            <GizmoMenuItem as-child>
                                <router-link
                                    to="/settings/general"
                                    :class="{ active: onSettings }"
                                >
                                    <font-awesome-icon icon="cog" />
                                    {{ $t("Settings") }}
                                </router-link>
                            </GizmoMenuItem>
                            <GizmoMenuItem as-child>
                                <router-link to="/settings/api-docs" :class="{ active: onApiDocs }">
                                    <font-awesome-icon icon="book" />
                                    {{ $t("API Documentation") }}
                                </router-link>
                            </GizmoMenuItem>
                            <GizmoMenuItem as-child>
                                <a
                                    href="https://github.com/starit/uptime-gizmo/wiki"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                >
                                    <font-awesome-icon icon="info-circle" />
                                    {{ $t("Help") }}
                                </a>
                            </GizmoMenuItem>
                            <GizmoMenuItem
                                v-if="$root.loggedIn && $root.socket.token !== 'autoLogin'"
                                @select="$root.logout"
                            >
                                <font-awesome-icon icon="sign-out-alt" />
                                {{ $t("Logout") }}
                            </GizmoMenuItem>
                        </GizmoMenu>
                    </div>
                </li>
            </ul>
        </header>

        <main v-if="$root.loggedIn" class="app-main">
            <router-view />
        </main>
        <Login v-else-if="$root.allowLoginDialog" />
        <main v-else class="access-loading" role="status">
            {{ $root.socket.firstConnect || $root.socket.connected ? $t("Loading...") : $t("Reconnecting...") }}
        </main>

        <!-- Mobile Only -->
        <nav v-if="$root.isMobile && $root.loggedIn" class="bottom-nav" :aria-label="$t('Dashboard')">
            <router-link to="/dashboard" class="bottom-nav-link" :class="{ active: onDashboard }">
                <div><font-awesome-icon icon="tachometer-alt" /></div>
                {{ $t("Home") }}
            </router-link>

            <router-link to="/list" class="bottom-nav-link">
                <div><font-awesome-icon icon="list" /></div>
                {{ $t("List") }}
            </router-link>

            <router-link to="/add" class="bottom-nav-link">
                <div><font-awesome-icon icon="plus" /></div>
                {{ $t("Add") }}
            </router-link>

            <router-link to="/settings" class="bottom-nav-link" :class="{ active: onSettings || onApiDocs || onMaintenance || onStatusPages }">
                <div><font-awesome-icon icon="cog" /></div>
                {{ $t("Settings") }}
            </router-link>
        </nav>

        <button
            v-if="numActiveToasts != 0"
            type="button"
            class="clear-all-toast-btn"
            :aria-label="$t('dismissAllToasts')"
            :title="$t('dismissAllToasts')"
            @click="clearToasts"
        >
            <font-awesome-icon icon="times" aria-hidden="true" />
        </button>
    </div>
</template>

<script>
import Login from "../components/Login.vue";
import GizmoMenu from "../components/gizmo/GizmoMenu.vue";
import GizmoMenuItem from "../components/gizmo/GizmoMenuItem.vue";
import compareVersions from "compare-versions";
import { useToast } from "vue-toastification";
import BrandLogo from "../components/BrandLogo.vue";
import InstanceBadge from "../components/InstanceBadge.vue";
const toast = useToast();

export default {
    components: {
        BrandLogo,
        GizmoMenu,
        InstanceBadge,
        GizmoMenuItem,
        Login,
    },

    data() {
        return {
            toastContainer: null,
            numActiveToasts: 0,
            toastContainerObserver: null,
        };
    },

    computed: {
        themeChoices() {
            return [
                { id: "light", name: this.$t("Light") },
                { id: "dark", name: this.$t("Dark") },
                { id: "auto", name: this.$t("Auto") },
                ...this.$root.customThemes,
            ];
        },

        // Sent only to signed-in sessions, so the login screen never shows it.
        instanceLabel() {
            return this.$root.loggedIn ? this.$root.info.instanceLabel || "" : "";
        },

        /*
         * Which menu entry is the page you are on.
         *
         * Substring matching was the bug: API Documentation lives at
         * /settings/api-docs, so a path test of includes("settings") lit Settings
         * up as well, and two entries claimed to be the current page at once. The
         * maintenance test looked for a path — manage-maintenance — that no route
         * has, so that entry never lit up at all.
         */
        onApiDocs() {
            return this.$route.path === "/settings/api-docs";
        },

        // Every settings pane except API Documentation, which is its own entry.
        onSettings() {
            return this.$route.path.startsWith("/settings") && !this.onApiDocs;
        },

        onMaintenance() {
            return /^\/(maintenance|add-maintenance)(\/|$)/.test(this.$route.path);
        },

        onMonitors() {
            return this.$route.path === "/list";
        },

        /*
         * Which entry is current is decided here rather than left to
         * router-link-active, which marks any route beginning with the link's
         * path. Dashboard would light up on a monitor's own page, and both
         * Dashboard and Monitors would claim the list.
         */
        onDashboard() {
            return /^\/dashboard(\/|$)/.test(this.$route.path);
        },

        onStatusPages() {
            return /^\/(manage-status-page|add-status-page)(\/|$)/.test(this.$route.path);
        },

        // Theme or Mobile
        classes() {
            const classes = {};
            classes[this.$root.theme] = true;
            classes["mobile"] = this.$root.isMobile;
            classes["app-workspace"] = this.$root.loggedIn;
            return classes;
        },

        hasNewVersion() {
            if (this.$root.info.latestVersion && this.$root.info.version) {
                return compareVersions(this.$root.info.latestVersion, this.$root.info.version) >= 1;
            } else {
                return false;
            }
        },
    },

    watch: {},

    mounted() {
        this.toastContainer = document.querySelector(".bottom-right.toast-container");

        // Watch the number of active toasts
        this.toastContainerObserver = new MutationObserver((mutations) => {
            for (const mutation of mutations) {
                if (mutation.type === "childList") {
                    this.numActiveToasts = mutation.target.children.length;
                }
            }
        });

        if (this.toastContainer != null) {
            this.toastContainerObserver.observe(this.toastContainer, { childList: true });
        }
    },

    beforeUnmount() {
        this.toastContainerObserver.disconnect();
    },

    methods: {
        /**
         * Clear all toast notifications.
         * @returns {void}
         */
        clearToasts() {
            toast.clear();
        },
    },
};
</script>

<style lang="scss" scoped>
.app-shell {
    --app-header-height: 4rem;

    min-height: 100vh;
    background: var(--color-bg);

    &.app-workspace.light {
        background: var(--color-surface-subtle);
    }

    &.mobile {
        --app-header-height: 3.5rem;
    }

    &.mobile.app-workspace {
        --app-bottom-height: calc(4rem + env(safe-area-inset-bottom));
    }
}

.app-header {
    container: app-header / inline-size;
    position: sticky;
    top: 0;
    z-index: 1000;
    display: flex;
    align-items: center;
    height: var(--app-header-height);
    padding-inline: clamp(0.75rem, 1.75vw, 1.5rem);
    column-gap: 1rem;
    background: var(--color-surface);
    border-bottom: 1px solid var(--color-border);
}

.app-header-mobile {
    .instance-badge {
        max-width: 36vw;
    }
}

.app-identity {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    min-width: 0;
}

.app-brand {
    display: inline-flex;
    align-items: center;
    min-width: 0;
}

.app-header:not(.app-header-mobile) .app-brand {
    flex-shrink: 0;
}

.app-brand-mark {
    display: none;
    width: min(2.5rem, 48px);
    height: auto;
}

.app-brand-logo {
    display: block;
    width: min(11rem, 46vw);
    height: calc(var(--app-header-height) - 4px);
    object-fit: contain;
    margin-inline-start: -0.75rem;
}

.app-header-update {
    flex-shrink: 0;
    max-width: 13.5rem;
    margin-inline-start: auto;
    padding-block: 0.25rem;
    line-height: 1.3;
}

.app-nav,
.app-tools {
    display: flex;
    align-items: center;
    height: 100%;
    gap: 0.5rem;
}

.app-nav {
    container: app-nav / inline-size;
    flex: 1 0 8.5rem;
    margin-inline-start: 0.5rem;
}

.app-tools {
    padding: 0;
    margin: 0;
    margin-inline-start: auto;
    list-style: none;
}

.app-header-update + .app-tools { margin-inline-start: 0; }

.app-nav-item {
    display: flex;
    align-items: center;
    height: 100%;
}

.theme-trigger {
    width: 2.5rem;
    height: 2.5rem;
    color: var(--color-text-muted);
    border-radius: var(--radius-sm);

    &:hover {
        background: var(--color-surface-hover);
    }
}

.app-nav-link {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    height: 100%;
    min-width: min-content;
    justify-content: center;
    padding: 3px 0.875rem 0;
    border-bottom: 3px solid transparent;
    font-size: var(--text-name);
    line-height: 1.3;
    text-align: center;
    color: var(--color-text-muted);
    font-weight: var(--weight-medium);
    text-decoration: none;

    .app-nav-icon {
        flex-shrink: 0;
        font-size: 1rem;
    }

    &:hover {
        background-color: var(--color-interactive-subtle);
        color: var(--color-interactive);
    }

    /*
     * The current entry, marked from the route rather than by
     * router-link-active. That class matches on a path prefix, so it lit
     * Dashboard on every monitor page and never lit the entry the template was
     * already computing an `active` class for.
     */
    &.active {
        font-weight: var(--weight-semibold);
        border-bottom-color: var(--color-interactive);
        color: var(--color-interactive);
    }
}

.app-main {
    min-height: calc(100vh - var(--app-header-height));
    padding: 1rem 0 calc(1rem + var(--app-bottom-height, 0px));

    &:has(> .dashboard-shell.has-rail) {
        padding-block: 0;
    }
}

.access-loading {
    display: grid;
    min-height: 100dvh;
    place-items: center;
    color: var(--color-text-muted);
}

.lost-connection {
    padding: 0.75rem 1rem;
    background-color: var(--status-down-bg);
    border-bottom: 1px solid var(--status-down-border);
    color: var(--status-down-fg);
    overflow-wrap: anywhere;
    max-height: 25dvh;
    overflow-y: auto;
    width: 100%;
    z-index: 99999;
}

.app-workspace .lost-connection { position: fixed; }

// Profile Pic Button with Dropdown
.dropdown-profile-pic {
    user-select: none;

    .profile-menu-trigger {
        cursor: pointer;
        display: flex;
        gap: 0.375rem;
        align-items: center;
        border: 0;
        background-color: transparent;
        color: var(--color-text);
        padding: 0.5rem 0.75rem;
        border-radius: var(--radius-sm);

        &:hover {
            background-color: var(--color-surface-hover);
        }
    }

    .profile-pic {
        display: flex;
        align-items: center;
        justify-content: center;
        color: var(--color-brand-contrast);
        background-color: var(--color-brand);
        width: 1.75rem;
        height: 1.75rem;
        margin-inline-end: 0.25rem;
        border-radius: var(--radius-pill);
        font-weight: var(--weight-bold);
        font-size: 0.75rem;
    }
}

.bottom-nav {
    container: bottom-nav / inline-size;
    position: fixed;
    z-index: 1000;
    right: 0;
    bottom: 0;
    left: 0;
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    height: var(--app-bottom-height);
    padding: 0.25rem 0.5rem calc(0.25rem + env(safe-area-inset-bottom));
    background: var(--color-surface);
    border-top: 1px solid var(--color-border);
}

.bottom-nav-link {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-content: center;
    justify-items: center;
    gap: 0.2rem;
    min-width: 0;
    color: var(--color-text-subtle);
    font-size: 0.75rem;
    font-weight: var(--weight-medium);
    line-height: 1.25;
    overflow-wrap: anywhere;
    text-align: center;
    text-decoration: none;

    div {
        font-size: 1.05rem;
        line-height: 1;
    }

    &.router-link-exact-active,
    &.active {
        font-weight: var(--weight-semibold);
        color: var(--color-interactive);
        background: var(--color-interactive-subtle);
        border-radius: var(--radius-sm);
    }
}

@container bottom-nav (width < 14rem) {
    .bottom-nav-link {
        grid-column: span 2;
        display: flex;
        align-items: center;
        justify-content: center;
    }
}

/*
 * Appears only while toasts are on screen, so it reads as part of them: the same
 * surface, border and shadow the notifications themselves now use, rather than a
 * filled button competing with them for attention.
 */
.clear-all-toast-btn {
    position: fixed;
    right: 1rem;
    bottom: 1rem;
    z-index: 100;
    display: grid;
    place-items: center;
    width: 2.5rem;
    height: 2.5rem;
    padding: 0;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-pill);
    background: var(--color-surface);
    box-shadow: var(--shadow-float);
    color: var(--color-text-muted);
    font-size: 0.95rem;
    cursor: pointer;
    transition: background 0.15s ease, color 0.15s ease;

    &:hover {
        background: var(--color-surface-hover);
        color: var(--color-text);
    }

    &:focus-visible {
        outline: 2px solid var(--color-focus-ring);
        outline-offset: 2px;
    }
}

@media (max-width: 1023px) {
    .app-header { column-gap: min(0.5rem, 1vw); }

    .app-nav { margin-inline-start: 0; }
}

/* Text zoom can leave a tablet with less room than a phone at normal size. */
@container app-header (width < 45rem) {
    .app-header-update {
        width: 2.5rem;
        padding: 0;

        span { display: none; }
    }

    .app-identity,
    .app-tools { gap: 0.25rem; }

    .dropdown-profile-pic .profile-menu-trigger { padding-inline: 0.25rem; }
}

@container app-header (width < 35rem) {
    .app-header:not(.app-header-mobile) .app-brand,
    .app-identity:has(.instance-badge) .app-brand {
        .app-brand-logo { display: none; }
        .app-brand-mark { display: block; }
    }
}

/* The instance name and update link can leave very different amounts of room at the same width. */
@container app-nav (width < 29rem) {
    .app-nav-link {
        padding-inline: 0.5rem;
        font-size: 0.875rem;

        .app-nav-icon { display: none; }
    }
}

@container app-nav (width < 21rem) {
    .app-nav-link {
        min-width: 2.5rem;

        .app-nav-icon { display: block; }

        span {
            position: absolute;
            width: 1px;
            height: 1px;
            overflow: hidden;
            clip-path: inset(50%);
        }
    }
}

@media (max-width: 770px) {
    .clear-all-toast-btn {
        bottom: calc(var(--app-bottom-height, 0px) + 0.5rem);
    }
}
</style>
