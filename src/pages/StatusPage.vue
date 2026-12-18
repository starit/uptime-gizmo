<template>
    <div v-if="loadError" class="status-page-shell" role="alert">
        <p>{{ $t("statusPageFailed") }}</p>
        <GizmoButton variant="secondary" @click="loadPage">{{ $t("Retry") }}</GizmoButton>
    </div>
    <p v-else-if="!loadedTheme" class="status-page-shell" role="status">{{ $t("Loading...") }}</p>
    <div
        v-else
        class="status-page-shell"
        :class="{ 'editor-open': enableEditMode, 'editor-preview': preview, 'show-settings': showSettings }"
    >
        <header v-if="enableEditMode" class="editor-bar">
            <a href="/manage-status-page" class="editor-back">
                <font-awesome-icon icon="chevron-down" />
                {{ $t("Status Pages") }}
            </a>
            <div v-if="$root.allowLoginDialog && !$root.loggedIn" class="editor-message" role="alert">
                {{ $t("statusPageLoginRequired") }}
                <a class="gizmo-native-button gizmo-native-button--secondary" href="/manage-status-page">{{ $t("Login") }}</a>
            </div>
            <div v-else-if="editorError" class="editor-message" role="alert">
                {{ $t("statusPageEditorFailed") }}
                <GizmoButton variant="secondary" @click="loadEditor">{{ $t("Retry") }}</GizmoButton>
            </div>
            <span v-else-if="!editorReady || !$root.socket.connected" class="editor-message" role="status">
                {{ $t("statusPageConnecting") }}
            </span>
            <template v-else>
                <GizmoButton v-if="!preview" class="editor-toggle" variant="secondary" @click="showSettings = !showSettings">
                    <font-awesome-icon :icon="showSettings ? 'list' : 'cog'" />
                    {{ $t(showSettings ? "statusPageStructure" : "statusPageConfigure") }}
                </GizmoButton>
                <GizmoButton variant="outline" :aria-pressed="preview" @click="togglePreview">
                    <font-awesome-icon :icon="preview ? 'edit' : 'eye'" />
                    {{ $t(preview ? "statusPageReturn" : "statusPagePreview") }}
                </GizmoButton>
                <GizmoButton v-if="!preview" class="editor-discard" variant="ghost" :disabled="loading || posting" @click="$refs.confirmDiscard.show()">
                    <font-awesome-icon icon="undo" />
                    {{ $t("Discard") }}
                </GizmoButton>
                <GizmoButton data-testid="save-button" :loading="loading" :disabled="posting" @click="requestSave">
                    <font-awesome-icon icon="save" />
                    {{ $t("Save") }}
                </GizmoButton>
            </template>
        </header>

        <StatusPageSettings
            v-if="enableEditMode && editorReady"
            v-show="!preview"
            ref="settings"
            v-model="config"
            :inert="loading || !$root.socket.connected || !$root.loggedIn"
            :slug-error="slugError"
            @delete="deleteDialog"
            @reset="resetToDefaultImage"
            @upload="showImageCropUploadMethod"
        />

        <!-- Main Status Page -->
        <div ref="main" class="main" :class="mainClass" :inert="loading || (editMode && (!$root.socket.connected || !$root.loggedIn))" data-testid="status-page-main">
            <div v-if="hasToken && !enableEditMode" class="status-page-admin">
                <a href="/manage-status-page" class="gizmo-native-button gizmo-native-button--secondary">
                    {{ $t("Status Pages") }}
                </a>
                <GizmoButton variant="outline" data-testid="edit-button" @click="edit">
                    <font-awesome-icon icon="edit" />
                    {{ $t("Edit Status Page") }}
                </GizmoButton>
            </div>

            <h1 class="title-flex" :class="titleFlexClass" data-testid="status-page-title">
                <span v-if="showStatusLogo" class="logo-wrapper" :class="logoWrapperClass">
                    <button v-if="editMode" type="button" class="logo-upload" :aria-label="$t('statusPageLogoUpload')" @click="showImageCropUploadMethod">
                        <img :src="logoURL" alt="" class="logo edit-mode" />
                        <font-awesome-icon class="icon-upload" icon="upload" />
                    </button>
                    <img v-else :src="logoURL" alt="" class="logo" />
                </span>

                <!-- Title -->
                <span class="status-page-heading">
                    <Editable
                        v-model="config.title"
                        :aria-label="editMode ? $t('Title') : undefined"
                        class="status-page-title-text"
                        tag="span"
                        :contenteditable="editMode"
                        :noNL="true"
                    />
                </span>
            </h1>

            <div class="overall-status" :class="overallMessage.tone">
                <div class="status-headline">
                    <div class="status-message" role="status">
                        <font-awesome-icon :icon="overallMessage.icon" />
                        <span>{{ $t(overallMessage.label) }}</span>
                    </div>
                    <span v-if="serviceCount && loadedData" class="service-summary">
                        {{ $t("statusPageSummary", { up: operationalCount, total: serviceCount }) }}
                    </span>
                </div>
                <div v-if="lastUpdateTime && !enableEditMode" class="refresh-info">
                    <div>{{ $t("lastUpdatedAt", { date: lastUpdateTimeDisplay }) }}</div>
                    <div v-if="updateCountdownText" data-testid="update-countdown-text">
                        {{ $t("statusPageRefreshIn", [updateCountdownText]) }}
                    </div>
                </div>
            </div>
            <div v-if="heartbeatError && !enableEditMode" class="feed-error" role="alert">
                {{ $t("statusPageStale") }}
                <GizmoButton variant="secondary" :loading="refreshing" @click="updateHeartbeatList">{{ $t("Retry") }}</GizmoButton>
            </div>

            <div v-if="editMode && !editIncidentMode" class="incident-tools">
                <GizmoButton variant="secondary" data-testid="create-incident-button" @click="createIncident">
                    <font-awesome-icon icon="bullhorn" />
                    {{ $t("Create Incident") }}
                </GizmoButton>
            </div>

            <!-- Incident Edit Form -->
            <IncidentEditForm
                v-if="
                    editIncidentMode &&
                    incident !== null &&
                    (!incident.id || !activeIncidents.some((i) => i.id === incident.id))
                "
                v-model="incident"
                :notice-class="incidentClass(incident.style)"
                :posting="posting"
                @post="postIncident"
                @cancel="cancelIncident"
            />

            <!-- Maintenance -->
            <template v-if="maintenanceList.length > 0">
                <div
                    v-for="maintenance in maintenanceList"
                    :key="maintenance.id"
                    class="status-notice status-notice--maintenance"
                    role="alert"
                >
                    <h2 class="status-notice__title">{{ maintenance.title }}</h2>
                    <!-- eslint-disable-next-line vue/no-v-html-->
                    <div class="content" v-html="maintenanceHTML(maintenance.description)"></div>
                    <MaintenanceTime :maintenance="maintenance" />
                </div>
            </template>

            <template v-for="activeIncident in activeIncidents" :key="activeIncident.id">
                <!-- Edit mode for this specific incident -->
                <IncidentEditForm
                    v-if="editIncidentMode && incident !== null && incident.id === activeIncident.id"
                    v-model="incident"
                    :notice-class="incidentClass(incident.style)"
                    :posting="posting"
                    @post="postIncident"
                    @cancel="cancelIncident"
                />
                <!-- Display mode for this incident -->
                <div
                    v-else
                    class="status-notice incident"
                    role="alert"
                    :class="incidentClass(activeIncident.style)"
                    data-testid="incident"
                >
                    <h2 class="status-notice__title" data-testid="incident-title">{{ activeIncident.title }}</h2>
                    <!-- eslint-disable vue/no-v-html -->
                    <div
                        class="content"
                        data-testid="incident-content"
                        v-html="getIncidentHTML(activeIncident.content)"
                    ></div>
                    <!-- eslint-enable vue/no-v-html -->
                    <!-- Incident Date -->
                    <div class="status-notice__meta date">
                        {{
                            $t("dateCreatedAtFromNow", {
                                date: $root.datetime(activeIncident.createdDate),
                                fromNow: dateFromNow(activeIncident.createdDate),
                            })
                        }}
                        <span v-if="activeIncident.lastUpdatedDate">
                            {{
                                $t("lastUpdatedAtFromNow", {
                                    date: $root.datetime(activeIncident.lastUpdatedDate),
                                    fromNow: dateFromNow(activeIncident.lastUpdatedDate),
                                })
                            }}
                        </span>
                    </div>
                    <div v-if="editMode" class="incident-actions">
                        <button class="gizmo-native-button gizmo-native-button--light" @click="resolveIncident(activeIncident)">
                            <font-awesome-icon icon="check" />
                            {{ $t("Resolve") }}
                        </button>
                        <button class="gizmo-native-button gizmo-native-button--light" @click="editIncident(activeIncident)">
                            <font-awesome-icon icon="edit" />
                            {{ $t("Edit") }}
                        </button>
                        <button
                            class="gizmo-native-button gizmo-native-button--danger-outline"
                            @click="$refs.incidentManageModal.showDelete(activeIncident)"
                        >
                            <font-awesome-icon icon="trash" />
                            {{ $t("Delete") }}
                        </button>
                    </div>
                </div>
            </template>

            <div v-if="incidentHistoryError" class="feed-error" role="alert">
                {{ $t("statusPageHistoryFailed") }}
                <GizmoButton variant="secondary" @click="loadIncidentHistory">{{ $t("Retry") }}</GizmoButton>
            </div>

            <!-- Description -->
            <strong v-if="editMode" class="description-label">{{ $t("Description") }}:</strong>
            <Editable
                v-if="editMode"
                v-model="config.description"
                :aria-label="$t('Description')"
                :contenteditable="editMode"
                tag="div"
                class="status-page-description"
                data-testid="description-editable"
            />
            <!-- eslint-disable vue/no-v-html-->
            <div
                v-if="!editMode && descriptionHTML"
                class="status-page-description"
                data-testid="description"
                v-html="descriptionHTML"
            ></div>
            <!-- eslint-enable vue/no-v-html-->

            <div v-if="editMode" class="status-page-editor-tools">
                <div class="service-tools-title">
                    <h2>{{ $t("Services") }}</h2>
                    <GizmoButton variant="secondary" data-testid="add-group-button" @click="addGroup">
                        <font-awesome-icon icon="plus" />
                        {{ $t("Add Group") }}
                    </GizmoButton>
                </div>
                <div v-if="sortedMonitorList.length" class="monitor-picker">
                    <div v-if="$root.publicGroupList.length > 1">
                        <label class="gizmo-field-label" for="target-group">{{ $t("statusPageDestination") }}</label>
                        <select id="target-group" v-model="destination" class="gizmo-native-control gizmo-native-select">
                            <option v-for="(group, index) in $root.publicGroupList" :key="group.id ?? `draft-${index}`" :value="group">
                                {{ group.name }}
                            </option>
                        </select>
                    </div>
                    <div>
                        <label class="gizmo-field-label" for="monitor-picker">{{ $t("Add a monitor") }}</label>
                        <VueMultiselect
                            id="monitor-picker"
                            v-model="selectedMonitor"
                            :options="sortedMonitorList"
                            :placeholder="$t('Add a monitor')"
                            :show-labels="false"
                            label="name"
                            track-by="id"
                            data-testid="monitor-select"
                        >
                            <template #option="{ option }">
                                <span>
                                    {{ option.pathName }}
                                    <Tag v-for="tag in option.tags" :key="tag.id" :item="tag" size="sm" />
                                </span>
                            </template>
                        </VueMultiselect>
                    </div>
                </div>
                <div v-else class="status-page-no-monitors">
                    {{ $t(Object.keys($root.monitorList).length ? "statusPageNoMore" : "No monitors available.") }}
                    <router-link to="/add" class="gizmo-native-button gizmo-native-button--secondary">
                        {{ $t("Add one") }}
                    </router-link>
                </div>
            </div>

            <div class="status-page-services">
                <div
                    v-if="editMode && $root.publicGroupList.length === 0 && loadedData"
                    class="status-page-empty"
                >
                    {{ $t("statusPageNothing") }}
                </div>

                <PublicGroupList
                    ref="groups"
                    :edit-mode="editMode"
                    :show-tags="config.showTags"
                    :show-certificate-expiry="config.showCertificateExpiry"
                    :show-only-last-heartbeat="config.showOnlyLastHeartbeat"
                />
            </div>

            <!-- Past Incidents -->
            <div v-if="pastIncidentCount > 0 || incidentHistoryHasMore" class="past-incidents-section">
                <h2 class="past-incidents-title">
                    {{ $t("Past Incidents") }}
                </h2>

                <div class="past-incidents-content">
                    <div
                        v-for="(dateGroup, dateKey) in groupedIncidentHistory"
                        :key="dateKey"
                        class="incident-date-group"
                    >
                        <h3 class="incident-date-header">{{ dateKey }}</h3>
                        <IncidentHistory
                            :incidents="dateGroup"
                            :edit-mode="editMode"
                            :loading="incidentHistoryLoading"
                            @edit-incident="$refs.incidentManageModal.showEdit($event)"
                            @delete-incident="$refs.incidentManageModal.showDelete($event)"
                            @resolve-incident="resolveIncident"
                        />
                    </div>

                    <div v-if="incidentHistoryHasMore" class="load-more-controls">
                        <span v-if="historyAppendFailed" role="alert">{{ $t("statusPageHistoryFailed") }}</span>
                        <button
                            class="gizmo-native-button gizmo-native-button--sm"
                            :disabled="incidentHistoryLoading"
                            @click="loadMoreIncidentHistory"
                        >
                            <span
                                v-if="incidentHistoryLoading"
                                class="gizmo-spinner-inline gizmo-spinner-inline--sm tw-me-1"
                                role="status"
                            ></span>
                            {{ $t(historyAppendFailed ? "Retry" : "Load More") }}
                        </button>
                    </div>
                </div>
            </div>

            <!-- Incident Manage Modal -->
            <IncidentManageModal
                v-if="editMode"
                ref="incidentManageModal"
                :slug="slug"
                @incident-updated="refreshIncident"
            />

            <footer class="status-page-footer">
                <img
                    class="status-page-mascot"
                    src="/images/gizmo-mascot-engineer-cutout.webp"
                    alt=""
                    width="448"
                    height="448"
                    loading="lazy"
                    decoding="async"
                >
                <div v-if="editMode" class="custom-footer-text">
                    <strong>{{ $t("Custom Footer") }}:</strong>
                </div>
                <Editable
                    v-if="editMode"
                    v-model="config.footerText"
                    :aria-label="$t('Footer Text')"
                    tag="div"
                    :contenteditable="editMode"
                    :noNL="false"
                    class="status-page-footer-text"
                    data-testid="custom-footer-editable"
                />
                <!-- eslint-disable vue/no-v-html-->
                <div
                    v-if="!editMode && footerHTML"
                    class="status-page-footer-text"
                    data-testid="footer-text"
                    v-html="footerHTML"
                ></div>
                <!-- eslint-enable vue/no-v-html-->

                <p v-if="config.showPoweredBy" data-testid="powered-by">
                    {{ $t("Powered by") }}
                    <a
                        href="https://github.com/starit/uptime-gizmo"
                        target="_blank"
                        rel="noopener noreferrer"
                    >{{ $root.appName }}</a>
                </p>
            </footer>
        </div>

        <StatusPageLogoDialog
            v-if="showImageCropUpload"
            @crop="cropSuccess"
            @close="showImageCropUpload = false"
        />

        <Confirm
            v-if="enableEditMode"
            ref="confirmSave"
            :yes-text="$t('Save')"
            :no-text="$t('Cancel')"
            @yes="save"
        >
            {{ $t("statusPageUnsavedIncident") }}
        </Confirm>

        <Confirm
            v-if="enableEditMode"
            ref="confirmDiscard"
            btn-style="btn-danger"
            :title="$t('statusPageDiscardTitle')"
            :subject="publishedTitle"
            :yes-text="$t('Discard')"
            :no-text="$t('Cancel')"
            @yes="discard"
        >
            {{ $t("statusPageDiscardHelp") }}
        </Confirm>

        <Confirm
            v-if="enableEditMode"
            ref="confirmDelete"
            btn-style="btn-danger"
            :title="$t('statusPageDeleteTitle')"
            :subject="publishedTitle"
            :yes-text="$t('Delete')"
            :no-text="$t('Cancel')"
            @yes="deleteStatusPage"
        >
            <bdi dir="ltr">/status/{{ slug }}</bdi>
            <p class="tw-mt-2">{{ $t("deleteStatusPageMsg") }}</p>
        </Confirm>

        <component is="style" v-if="config.customCSS" type="text/css">
            {{ config.customCSS }}
        </component>
    </div>
</template>

<script>
import axios from "axios";
import dayjs from "dayjs";
import duration from "dayjs/plugin/duration";
import Favico from "favico.js";
import StatusPageLogoDialog from "../components/StatusPageLogoDialog.vue";
import StatusPageSettings from "../components/StatusPageSettings.vue";
import GizmoButton from "../components/gizmo/GizmoButton.vue";
import { REQUEST_TIMEOUT_MS } from "../socket-requests.ts";
import { useToast } from "vue-toastification";
import { marked } from "marked";
import DOMPurify from "dompurify";
import Confirm from "../components/Confirm.vue";
import PublicGroupList from "../components/PublicGroupList.vue";
import MaintenanceTime from "../components/MaintenanceTime.vue";
import IncidentHistory from "../components/IncidentHistory.vue";
import IncidentManageModal from "../components/IncidentManageModal.vue";
import IncidentEditForm from "../components/IncidentEditForm.vue";
import { getResBaseURL } from "../util-frontend";
import { loadStatusPageFont, prefetchStatusPageFonts } from "../util-status-page-fonts";
import {
    STATUS_PAGE_ALL_DOWN,
    STATUS_PAGE_ALL_UP,
    STATUS_PAGE_MAINTENANCE,
    STATUS_PAGE_PARTIAL_DOWN,
    UP,
    MAINTENANCE,
} from "../util.ts";
import Tag from "../components/Tag.vue";
import VueMultiselect from "vue-multiselect";

const toast = useToast();
dayjs.extend(duration);

const leavePageMsg = "Do you really want to leave? you have unsaved changes!";

const favicon = new Favico({
    animation: "none",
});

export default {
    components: {
        PublicGroupList,
        StatusPageLogoDialog,
        Confirm,
        GizmoButton,
        StatusPageSettings,
        MaintenanceTime,
        Tag,
        VueMultiselect,
        IncidentHistory,
        IncidentManageModal,
        IncidentEditForm,
    },

    beforeRouteLeave() {
        return !this.enableEditMode || window.confirm(leavePageMsg);
    },

    props: {
        /** Override for the status page slug */
        overrideSlug: {
            type: String,
            required: false,
            default: null,
        },
    },

    data() {
        return {
            slug: null,
            slugError: "",
            publishedTitle: "",
            enableEditMode: false,
            enableEditIncidentMode: false,
            hasToken: false,
            config: {
                analyticsType: null,
                iconSize: "md",
                iconPosition: "left",
                titleSize: "md",
                textSize: "md",
                font: "sans",
            },
            selectedMonitor: null,
            incident: null,
            posting: false,
            previousIncident: null,
            showImageCropUpload: false,
            imgDataUrl: "/icon-512x512.png",
            loadedTheme: false,
            loadedData: false,
            baseURL: "",
            editorReady: false,
            editorError: false,
            preview: false,
            editorScrollTop: 0,
            showSettings: false,
            targetGroup: null,
            loadError: false,
            heartbeatError: false,
            refreshing: false,
            incidentHistoryError: false,
            historyAppendFailed: false,
            feedInterval: null,
            maintenanceList: [],
            lastUpdateTime: null,
            updateCountdown: null,
            updateCountdownText: null,
            loading: true,
            incidentHistory: [],
            historyRequest: 0,
            incidentHistoryLoading: false,
            incidentHistoryNextCursor: null,
            incidentHistoryHasMore: false,
        };
    },
    computed: {
        logoURL() {
            if (this.imgDataUrl.startsWith("data:")) {
                return this.imgDataUrl;
            } else {
                return this.baseURL + this.imgDataUrl;
            }
        },

        /**
         * If the monitor is added to public list, which will not be in this list.
         * @returns {object[]} List of monitors
         */
        sortedMonitorList() {
            let result = [];

            for (let id in this.$root.monitorList) {
                if (this.$root.monitorList[id] && !(id in this.$root.publicMonitorList)) {
                    let monitor = this.$root.monitorList[id];
                    result.push(monitor);
                }
            }

            result.sort((m1, m2) => {
                if (m1.active !== m2.active) {
                    if (m1.active === 0) {
                        return 1;
                    }

                    if (m2.active === 0) {
                        return -1;
                    }
                }

                if (m1.weight !== m2.weight) {
                    if (m1.weight > m2.weight) {
                        return -1;
                    }

                    if (m1.weight < m2.weight) {
                        return 1;
                    }
                }

                return m1.pathName.localeCompare(m2.pathName);
            });

            return result;
        },

        destination: {
            get() {
                const groups = this.$root.publicGroupList;
                return groups.includes(this.targetGroup) ? this.targetGroup : groups[0];
            },
            set(group) {
                this.targetGroup = group;
            },
        },

        editMode() {
            return this.enableEditMode && this.editorReady && !this.preview;
        },

        editIncidentMode() {
            return this.editMode && this.enableEditIncidentMode;
        },

        /**
         * Display size for the header logo. Unknown values fall back to medium.
         * @returns {"sm"|"md"|"lg"} sm, md, or lg
         */
        logoSize() {
            const size = this.config.iconSize;
            return size === "sm" || size === "lg" ? size : "md";
        },

        /**
         * Placement for the header logo. Unknown values fall back to left of the title.
         * @returns {"left"|"above"|"hidden"} left, above, or hidden
         */
        logoPosition() {
            const position = this.config.iconPosition;
            return position === "above" || position === "hidden" ? position : "left";
        },

        /**
         * Display size for the page title. Unknown values fall back to medium.
         * @returns {"sm"|"md"|"lg"} sm, md, or lg
         */
        titleSize() {
            const size = this.config.titleSize;
            return size === "sm" || size === "lg" ? size : "md";
        },

        /**
         * Size for body copy. Unknown values fall back to medium.
         * @returns {"sm"|"md"|"lg"} sm, md, or lg
         */
        textSize() {
            const size = this.config.textSize;
            return size === "sm" || size === "lg" ? size : "md";
        },

        /**
         * Typeface for the public page (title and body). Unknown values fall back to sans.
         * @returns {"sans"|"serif"|"mono"|"display"} sans, serif, mono, or display
         */
        pageFont() {
            const font = this.config.font;
            return font === "serif" || font === "mono" || font === "display" ? font : "sans";
        },

        /**
         * Hide the logo for visitors when the operator chose Hidden; keep it
         * visible in edit mode so they can still replace it.
         * @returns {boolean} Whether the logo should render
         */
        showStatusLogo() {
            return this.logoPosition !== "hidden" || this.editMode;
        },

        titleFlexClass() {
            return {
                "title-flex--logo-sm": this.logoSize === "sm",
                "title-flex--logo-md": this.logoSize === "md",
                "title-flex--logo-lg": this.logoSize === "lg",
                "title-flex--above": this.logoPosition === "above",
                "title-flex--no-logo": !this.showStatusLogo,
                "title-flex--title-sm": this.titleSize === "sm",
                "title-flex--title-md": this.titleSize === "md",
                "title-flex--title-lg": this.titleSize === "lg",
            };
        },

        /**
         * Editing state, public typeface and body size.
         * @returns {object} Class map for `.main`
         */
        mainClass() {
            return {
                edit: this.editMode,
                "status-page-main--font-sans": this.pageFont === "sans",
                "status-page-main--font-serif": this.pageFont === "serif",
                "status-page-main--font-mono": this.pageFont === "mono",
                "status-page-main--font-display": this.pageFont === "display",
                "status-page-main--text-sm": this.textSize === "sm",
                "status-page-main--text-md": this.textSize === "md",
                "status-page-main--text-lg": this.textSize === "lg",
            };
        },

        logoWrapperClass() {
            return {
                "logo-wrapper--preview-hidden": this.logoPosition === "hidden" && this.editMode,
            };
        },

        serviceCount() {
            return Object.keys(this.$root.publicMonitorList).length;
        },

        operationalCount() {
            return Object.values(this.$root.publicLastHeartbeatList).filter((beat) => beat.status === UP).length;
        },

        overallStatus() {
            if (Object.keys(this.$root.publicLastHeartbeatList).length === 0) {
                return -1;
            }

            let status = STATUS_PAGE_ALL_UP;
            let hasUp = false;

            for (let id in this.$root.publicLastHeartbeatList) {
                let beat = this.$root.publicLastHeartbeatList[id];

                if (beat.status === MAINTENANCE) {
                    return STATUS_PAGE_MAINTENANCE;
                } else if (beat.status === UP) {
                    hasUp = true;
                } else {
                    status = STATUS_PAGE_PARTIAL_DOWN;
                }
            }

            if (!hasUp) {
                status = STATUS_PAGE_ALL_DOWN;
            }

            return status;
        },

        overallMessage() {
            if (!this.loadedData && !this.heartbeatError) {
                return { icon: "spinner", label: "Loading...", tone: "overall-status--unknown" };
            }
            if (!this.serviceCount) {
                return { icon: "question-circle", label: "No Services", tone: "overall-status--unknown" };
            }
            switch (this.overallStatus) {
                case STATUS_PAGE_ALL_UP:
                    return { icon: "check-circle", label: "All Systems Operational", tone: "overall-status--up" };
                case STATUS_PAGE_PARTIAL_DOWN:
                    return { icon: "exclamation-circle", label: "Partially Degraded Service", tone: "overall-status--degraded" };
                case STATUS_PAGE_ALL_DOWN:
                    return { icon: "times-circle", label: "Degraded Service", tone: "overall-status--down" };
                case STATUS_PAGE_MAINTENANCE:
                    return { icon: "wrench", label: "maintenanceStatus-under-maintenance", tone: "overall-status--maintenance" };
                default:
                    return { icon: "question-circle", label: "Unknown", tone: "overall-status--unknown" };
            }
        },

        descriptionHTML() {
            if (this.config.description == null || !String(this.config.description).trim()) {
                return "";
            }
            return DOMPurify.sanitize(marked(this.config.description));
        },

        footerHTML() {
            if (this.config.footerText == null || !String(this.config.footerText).trim()) {
                return "";
            }
            return DOMPurify.sanitize(marked(this.config.footerText));
        },

        lastUpdateTimeDisplay() {
            return this.$root.datetime(this.lastUpdateTime);
        },

        /**
         * Get all active pinned incidents for display at the top
         * @returns {object[]} List of active pinned incidents
         */
        activeIncidents() {
            return this.incidentHistory.filter((i) => i.active && i.pin);
        },

        /**
         * Count of past incidents (non-active or unpinned)
         * @returns {number} Number of past incidents
         */
        pastIncidentCount() {
            return this.incidentHistory.filter((i) => !(i.active && i.pin)).length;
        },

        /**
         * Group past incidents (non-active or unpinned) by date for display
         * Active+pinned incidents are shown separately at the top, not in this section
         * @returns {object} Incidents grouped by date string
         */
        groupedIncidentHistory() {
            const groups = {};
            const pastIncidents = this.incidentHistory.filter((i) => !(i.active && i.pin));
            for (const incident of pastIncidents) {
                const dateKey = this.formatDateKey(incident.createdDate);
                if (!groups[dateKey]) {
                    groups[dateKey] = [];
                }
                groups[dateKey].push(incident);
            }
            return groups;
        },
    },
    watch: {
        pageFont: {
            immediate: true,
            handler(font) {
                loadStatusPageFont(font);
            },
        },

        enableEditMode(editing) {
            if (editing) {
                prefetchStatusPageFonts();
            }
        },

        /**
         * If connected to the socket and logged in, request private data of this statusPage
         * @param {boolean} loggedIn Is the client logged in?
         * @returns {void}
         */
        "$root.loggedIn"(loggedIn) {
            if (loggedIn && this.enableEditMode && !this.editorReady) {
                this.loadEditor();
            }
        },

        /**
         * Selected a monitor and add to the list.
         * @param {object} monitor Monitor to add
         * @returns {void}
         */
        selectedMonitor(monitor) {
            if (monitor) {
                if (this.$root.publicGroupList.length === 0) {
                    this.addGroup();
                }

                const group = this.destination;
                group.monitorList.push(monitor);
                this.$refs.groups?.expandGroup(group);
                this.selectedMonitor = null;
            }
        },

        // Set Theme
        "config.theme"() {
            this.$root.statusPageTheme = this.config.theme;
            this.loadedTheme = true;
        },

        "config.title"(title) {
            document.title = title;
        },

        "config.slug"() {
            this.slugError = "";
        },

        "$root.monitorList"() {
            let count = Object.keys(this.$root.monitorList).length;

            // Since publicGroupList is getting from public rest api, monitors' tags may not present if showTags = false
            if (count > 0) {
                for (let group of this.$root.publicGroupList) {
                    for (let monitor of group.monitorList) {
                        if (monitor.tags === undefined && this.$root.monitorList[monitor.id]) {
                            monitor.tags = this.$root.monitorList[monitor.id].tags;
                        }
                    }
                }
            }
        },
    },
    created() {
        this.hasToken = "token" in this.$root.storage();
        this.baseURL = getResBaseURL();
        window.addEventListener("beforeunload", this.warnBeforeLeave);
    },
    mounted() {
        this.slug = this.overrideSlug || this.$route.params.slug || "default";
        this.loadPage();
    },
    beforeUnmount() {
        window.removeEventListener("beforeunload", this.warnBeforeLeave);
        clearInterval(this.feedInterval);
        clearInterval(this.updateCountdown);
    },
    methods: {
        warnBeforeLeave(event) {
            if (this.enableEditMode && this.editorReady) {
                event.preventDefault();
                event.returnValue = leavePageMsg;
            }
        },

        async loadPage() {
            this.loadError = false;
            try {
                const { data } = await this.getData();
                this.applyStatusPageConfig(data.config);
                this.imgDataUrl = this.config.icon || this.imgDataUrl;
                // The page includes all pinned incidents, even those older than the first history page.
                this.incidentHistory = data.incidents || [];
                this.maintenanceList = data.maintenanceList;
                this.$root.publicGroupList = data.publicGroupList;
                this.loadedTheme = true;
                this.loading = false;
                this.loadIncidentHistory();
                if (this.hasToken && "edit" in this.$route.query) {
                    this.edit();
                } else {
                    this.updateHeartbeatList();
                    this.feedInterval = setInterval(this.updateHeartbeatList, Math.max(5, this.config.autoRefreshInterval) * 1000);
                }
            } catch (error) {
                if (error.response?.status === 404) {
                    location.href = "/page-not-found";
                }
                this.loadError = true;
            }
        },

        loadEditor() {
            this.editorError = false;
            this.$root.emitWithTimeout(REQUEST_TIMEOUT_MS, "getStatusPage", this.slug, (res) => {
                if (res.ok) {
                    this.applyStatusPageConfig(res.config, { editor: true });
                    this.publishedTitle = res.config.title;
                    this.editorReady = true;
                } else {
                    this.editorError = true;
                }
            });
        },

        togglePreview() {
            if (!this.preview) {
                this.editorScrollTop = this.$refs.main.scrollTop;
            }
            this.preview = !this.preview;
            this.$nextTick(() => {
                this.$refs.main.scrollTop = this.preview ? 0 : this.editorScrollTop;
            });
        },

        /**
         * Apply a status-page config payload and fill in display defaults.
         * @param {object} config Status page config from the API or socket
         * @param {{ editor?: boolean }} options When `editor` is set, empty custom CSS becomes a starter snippet
         * @returns {void}
         */
        applyStatusPageConfig(config, options = {}) {
            this.config = config || {};

            if (!this.config.domainNameList) {
                this.config.domainNameList = [];
            }

            if (options.editor && !this.config.customCSS) {
                this.config.customCSS = "body {\n" + "  \n" + "}\n";
            }

            const size = this.config.iconSize;
            this.config.iconSize = size === "sm" || size === "lg" ? size : "md";

            const position = this.config.iconPosition;
            this.config.iconPosition = position === "above" || position === "hidden" ? position : "left";

            const titleSize = this.config.titleSize;
            this.config.titleSize = titleSize === "sm" || titleSize === "lg" ? titleSize : "md";

            const textSize = this.config.textSize;
            this.config.textSize = textSize === "sm" || textSize === "lg" ? textSize : "md";

            const font = this.config.font ?? this.config.titleFont;
            this.config.font = font === "serif" || font === "mono" || font === "display" ? font : "sans";
        },

        /**
         * The banner class for an incident's chosen style.
         *
         * Written out rather than built from the value. The class used to be
         * concatenated, so the build never saw the literal name and dropped the
         * rule for every style except maintenance — which survived only because
         * a different element happens to spell it out. Incident banners reached
         * the public status page with no colour at all, and only in a production
         * build, where the unused-class sweep runs.
         * @param {string} style the style stored on the incident
         * @returns {string} a class the build can see
         */
        incidentClass(style) {
            return {
                info: "status-notice--info",
                warning: "status-notice--warning",
                danger: "status-notice--danger",
                primary: "status-notice--primary",
                light: "status-notice--light",
                dark: "status-notice--dark",
            }[style] ?? "status-notice--info";
        },

        /**
         * Get status page data
         * It should be preloaded in window.preloadData
         * @returns {Promise<any>} Status page data
         */
        getData: function () {
            if (window.preloadData) {
                return new Promise((resolve) =>
                    resolve({
                        data: window.preloadData,
                    })
                );
            } else {
                return axios.get("/api/status-page/" + this.slug, { timeout: REQUEST_TIMEOUT_MS });
            }
        },

        async updateHeartbeatList() {
            if (this.refreshing) {
                return;
            }
            this.refreshing = true;
            try {
                const { data } = await axios.get("/api/status-page/heartbeat/" + this.slug, { timeout: REQUEST_TIMEOUT_MS });
                if (this.enableEditMode) {
                    return;
                }
                this.heartbeatError = false;
                this.$root.heartbeatList = data.heartbeatList;
                this.$root.uptimeList = data.uptimeList;
                favicon.badge(Object.values(data.heartbeatList).filter((beats) => beats.at(-1)?.status === 0).length);
                this.loadedData = true;
                this.lastUpdateTime = dayjs();
                this.updateUpdateTimer();
            } catch {
                this.heartbeatError = true;
                clearInterval(this.updateCountdown);
                this.updateCountdownText = null;
            } finally {
                this.refreshing = false;
            }
        },

        /**
         * Setup timer to display countdown to refresh
         * @returns {void}
         */
        updateUpdateTimer() {
            clearInterval(this.updateCountdown);

            const tick = () => {
                // rounding here as otherwise we sometimes skip numbers in cases of time drift
                const countdown = dayjs.duration(
                    Math.round(
                        this.lastUpdateTime.add(Math.max(5, this.config.autoRefreshInterval), "seconds").diff(dayjs()) /
                            1000
                    ),
                    "seconds"
                );

                if (countdown.as("seconds") < 0) {
                    clearInterval(this.updateCountdown);
                } else {
                    this.updateCountdownText = countdown.format("mm:ss");
                }
            };
            tick();
            this.updateCountdown = setInterval(tick, 1000);
        },

        /**
         * Enable editing mode
         * @returns {void}
         */
        edit() {
            if (this.hasToken) {
                clearInterval(this.feedInterval);
                clearInterval(this.updateCountdown);
                this.enableEditMode = true;
                this.loadedData = true;
                this.$root.initSocketIO(true);
                if (this.$root.loggedIn) {
                    this.loadEditor();
                }
            }
        },

        requestSave() {
            if (!/^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/.test(this.config.slug.trim())) {
                this.showSlugError("statusPageInvalidPath");
                return;
            }
            if (this.enableEditIncidentMode && (this.incident?.title || this.incident?.content)) {
                this.$refs.confirmSave.show();
                return;
            }
            this.save();
        },

        showSlugError(message) {
            this.slugError = this.$t(message);
            this.preview = false;
            this.showSettings = true;
            this.$nextTick(() => this.$refs.settings.focusSlug());
        },

        /**
         * Save the status page
         * @returns {void}
         */
        save() {
            this.loading = true;
            this.config.slug = this.config.slug.trim().toLowerCase();
            this.$root.emitWithTimeout(
                REQUEST_TIMEOUT_MS, "saveStatusPage", this.slug, this.config, this.imgDataUrl, this.$root.publicGroupList,
                (res) => {
                    if (res.ok) {
                        this.enableEditMode = false;
                        this.$root.publicGroupList = res.publicGroupList;
                        location.href = "/status/" + this.config.slug;
                    } else {
                        this.loading = false;
                        if (res.msg === "statusPageTaken" || (res.msg?.includes("UNIQUE constraint") && res.msg.includes("slug"))) {
                            this.showSlugError("statusPageTaken");
                        } else {
                            toast.error(res.msg);
                        }
                    }
                }
            );
        },

        /**
         * Show dialog confirming deletion
         * @returns {void}
         */
        deleteDialog() {
            this.$refs.confirmDelete.show();
        },

        /**
         * Request deletion of this status page
         * @returns {void}
         */
        deleteStatusPage() {
            this.$root.emitWithTimeout(REQUEST_TIMEOUT_MS, "deleteStatusPage", this.slug, (res) => {
                if (res.ok) {
                    this.enableEditMode = false;
                    location.href = "/manage-status-page";
                } else {
                    this.$root.toastError(res.msg);
                }
            });
        },

        /**
         * Add a group to the status page
         * @returns {void}
         */
        addGroup() {
            let groupName = this.$t("Untitled Group");

            if (this.$root.publicGroupList.length === 0) {
                groupName = this.$t("Services");
            }

            this.$root.publicGroupList.unshift({
                name: groupName,
                monitorList: [],
            });
            this.targetGroup = this.$root.publicGroupList[0];
        },

        /**
         * Discard changes to status page
         * @returns {void}
         */
        discard() {
            this.enableEditMode = false;
            location.href = "/status/" + this.slug;
        },

        /**
         * Set URL of new image after successful crop operation
         * @param {string} imgDataUrl URL of image in data:// format
         * @returns {void}
         */
        cropSuccess(imgDataUrl) {
            this.imgDataUrl = imgDataUrl;
            this.showImageCropUpload = false;
        },

        /**
         * Show image crop dialog if in edit mode
         * @returns {void}
         */
        showImageCropUploadMethod() {
            if (this.editMode) {
                this.showImageCropUpload = true;
            }
        },

        /**
         * Reset logo image to the default Uptime Gizmo mark.
         * @returns {void}
         */
        resetToDefaultImage() {
            if (!this.editMode) {
                return;
            }

            this.imgDataUrl = "/icon-512x512.png";
            this.config.icon = this.imgDataUrl;
            toast.success(this.$t("imageResetConfirmation"));
        },

        /**
         * Create an incident for this status page
         * @returns {void}
         */
        createIncident() {
            this.enableEditIncidentMode = true;

            if (this.incident) {
                this.previousIncident = this.incident;
            }

            this.incident = {
                title: "",
                content: "",
                style: "primary",
            };
        },

        /**
         * Post the incident to the status page
         * @returns {void}
         */
        postIncident() {
            if (!this.incident.title?.trim() || !this.incident.content?.trim()) {
                this.$root.toastError(this.$t("statusPageIncidentRequired"));
                return;
            }

            this.posting = true;
            this.$root.emitWithTimeout(REQUEST_TIMEOUT_MS, "postIncident", this.slug, this.incident, (res) => {
                this.posting = false;
                if (res.ok) {
                    this.enableEditIncidentMode = false;
                    this.incident = null;
                    this.previousIncident = null;
                    this.refreshIncident(res.incident.id, res.incident);
                } else {
                    this.$root.toastError(res.msg);
                }
            });
        },

        /**
         * Edit an incident inline
         * @param {object} incident - The incident to edit
         * @returns {void}
         */
        editIncident(incident) {
            this.previousIncident = this.incident;
            this.incident = { ...incident };
            this.enableEditIncidentMode = true;
        },

        /**
         * Cancel creation or editing of incident
         * @returns {void}
         */
        cancelIncident() {
            this.enableEditIncidentMode = false;

            if (this.previousIncident) {
                this.incident = this.previousIncident;
                this.previousIncident = null;
            }
        },

        /**
         * Get HTML for incident content
         * @param {string} content - Markdown content
         * @returns {string} Sanitized HTML
         */
        getIncidentHTML(content) {
            if (content != null) {
                return DOMPurify.sanitize(marked(content));
            }
            return "";
        },

        /**
         * Get the relative time difference of a date from now
         * @param {any} date Date to get time difference
         * @returns {string} Time difference
         */
        dateFromNow(date) {
            const time = dayjs.utc(date);
            if (!time.isValid()) {
                return this.$t("Unknown");
            }
            const now = dayjs();
            const formatter = new Intl.RelativeTimeFormat(this.$i18n.locale);
            for (const unit of ["year", "month", "day", "hour", "minute"]) {
                const value = time.diff(now, unit);
                if (value) {
                    return formatter.format(value, unit);
                }
            }
            return formatter.format(time.diff(now, "second"), "second");
        },

        /**
         * Generate sanitized HTML from maintenance description
         * @param {string} description Text to sanitize
         * @returns {string} Sanitized HTML
         */
        maintenanceHTML(description) {
            if (description) {
                return DOMPurify.sanitize(marked(description));
            } else {
                return "";
            }
        },

        refreshIncident(id, incident) {
            this.incidentHistory = this.incidentHistory.filter((item) => item.id !== id);
            if (incident) {
                this.incidentHistory.unshift(incident);
            }
            this.loadIncidentHistory();
        },

        /**
         * Load incident history for the status page
         * @returns {void}
         */
        loadIncidentHistory() {
            this.loadIncidentHistoryWithCursor(null);
        },

        /**
         * Load incident history using cursor-based pagination
         * @param {string|null} cursor - Cursor for pagination (created_date of last item)
         * @param {boolean} append - Whether to append to existing list
         * @returns {void}
         */
        loadIncidentHistoryWithCursor(cursor, append = false) {
            const request = ++this.historyRequest;
            this.incidentHistoryLoading = true;
            this.incidentHistoryError = false;
            this.historyAppendFailed = false;
            const applyHistory = (res) => {
                if (request !== this.historyRequest) {
                    return;
                }
                this.incidentHistoryLoading = false;
                if (!res.ok) {
                    this.incidentHistoryError = !append;
                    this.historyAppendFailed = append;
                    return;
                }
                // A later history page can contain a pinned incident that was already displayed.
                const incoming = new Set(res.incidents.map((item) => item.id));
                const previous = this.incidentHistory.filter((item) => !incoming.has(item.id));
                const olderPins = previous.filter((item) => item.active && item.pin && item.createdDate <= res.nextCursor);
                this.incidentHistory = append ? [...previous, ...res.incidents] : [...res.incidents, ...olderPins];
                this.incidentHistoryNextCursor = res.nextCursor;
                this.incidentHistoryHasMore = res.hasMore;
            };

            if (this.enableEditMode) {
                this.$root.emitWithTimeout(REQUEST_TIMEOUT_MS, "getIncidentHistory", this.slug, cursor, applyHistory);
            } else {
                axios.get(`/api/status-page/${this.slug}/incident-history`, { params: { cursor }, timeout: REQUEST_TIMEOUT_MS })
                    .then(({ data }) => applyHistory(data))
                    .catch(() => applyHistory({ ok: false }));
            }
        },

        /**
         * Load more incident history using cursor-based pagination
         * @returns {void}
         */
        loadMoreIncidentHistory() {
            if (this.incidentHistoryHasMore && this.incidentHistoryNextCursor) {
                this.loadIncidentHistoryWithCursor(this.incidentHistoryNextCursor, true);
            }
        },

        /**
         * Format date key for grouping (e.g., "December 8, 2025")
         * @param {string} dateStr - ISO date string
         * @returns {string} Formatted date key
         */
        formatDateKey(dateStr) {
            if (!dateStr) {
                return this.$t("Unknown");
            }
            const date = dayjs.utc(dateStr).toDate();
            return date.toLocaleDateString(this.$i18n.locale, {
                year: "numeric",
                month: "long",
                day: "numeric",
            });
        },

        /**
         * Resolve an incident
         * @param {object} incident - The incident to resolve
         * @returns {void}
         */
        resolveIncident(incident) {
            this.$root.emitWithTimeout(REQUEST_TIMEOUT_MS, "resolveIncident", this.slug, incident.id, (res) => {
                this.$root.toastRes(res);
                if (res.ok) {
                    this.refreshIncident(incident.id, res.incident);
                }
            });
        },
    },
};
</script>

<style lang="scss" scoped>
.status-page-shell {
    /* Wide enough for the service list and heartbeat, still a composed page
       rather than the private workspace's 1040px canvas. */
    position: relative;
    box-sizing: border-box;
    width: 100%;
    max-width: 68rem;
    margin-inline: auto;
    padding: 1.75rem 1.25rem 2.5rem;
}

@media (max-width: 40rem) {
    .status-page-shell {
        padding: 1.25rem 1rem 2rem;
    }
}

.main {
    --status-font: var(--font-sans);
    --status-text-size: 1rem;
    display: flex;
    flex-direction: column;
    gap: 1.25rem;
    font-family: var(--status-font);
    font-size: var(--status-text-size);
    min-width: 0;
    overflow-wrap: anywhere;

    > * {
        min-width: 0;
        flex-shrink: 0;
    }

    :deep(img) {
        max-width: 100%;
    }

    :deep(pre), :deep(table) {
        display: block;
        max-width: 100%;
        overflow-x: auto;
    }
}

.editor-open {
    display: grid;
    grid-template-columns: clamp(21rem, 28%, 25rem) minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr);
    max-width: none;
    height: 100vh;
    height: 100dvh;
    padding: 0;
    overflow: hidden;

    .main {
        grid-column: 2;
        grid-row: 2;
        overflow-y: auto;
        padding: 1.5rem clamp(1rem, 3vw, 2.5rem) 2rem;
    }

    &.editor-preview .main {
        grid-column: 1 / -1;
        padding-inline: max(1.25rem, calc((100% - 65.5rem) / 2));
    }
}

.editor-bar, .editor-message, .feed-error, .service-tools-title, .status-page-admin, .incident-actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.5rem;
}

.editor-bar {
    grid-column: 1 / -1;
    padding: 0.625rem 1rem;
    background: var(--color-surface);
    border-bottom: 1px solid var(--color-border);
    overflow-wrap: anywhere;
}

.editor-back {
    display: inline-flex;
    align-items: center;
    gap: 0.625rem;
    min-height: 2.5rem;
    margin-inline-end: auto;
    font-weight: var(--weight-semibold);
    color: var(--color-text);

    svg {
        transform: rotate(90deg);
    }
}

.editor-bar .editor-toggle {
    display: none;
}

@media (max-width: 59.99rem) {
    .editor-open {
        grid-template-columns: minmax(0, 1fr);

        .main {
            grid-column: 1;
        }

        &:not(.show-settings) .sidebar,
        &.show-settings:not(.editor-preview) .main {
            display: none;
        }
    }

    .editor-bar .editor-toggle {
        display: inline-flex;
    }
}

@media (max-width: 40rem) {
    .editor-bar {
        display: grid;
        grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr) minmax(0, 0.8fr);
        padding: 0.375rem 0.75rem 0.625rem;

        .editor-back {
            grid-column: 1 / 3;
        }

        .editor-discard {
            grid-column: 3;
            grid-row: 1;
            justify-self: end;
        }

        .editor-message, .editor-back:only-child {
            grid-column: 1 / -1;
        }

        :deep(.gizmo-button), :deep(.gizmo-button__content) {
            white-space: normal;
            min-width: 0;
            padding-inline: 0.25rem;
        }

        :deep(.gizmo-button svg) {
            display: none;
        }
    }

    .editor-open.editor-preview .editor-bar {
        grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    }

    .editor-open .main, .editor-open.editor-preview .main {
        gap: 1rem;
        padding: 1rem 1rem calc(2rem + env(safe-area-inset-bottom));
    }
}

.status-page-main--font-serif {
    --status-font: "IBM Plex Serif", "Noto Serif", "Songti SC", "Noto Serif SC", serif;
}

.status-page-main--font-mono {
    --status-font: "IBM Plex Mono", "Noto Sans Mono", ui-monospace, monospace;
}

.status-page-main--font-display {
    --status-font: "Fraunces", "IBM Plex Serif", "Noto Serif", "Songti SC", "Noto Serif SC", serif;
}

.status-page-main--text-sm {
    --status-text-size: 0.875rem;
}

.status-page-main--text-md {
    --status-text-size: 1rem;
}

.status-page-main--text-lg {
    --status-text-size: 1.125rem;
}

.status-page-admin {
    justify-content: flex-end;
}

.incident-actions {
    margin-top: 1rem;
}

.feed-error {
    justify-content: space-between;
    color: var(--status-down-fg);
}

@media (max-width: 24rem) {
    .incident-actions button {
        flex: 1;
        padding-inline: 0.375rem;

        svg {
            display: none;
        }
    }
}

.main.edit :deep([contenteditable="true"]) {
    min-height: var(--control-height);
    padding: 0.5rem;
    overflow-wrap: anywhere;

    &:focus-visible {
        outline: 2px solid var(--color-focus-ring);
        outline-offset: 2px;
    }
}

.description-label {
    margin-bottom: -0.75rem;
}

.status-page-editor-tools {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 0.875rem;
    border-top: 1px solid var(--color-border);
    padding-top: 1rem;
}

.service-tools-title {
    justify-content: space-between;

    h2 {
        font-weight: var(--weight-semibold);
        font-size: 1.125rem;
        margin: 0;
    }
}

.monitor-picker {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr));
    gap: 0.75rem;

    > div {
        min-width: 0;
    }

    :deep(.multiselect__option) {
        white-space: normal;
        line-height: 1.4;
        overflow-wrap: anywhere;
    }
}

.status-page-no-monitors {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.75rem;
    color: var(--color-text-muted);
    font-size: 0.875rem;
}

.status-notice :deep(.content) {
    font-size: 0.875em;
    line-height: 1.55;
}

/*
 * The sentence a visitor came for. A tinted plate, not a raised card: status
 * tokens do the work, same language as incident and maintenance notices.
 */
.overall-status {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.625rem 1rem;
    padding: 1rem 1.125rem;
    border: 1px solid var(--color-border);
    border-inline-start-width: 3px;
    border-radius: var(--radius-md);
}

.status-message {
    display: flex;
    gap: 0.625rem;
    align-items: center;
    font-size: 1.1875em;
    font-weight: var(--weight-semibold);
    line-height: 1.4;

    svg {
        flex: none;
    }
}

.service-summary {
    display: block;
    margin-top: 0.25rem;
    font-size: max(0.875em, 0.75rem);
    font-variant-numeric: tabular-nums;
}

.refresh-info {
    display: flex;
    flex-wrap: wrap;
    gap: 0.125rem 0.875rem;
    font-size: max(0.8125em, 0.75rem);
    font-variant-numeric: tabular-nums;
    line-height: 1.45;
}

@media (min-width: 40rem) {
    .refresh-info {
        flex-direction: column;
        text-align: end;
    }
}

.overall-status--up {
    border-color: var(--status-up-border);
    border-inline-start-color: var(--status-up);
    background: var(--status-up-bg);
    color: var(--status-up-fg);
}

.overall-status--degraded {
    border-color: var(--status-degraded-border);
    border-inline-start-color: var(--status-degraded);
    background: var(--status-degraded-bg);
    color: var(--status-degraded-fg);
}

.overall-status--down {
    border-color: var(--status-down-border);
    border-inline-start-color: var(--status-down);
    background: var(--status-down-bg);
    color: var(--status-down-fg);
}

.overall-status--maintenance {
    border-color: var(--status-maintenance-border);
    border-inline-start-color: var(--status-maintenance);
    background: var(--status-maintenance-bg);
    color: var(--status-maintenance-fg);
}

.overall-status--unknown {
    border-color: var(--status-unknown-border);
    border-inline-start-color: var(--status-unknown);
    background: var(--status-unknown-bg);
    color: var(--status-unknown-fg);
}

.logo {
    display: block;
    height: var(--status-logo-size, 3.75rem);
    width: var(--status-logo-size, 3.75rem);
    object-fit: contain;
    transition: transform 200ms ease;

    &.edit-mode {
        cursor: pointer;

        &:hover {
            transform: scale(1.06);
        }
    }
}

.status-page-description {
    max-width: 40rem;
    margin: 0;
    color: var(--color-text-muted);
    font-size: max(0.875em, 0.8125rem);
    font-weight: var(--weight-normal);
    line-height: 1.55;

    :deep(p) {
        margin: 0 0 0.5em;
    }

    :deep(p:last-child) {
        margin-bottom: 0;
    }

    :deep(h1),
    :deep(h2),
    :deep(h3) {
        color: var(--color-text);
        font-size: 1em;
        font-weight: var(--weight-semibold);
        line-height: 1.35;
        margin: 0.7em 0 0.35em;
    }

    :deep(ul),
    :deep(ol) {
        margin: 0.35em 0 0.5em;
        padding-inline-start: 1.25rem;
    }
}

.status-page-footer-text {
    width: fit-content;
    max-width: min(100%, 36rem);
    text-align: start;
    margin: 0 auto 0.5rem;
    color: var(--color-text-subtle);
    line-height: 1.55;

    :deep(p) {
        margin: 0 0 0.4em;
    }

    :deep(p:last-child) {
        margin-bottom: 0;
    }
}

/* Logo and title sit on one row. The h1 uses font-size 0 so its own
   line box cannot become a flex strut; the heading grows with wrapped
   title text and stays vertically centred against the mark. */
h1.title-flex {
    --status-logo-size: 3.75rem;
    --status-title-size: 1.5rem;
    display: flex;
    flex-direction: row;
    align-items: center;
    gap: 0.75rem;
    margin: 0;
    max-width: 100%;
    min-width: 0;
    font-family: inherit;
    font-size: 0;
    font-weight: var(--weight-semibold);
    line-height: 1;
}

h1.title-flex--logo-sm {
    --status-logo-size: 2.5rem;
}

h1.title-flex--logo-md {
    --status-logo-size: 3.75rem;
}

h1.title-flex--logo-lg {
    --status-logo-size: 6rem;
}

h1.title-flex--title-sm {
    --status-title-size: 1.125rem;
}

h1.title-flex--title-md {
    --status-title-size: 1.5rem;
}

h1.title-flex--title-lg {
    --status-title-size: 2.5rem;
}

h1.title-flex--above {
    flex-direction: column;
    align-items: center;
    gap: 0.5rem;
    text-align: center;
}

h1.title-flex > .logo-wrapper {
    flex: none;
    align-self: center;
}

h1.title-flex > .status-page-heading {
    display: block;
    flex: 1 1 auto;
    align-self: center;
    box-sizing: border-box;
    height: auto;
    margin: 0;
    min-width: 0;
    font-size: var(--status-title-size);
    line-height: 1.35;
}

h1.title-flex--above > .status-page-heading {
    flex: 0 1 auto;
    width: 100%;
    text-align: center;
}

h1.title-flex .status-page-title-text,
h1.title-flex .status-page-heading :deep(.status-page-title-text),
h1.title-flex .status-page-heading :deep(span) {
    display: block;
    box-sizing: border-box;
    margin: 0;
    padding-block: 0.12em;
    font-size: var(--status-title-size);
    line-height: 1.35;
    overflow-wrap: anywhere;
    white-space: normal;
}

.logo-wrapper {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    position: relative;
    width: var(--status-logo-size, 3.75rem);
    height: var(--status-logo-size, 3.75rem);
    line-height: 0;

    &--preview-hidden {
        opacity: 0.55;
    }
}

.logo-upload {
    border: 0;
    padding: 0;
    background: none;
    cursor: pointer;
}

.icon-upload {
    position: absolute;
    inset-inline-end: 0;
    box-sizing: content-box;
    bottom: 0;
    font-size: 0.875rem;
    padding: 0.25rem;
    color: var(--color-text);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-surface);
}

.incident.status-notice {
    background: var(--color-surface);
    border-block-color: var(--color-border);
    border-inline-end-color: var(--color-border);

    .content {
        color: var(--color-text);
    }

    .date {
        color: var(--color-text-muted);
        opacity: 1;
    }
}

.incident .date {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem 0.875rem;
    font-size: max(0.8125em, 0.75rem);
    font-variant-numeric: tabular-nums;
}

.status-page-empty {
    padding: 1.25rem 1rem;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    color: var(--color-text-muted);
    font-size: 0.875em;
    text-align: center;
}

/* Supporting text reads as one quiet block. */
.status-page-footer {
    margin-top: 0.5rem;
    padding-top: 1.25rem;
    border-top: 1px solid var(--color-border);
    color: var(--color-text-muted);
    font-size: max(0.8125em, 0.75rem);
    text-align: center;

    p {
        margin: 0 0 0.35rem;
    }
}

.status-page-mascot {
    display: block;
    width: 5rem;
    height: auto;
    margin: 0 auto 0.85rem;
    pointer-events: none;
    filter: drop-shadow(0 8px 12px color-mix(in srgb, var(--color-text) 14%, transparent));
}

@media (max-width: 40rem) {
    .status-page-mascot {
        width: 4.25rem;
    }
}

.past-incidents-section {
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    overflow: hidden;
}

.past-incidents-title {
    margin: 0;
    padding: 0.625rem 1rem;
    background: var(--color-surface-subtle);
    color: var(--color-text-muted);
    font-size: max(0.875em, 0.8125rem);
    font-weight: var(--weight-semibold);
}

.incident-date-group + .incident-date-group {
    border-top: 1px solid var(--color-border);
}

.incident-date-header {
    margin: 0;
    padding: 0.75rem 1rem 0.25rem;
    color: var(--color-text-subtle);
    font-size: max(0.75em, 0.75rem);
    font-weight: var(--weight-medium);
}

.load-more-controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    justify-content: center;
    padding: 0.75rem 1rem 1rem;
}
</style>
