<template>
    <!-- Group List -->
    <Draggable
        v-model="$root.publicGroupList"
        class="service-groups"
        :class="{ 'service-groups--empty': $root.publicGroupList.length === 0 }"
        :disabled="!editMode"
        :item-key="getGroupIdentifier"
        handle=".group-drag"
        :animation="100"
    >
        <template #item="group">
            <div class="service-group" data-testid="group">
                <h2 class="group-title">
                    <button
                        type="button"
                        class="collapse-toggle gizmo-focus-ring"
                        :aria-expanded="!isGroupCollapsed(group.element)"
                        :aria-label="$t(isGroupCollapsed(group.element) ? 'monitorInventoryExpandGroup' : 'monitorInventoryCollapseGroup', { name: group.element.name })"
                        @click="toggleGroup(group.element)"
                    >
                        <font-awesome-icon icon="chevron-down" class="chevron" />
                        <span v-if="!editMode" data-testid="group-name">{{ group.element.name }}</span>
                    </button>
                    <Editable
                        v-if="editMode"
                        v-model="group.element.name"
                        :contenteditable="true"
                        :aria-label="$t('Name')"
                        tag="span"
                        class="group-name"
                        data-testid="group-name"
                    />
                    <span class="group-count">{{ group.element.monitorList.length }}</span>
                    <StatusPageItemActions v-if="editMode" :group="group" />
                </h2>

                <transition name="slide-fade-up">
                    <div v-if="!isGroupCollapsed(group.element)" class="monitor-list tw-relative">
                        <div v-if="group.element.monitorList.length === 0" class="tw-text-center no-monitor-msg">
                            {{ $t("No Monitors") }}
                        </div>

                        <!-- Monitor List -->
                        <!-- animation is not working, no idea why -->
                        <Draggable
                            v-model="group.element.monitorList"
                            class="monitor-list"
                            group="same-group"
                            handle=".monitor-drag"
                            :disabled="!editMode"
                            :animation="100"
                            item-key="id"
                        >
                            <template #item="monitor">
                                <div class="item" data-testid="monitor">
                                    <div class="service-info">
                                        <a
                                            v-if="showLink(monitor)"
                                            :href="monitor.element.url"
                                            class="item-name"
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            data-testid="monitor-name"
                                        >
                                            {{ monitor.element.name }}
                                        </a>
                                        <p v-else class="item-name" data-testid="monitor-name">{{ monitor.element.name }}</p>
                                        <div class="extra-info">
                                            <Tag
                                                v-if="showCertificateExpiry && monitor.element.certExpiryDaysRemaining"
                                                :item="{
                                                    name: $t('Cert Exp.'),
                                                    value: formattedCertExpiryMessage(monitor),
                                                    color: certExpiryColor(monitor),
                                                }"
                                                size="sm"
                                            />
                                            <template v-if="showTags">
                                                <Tag
                                                    v-for="tag in monitor.element.tags"
                                                    :key="tag.id"
                                                    :item="tag"
                                                    size="sm"
                                                    data-testid="monitor-tag"
                                                />
                                            </template>
                                        </div>
                                    </div>
                                    <div class="service-health">
                                        <Status :status="statusOfLastHeartbeat(monitor.element.id)" />
                                        <div v-if="!showOnlyLastHeartbeat" class="item-uptime">
                                            {{ $t("statusPageUptime") }}
                                            <Uptime :monitor="monitor.element" type="24" />
                                        </div>
                                    </div>
                                    <div :key="$root.userHeartbeatBar" class="service-history">
                                        <HeartbeatBar size="mid" :monitor-id="monitor.element.id" />
                                    </div>
                                    <StatusPageItemActions
                                        v-if="editMode"
                                        class="service-actions"
                                        :group="group"
                                        :monitor="monitor"
                                        @moved="expandGroup"
                                    >
                                        <GizmoIconButton
                                            :label="$t('Monitor Setting', [monitor.element.name])"
                                            :title="$t('Settings')"
                                            data-testid="monitor-settings"
                                            @click="$refs.monitorSettingDialog.show(group, monitor)"
                                        >
                                            <font-awesome-icon icon="cog" />
                                        </GizmoIconButton>
                                    </StatusPageItemActions>
                                </div>
                            </template>
                        </Draggable>
                    </div>
                </transition>
            </div>
        </template>
    </Draggable>
    <MonitorSettingDialog ref="monitorSettingDialog" />
</template>

<script>
import StatusPageItemActions from "./StatusPageItemActions.vue";
import GizmoIconButton from "./gizmo/GizmoIconButton.vue";
import MonitorSettingDialog from "./MonitorSettingDialog.vue";
import Draggable from "vuedraggable";
import HeartbeatBar from "./HeartbeatBar.vue";
import Uptime from "./Uptime.vue";
import Tag from "./Tag.vue";
import Status from "./Status.vue";

export default {
    components: {
        MonitorSettingDialog,
        StatusPageItemActions,
        GizmoIconButton,
        Draggable,
        HeartbeatBar,
        Uptime,
        Tag,
        Status,
    },
    props: {
        /** Are we in edit mode? */
        editMode: {
            type: Boolean,
            required: true,
        },
        /** Should tags be shown? */
        showTags: {
            type: Boolean,
        },
        /** Should expiry be shown? */
        showCertificateExpiry: {
            type: Boolean,
        },
        /** Should only the last heartbeat be shown? */
        showOnlyLastHeartbeat: {
            type: Boolean,
        },
    },
    data() {
        return {
            draftKeys: new WeakMap(),
            draftCount: 0,
        };
    },
    methods: {
        expandGroup(group) {
            if (this.isGroupCollapsed(group)) {
                this.toggleGroup(group);
            }
        },

        /**
         * Toggle collapsed state for a group
         * @param {object} group Group to toggle
         * @returns {void}
         */
        toggleGroup(group) {
            if (!this.$router) {
                return;
            }

            const groupId = this.getGroupIdentifier(group);
            const collapsed = this.getCollapsedList();
            const index = collapsed.indexOf(groupId);

            if (index >= 0) {
                collapsed.splice(index, 1);
            } else {
                collapsed.push(groupId);
            }

            const query = { ...this.$route.query };
            if (collapsed.length > 0) {
                query.collapse = collapsed;
            } else {
                delete query.collapse;
            }

            this.$router.push({ query }).catch(() => {});
        },

        /**
         * Check if a group is collapsed
         * @param {object} group Group to check
         * @returns {boolean} Whether the group is collapsed
         */
        isGroupCollapsed(group) {
            return this.getCollapsedList().includes(this.getGroupIdentifier(group));
        },

        /**
         * Get list of collapsed group identifiers from the query param.
         * Vue Router normalises repeated params (?collapse=1&collapse=2) into an array.
         * @returns {string[]} Collapsed group identifiers
         */
        getCollapsedList() {
            const raw = this.$route.query.collapse;
            if (!raw) {
                return [];
            }
            // Normalise to array: a single query param is a string, repeated params are already an array
            return [].concat(raw);
        },

        /**
         * Should a link to the monitor be shown?
         * Attempts to guess if a link should be shown based upon if
         * sendUrl is set and if the URL is default or not.
         * @param {object} monitor Monitor to check
         * @param {boolean} ignoreSendUrl Should the presence of the sendUrl
         * property be ignored. This will only work in edit mode.
         * @returns {boolean} Should the link be shown
         */
        showLink(monitor, ignoreSendUrl = false) {
            // We must check if there are any elements in monitorList to
            // prevent undefined errors if it hasn't been loaded yet
            if (this.$parent.editMode && ignoreSendUrl && Object.keys(this.$root.monitorList).length) {
                return (
                    this.$root.monitorList[monitor.element.id].type === "http" ||
                    this.$root.monitorList[monitor.element.id].type === "keyword" ||
                    this.$root.monitorList[monitor.element.id].type === "json-query"
                );
            }
            return monitor.element.sendUrl && monitor.element.url && monitor.element.url !== "https://";
        },

        /**
         * Returns formatted certificate expiry or Bad cert message
         * @param {object} monitor Monitor to show expiry for
         * @returns {string} Certificate expiry message
         */
        formattedCertExpiryMessage(monitor) {
            if (monitor?.element?.validCert && monitor?.element?.certExpiryDaysRemaining) {
                return this.$t("days", monitor.element.certExpiryDaysRemaining);
            } else if (monitor?.element?.validCert === false) {
                return this.$t("noOrBadCertificate");
            } else {
                return this.$t("unknownDays");
            }
        },

        /**
         * Returns the status of the last heartbeat
         * @param {number} monitorId Id of the monitor to get status for
         * @returns {number} Status of the last heartbeat
         */
        statusOfLastHeartbeat(monitorId) {
            let heartbeats = this.$root.heartbeatList[monitorId] ?? [];
            let lastHeartbeat = heartbeats[heartbeats.length - 1];
            return lastHeartbeat?.status ?? -1;
        },

        /**
         * Returns certificate expiry color based on days remaining
         * @param {object} monitor Monitor to show expiry for
         * @returns {string} Color for certificate expiry
         */
        certExpiryColor(monitor) {
            if (monitor?.element?.validCert && monitor.element.certExpiryDaysRemaining > 7) {
                return "var(--status-up)";
            }
            return "var(--status-down)";
        },

        /**
         * Get unique identifier for a group
         * @param {object} group object
         * @returns {string} group identifier
         */
        getGroupIdentifier(group) {
            if (group.id !== undefined && group.id !== null) {
                return group.id.toString();
            }
            if (!this.draftKeys.has(group)) {
                this.draftKeys.set(group, "group" + this.draftCount++);
            }
            return this.draftKeys.get(group);
        },
    },
};
</script>

<style lang="scss" scoped>
/*
 * One surface for the whole service list. Every group used to be its own card,
 * so three groups of one monitor each produced three 90px cards around three
 * 24px rows, and the group headings floated outside them. Groups are now
 * sections inside a single container, separated by rules.
 */
.service-groups {
    container-type: inline-size;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    overflow: hidden;
}

.service-groups--empty {
    display: none;
}

.service-group + .service-group .group-title {
    border-top: 1px solid var(--color-border);
}

.group-title {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin: 0;
    padding: 0.25rem 0.5rem;
    background: var(--color-surface-subtle);
    color: var(--color-text);
    font-size: max(0.9375em, 0.875rem);
    font-weight: var(--weight-semibold);
}

.collapse-toggle {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    min-height: 2.5rem;
    min-width: 2.5rem;
    padding-inline: 0.5rem;
    border: none;
    background: transparent;
    color: inherit;
    text-align: start;
    overflow-wrap: anywhere;
    cursor: pointer;

    &:has(span) {
        flex: 1;
    }

    &:hover {
        color: var(--color-interactive);
    }

    .chevron {
        flex: none;
        margin-inline: 0.25rem;
        font-size: 0.8em;
        color: var(--color-text-muted);
    }

    &[aria-expanded="false"] .chevron {
        transform: rotate(-90deg);
    }
}

.group-title .group-name {
    flex: 1;
    min-width: 1.5rem;
    min-height: var(--control-height);
    padding: 0.5rem;
    line-height: 1.5;
    overflow-wrap: anywhere;
    white-space: normal;
}

.group-count {
    margin-inline: auto 0.5rem;
    color: var(--color-text-muted);
    font-size: 0.875rem;
    font-variant-numeric: tabular-nums;
}

.no-monitor-msg {
    position: absolute;
    inset: 0.75rem 0 auto;
    pointer-events: none;
    color: var(--color-text-muted);
    font-size: 0.875rem;
}

.monitor-list {
    min-height: 3rem;
}

.item {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, auto);
    align-items: center;
    gap: 0.625rem;
    min-height: 4.75rem;
    padding: 0.875rem 1rem;
    border-radius: 0;

    &:not(:first-child) {
        border-top: 1px solid var(--color-border);
    }

    &:hover {
        background: var(--color-surface-hover);
    }

    > * {
        min-width: 0;
    }
}

.item-name {
    margin: 0;
    color: var(--color-text);
    font-size: max(0.9375em, 0.875rem);
    font-weight: var(--weight-medium);
    overflow-wrap: anywhere;
    line-height: 1.47;
}

a.item-name {
    text-decoration: underline;
    text-underline-offset: 0.2em;
    text-decoration-color: var(--color-border-strong);

    &:hover {
        color: var(--color-interactive);
    }
}

.extra-info {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;

    &:not(:empty) {
        margin-top: 0.375rem;
    }

    > * {
        max-width: 100%;
        min-width: 0;
    }
}

.service-health {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.25rem 0.625rem;
    grid-row: 2;
    grid-column: 1 / -1;
}

.item-uptime {
    font-size: max(0.8125em, 0.75rem);
    line-height: 1.46;
    color: var(--color-text-muted);
    font-variant-numeric: tabular-nums;

    span {
        margin-inline-start: 0.25rem;
        color: var(--color-text);
        font-weight: var(--weight-semibold);
    }
}

.service-history {
    grid-column: 1 / -1;
}

.service-actions {
    grid-row: 1;
    grid-column: 2;
}

@container (min-width: 39rem) {
    .item {
        grid-template-columns: minmax(0, 1fr) 10rem minmax(0, 1fr);
        gap: 1.25rem;
    }

    .item:has(.service-actions) {
        grid-template-columns: minmax(0, 1fr) 10rem minmax(0, 1fr) auto;
        gap: 0.75rem;
    }

    .service-health {
        grid-column: 2;
        grid-row: 1;
        flex-direction: column;
        align-items: flex-start;
    }

    .service-history {
        grid-column: 3;
    }

    .service-actions {
        justify-content: flex-end;
        min-width: 7.5rem;
        grid-column: 4;
    }
}
</style>
