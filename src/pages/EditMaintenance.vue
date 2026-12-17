<template>
    <div class="maintenance-editor">
        <header class="gizmo-page-header">
            <h1 class="gizmo-page-header__title">{{ pageName }}</h1>
        </header>
        <GizmoAlert v-if="loadError" tone="danger">
            {{ loadError }}
            <template #actions>
                <GizmoButton variant="secondary" @click="init">{{ $t("Retry") }}</GizmoButton>
            </template>
        </GizmoAlert>
        <p v-else-if="loading" class="gizmo-field-help" role="status">{{ $t("Loading...") }}</p>
        <form v-else class="gizmo-workspace-panel" @submit.prevent="submit">
            <div class="editor-columns">
                <section class="details">
                    <h2>{{ $t("General") }}</h2>
                    <div>
                        <label for="name" class="gizmo-field-label">{{ $t("Title") }}</label>
                        <input id="name" v-model="maintenance.title" class="gizmo-native-control" type="text" required />
                    </div>
                    <div>
                        <label for="description" class="gizmo-field-label">{{ $t("Description") }}</label>
                        <textarea
                            id="description"
                            v-model="maintenance.description"
                            class="gizmo-native-control"
                            rows="3"
                            aria-describedby="description-help"
                        ></textarea>
                        <div id="description-help" class="gizmo-field-help">{{ $t("markdownSupported") }}</div>
                    </div>
                    <div class="scope">
                        <label for="affected_monitors" class="gizmo-field-label">{{ $t("Affected Monitors") }}</label>
                        <p class="gizmo-field-help">{{ $t("affectedMonitorsDescription") }}</p>
                        <MaintenanceTargets
                            id="affected_monitors"
                            v-model="affectedMonitors"
                            :label="$t('Affected Monitors')"
                            :options="affectedMonitorsOptionsWithSelectAll"
                            field="pathName"
                            :placeholder="$t('Pick Affected Monitors...')"
                            :empty="$t('No monitors found')"
                            @select="onMonitorSelect"
                        />
                    </div>
                    <div>
                        <label :for="showOnAllPages ? 'show-on-all-pages' : 'selected_status_pages'" class="gizmo-field-label">
                            {{ $t("Status Pages") }}
                        </label>
                        <p class="gizmo-field-help">{{ $t("affectedStatusPages") }}</p>
                        <GizmoCheckbox id="show-on-all-pages" v-model="showOnAllPages">
                            {{ $t("All Status Pages") }}
                        </GizmoCheckbox>
                        <MaintenanceTargets
                            v-if="!showOnAllPages"
                            id="selected_status_pages"
                            v-model="selectedStatusPages"
                            :label="$t('Status Pages')"
                            :options="selectedStatusPagesOptions"
                            field="name"
                            :placeholder="$t('Select status pages...')"
                            :empty="$t('No status pages')"
                        />
                    </div>
                </section>

                <section class="schedule">
                    <h2>{{ $t("Date and Time") }}</h2>
                    <div>
                        <label for="strategy" class="gizmo-field-label">{{ $t("Strategy") }}</label>
                        <select id="strategy" v-model="maintenance.strategy" class="gizmo-native-control gizmo-native-select">
                            <option value="manual">{{ $t("strategyManual") }}</option>
                            <option value="single">{{ $t("Single Maintenance Window") }}</option>
                            <option value="cron">{{ $t("cronExpression") }}</option>
                            <option value="recurring-interval">{{ $t("Recurring") }} - {{ $t("recurringInterval") }}</option>
                            <option value="recurring-weekday">{{ $t("Recurring") }} - {{ $t("dayOfWeek") }}</option>
                            <option value="recurring-day-of-month">{{ $t("Recurring") }} - {{ $t("dayOfMonth") }}</option>
                        </select>
                        <p v-if="maintenance.strategy === 'manual'" class="gizmo-field-help">{{ $t("maintenanceManualHelp") }}</p>
                    </div>

                    <template v-if="maintenance.strategy === 'cron'">
                        <div>
                            <label for="cron" class="gizmo-field-label">{{ $t("cronExpression") }}</label>
                            <input id="cron" v-model="maintenance.cron" class="gizmo-native-control" type="text" required spellcheck="false" aria-describedby="cron-help" />
                            <div id="cron-help" class="gizmo-field-help">{{ $t("cronScheduleDescription", { description: cronDescription }) }}</div>
                        </div>
                        <div>
                            <label for="duration" class="gizmo-field-label">{{ $t("Duration (Minutes)") }}</label>
                            <input id="duration" v-model="maintenance.durationMinutes" type="number" class="gizmo-native-control" required min="1" step="1" />
                        </div>
                    </template>

                    <div v-if="maintenance.strategy === 'recurring-interval'">
                        <label for="interval-day" class="gizmo-field-label">
                            {{ $t("recurringInterval") }}
                            <template v-if="maintenance.intervalDay >= 1">
                                ({{ $t("recurringIntervalMessage", maintenance.intervalDay, [maintenance.intervalDay]) }})
                            </template>
                        </label>
                        <input id="interval-day" v-model="maintenance.intervalDay" type="number" class="gizmo-native-control" required min="1" max="3650" step="1" />
                    </div>

                    <fieldset v-if="maintenance.strategy === 'recurring-weekday'">
                        <legend class="gizmo-field-label">{{ $t("dayOfWeek") }}</legend>
                        <div class="days weekdays">
                            <label v-for="day in weekdays" :key="day.id">
                                <input :id="day.id" v-model="maintenance.weekdays" type="checkbox" :value="day.value" class="tw-sr-only" />
                                <span>{{ $t(day.langKey) }}</span>
                            </label>
                        </div>
                    </fieldset>
                    <fieldset v-if="maintenance.strategy === 'recurring-day-of-month'">
                        <legend class="gizmo-field-label">{{ $t("dayOfMonth") }}</legend>
                        <div class="days">
                            <label v-for="day in 31" :key="day">
                                <input :id="'day' + day" v-model="maintenance.daysOfMonth" type="checkbox" :value="day" class="tw-sr-only" />
                                <span>{{ day }}</span>
                            </label>
                        </div>
                        <div v-for="lastDay in lastDays" :key="lastDay.value" class="gizmo-native-check last-day">
                            <input :id="lastDay.langKey" v-model="maintenance.daysOfMonth" type="checkbox" :value="lastDay.value" class="gizmo-native-check__input" />
                            <label class="gizmo-native-check__label" :for="lastDay.langKey">{{ $t(lastDay.langKey) }}</label>
                        </div>
                    </fieldset>
                    <div v-if="maintenance.strategy.startsWith('recurring-')">
                        <label class="gizmo-field-label" for="dp-input-window">{{ $t("Maintenance Time Window of a Day") }}</label>
                        <Datepicker
                            v-model="maintenance.timeRange"
                            uid="window"
                            :dark="$root.isDark"
                            menu-class-name="maintenance-clock"
                            :aria-labels="{ input: $t('Maintenance Time Window of a Day') }"
                            :cancel-text="$t('Cancel')"
                            :select-text="$t('Select')"
                            timePicker
                            disableTimeRangeValidation
                            range
                        />
                    </div>

                    <template v-if="maintenance.strategy !== 'manual'">
                        <div>
                            <label for="timezone" class="gizmo-field-label">{{ $t("Timezone") }}</label>
                            <select id="timezone" v-model="maintenance.timezoneOption" class="gizmo-native-control gizmo-native-select">
                                <option value="SAME_AS_SERVER">{{ $t("sameAsServerTimezone") }}</option>
                                <option value="UTC">UTC</option>
                                <option v-for="zone in timezoneList" :key="zone.value" :value="zone.value">{{ zone.name }}</option>
                            </select>
                        </div>

                        <fieldset>
                            <legend v-if="maintenance.strategy !== 'single'" class="gizmo-field-label">{{ $t("Effective Date Range") }}</legend>
                            <div class="dates">
                                <div v-for="(key, index) in ['startDateTime', 'endDateTime']" :key="key">
                                    <label :for="key" class="gizmo-field-label">{{ $t(key) }}</label>
                                    <input
                                        :id="key"
                                        v-model="maintenance.dateRange[index]"
                                        type="datetime-local"
                                        max="9999-12-31T23:59"
                                        class="gizmo-native-control"
                                        :required="maintenance.strategy === 'single'"
                                    />
                                </div>
                            </div>
                        </fieldset>

                        <fieldset v-if="maintenance.strategy === 'single'">
                            <legend class="gizmo-field-label">{{ $t("maintenanceDuration") }}</legend>
                            <div class="durations">
                                <button
                                    v-for="minutes in [15, 30, 60, 120, 240, 480, 720, 1440]"
                                    :key="minutes"
                                    type="button"
                                    class="gizmo-native-button"
                                    :aria-pressed="currentDurationMinutes === minutes"
                                    @click="setQuickDuration(minutes)"
                                >
                                    {{ minutes < 60 ? $t("minuteShort", minutes) : $t("hours", minutes / 60) }}
                                </button>
                            </div>
                            <div class="gizmo-field-help">{{ $t("Sets end time based on start time") }}</div>
                        </fieldset>
                    </template>
                </section>
            </div>

            <footer class="editor-actions">
                <div class="scope-summary">
                    <span>{{ $t("monitorInventory") }} <strong>{{ affectedMonitors.length }}</strong></span>
                    <span>{{ $t("Status Pages") }} <strong>{{ statusPageCount }}</strong></span>
                </div>
                <div class="gizmo-action-bar">
                    <router-link to="/maintenance" class="gizmo-native-button gizmo-native-button--secondary">{{ $t("Cancel") }}</router-link>
                    <GizmoButton id="monitor-submit-btn" type="submit" :loading="processing">
                        {{ $t("Save") }}
                    </GizmoButton>
                </div>
            </footer>
        </form>

        <Confirm ref="confirmNoMonitors" :yes-text="$t('Yes')" :no-text="$t('No')" @yes="doSubmit">
            {{ $t("noMonitorsSelectedWarning") }}
        </Confirm>
    </div>
</template>

<script>
import Datepicker from "@vuepic/vue-datepicker";
import cronstrue from "cronstrue/i18n";
import { timezoneList } from "../util-frontend";
import { REQUEST_TIMEOUT_MS } from "../socket-requests.ts";
import Confirm from "../components/Confirm.vue";
import MaintenanceTargets from "../components/MaintenanceTargets.vue";
import GizmoAlert from "../components/gizmo/GizmoAlert.vue";
import GizmoButton from "../components/gizmo/GizmoButton.vue";
import GizmoCheckbox from "../components/gizmo/GizmoCheckbox.vue";

export default {
    components: { Datepicker, Confirm, MaintenanceTargets, GizmoAlert, GizmoButton, GizmoCheckbox },

    data() {
        return {
            loading: true,
            loadError: "",
            timezoneList: timezoneList(),
            processing: false,
            maintenance: {},
            affectedMonitors: [],
            affectedMonitorsOptions: [],
            showOnAllPages: false,
            selectedStatusPages: [],
            lastDays: [
                {
                    langKey: "lastDay1",
                    value: "lastDay1",
                },
            ],
            weekdays: [
                {
                    id: "weekday1",
                    langKey: "weekdayShortMon",
                    value: 1,
                },
                {
                    id: "weekday2",
                    langKey: "weekdayShortTue",
                    value: 2,
                },
                {
                    id: "weekday3",
                    langKey: "weekdayShortWed",
                    value: 3,
                },
                {
                    id: "weekday4",
                    langKey: "weekdayShortThu",
                    value: 4,
                },
                {
                    id: "weekday5",
                    langKey: "weekdayShortFri",
                    value: 5,
                },
                {
                    id: "weekday6",
                    langKey: "weekdayShortSat",
                    value: 6,
                },
                {
                    id: "weekday0",
                    langKey: "weekdayShortSun",
                    value: 0,
                },
            ],
        };
    },

    computed: {
        cronDescription() {
            if (!this.maintenance.cron) {
                return "";
            }

            let locale = "";

            if (this.$root.language) {
                locale = this.$root.language.replace("-", "_");
            }

            // Special handling
            // If locale is also not working in your language, you can map it here
            // https://github.com/bradymholt/cRonstrue/tree/master/src/i18n/locales
            if (locale === "zh_HK") {
                locale = "zh_TW";
            }

            try {
                return cronstrue.toString(this.maintenance.cron, {
                    locale,
                });
            } catch (e) {
                return this.$t("invalidCronExpression", e.message);
            }
        },

        selectedStatusPagesOptions() {
            return Object.values(this.$root.statusPageList).map((statusPage) => {
                return {
                    id: statusPage.id,
                    name: statusPage.title,
                };
            });
        },

        affectedMonitorsOptionsWithSelectAll() {
            if (!this.affectedMonitorsOptions.length) {
                return [];
            }
            return [
                {
                    id: "select-all",
                    pathName: this.affectedMonitorsAllSelected ? this.$t("Deselect All") : this.$t("Select All"),
                },
                ...this.affectedMonitorsOptions,
            ];
        },

        affectedMonitorsAllSelected() {
            return (
                this.affectedMonitors.length > 0 && this.affectedMonitors.length === this.affectedMonitorsOptions.length
            );
        },

        pageName() {
            let name = "Schedule Maintenance";

            if (this.isEdit) {
                name = "Edit Maintenance";
            } else if (this.isClone) {
                name = "Clone Maintenance";
            }
            return this.$t(name);
        },

        isAdd() {
            return this.$route.path === "/add-maintenance";
        },

        isEdit() {
            return this.$route.path.startsWith("/maintenance/edit");
        },

        isClone() {
            return this.$route.path.startsWith("/maintenance/clone");
        },

        /**
         * Check if maintenance has monitors
         * @returns {boolean} True if maintenance has monitors
         */
        hasMonitors() {
            return this.affectedMonitors.length > 0;
        },

        /**
         * Check if maintenance status pages assigned
         * @returns {boolean} True if maintenance status pages
         */
        hasStatusPages() {
            return this.statusPageCount > 0;
        },

        statusPageCount() {
            return this.showOnAllPages ? this.selectedStatusPagesOptions.length : this.selectedStatusPages.length;
        },

        /**
         * Calculate the current duration in minutes between start and end dates
         * @returns {number|null} Duration in minutes, or null if dates are invalid
         */
        currentDurationMinutes() {
            if (!this.maintenance.dateRange?.[0] || !this.maintenance.dateRange?.[1]) {
                return null;
            }
            const start = new Date(this.maintenance.dateRange[0]);
            const end = new Date(this.maintenance.dateRange[1]);
            if (isNaN(start.getTime()) || isNaN(end.getTime())) {
                return null;
            }
            return Math.round((end.getTime() - start.getTime()) / 60000);
        },
    },
    mounted() {
        this.init();
    },
    methods: {
        read(event, ...args) {
            return new Promise((resolve, reject) => {
                this.$root.emitWithTimeout(REQUEST_TIMEOUT_MS, event, ...args, (res) => {
                    if (res.ok) {
                        resolve(res);
                    } else {
                        reject(new Error(res.msg));
                    }
                });
            });
        },

        async init() {
            this.loadError = "";
            this.loading = true;
            try {
                await this.read("getMonitorList");
                this.affectedMonitorsOptions = Object.values(this.$root.monitorList)
                    .sort((a, b) => b.active - a.active || b.weight - a.weight || a.pathName.localeCompare(b.pathName))
                    .map(({ id, pathName }) => ({ id, pathName }));

                if (this.isAdd) {
                    this.newMaintenance();
                    return;
                }

                // Wait for both sets of targets before editing so a slow response cannot erase a selection.
                const id = this.$route.params.id;
                const [{ maintenance }, { monitors }, { statusPages }] = await Promise.all([
                    this.read("getMaintenance", id),
                    this.read("getMonitorMaintenance", id),
                    this.read("getMaintenanceStatusPage", id),
                ]);
                this.maintenance = maintenance;

                if (this.isClone) {
                    this.maintenance.id = undefined;
                    this.maintenance.title = this.$t("cloneOf", [this.maintenance.title]);
                }

                const ids = new Set(Object.values(monitors).map(monitor => monitor.id));
                this.affectedMonitors = this.affectedMonitorsOptions.filter(monitor => ids.has(monitor.id));
                this.selectedStatusPages = Object.values(statusPages).map(({ id, title }) => ({ id, name: title }));
                this.showOnAllPages = this.selectedStatusPages.length > 0 &&
                    this.selectedStatusPages.length === this.selectedStatusPagesOptions.length;
            } catch (error) {
                this.loadError = error.message;
            } finally {
                this.loading = false;
            }
        },

        newMaintenance() {
            // Get current date/time in local timezone
            const now = new Date();
            const oneHourLater = new Date(now.getTime() + 60 * 60000);

            const formatDateTime = (date) => {
                const year = date.getFullYear();
                const month = String(date.getMonth() + 1).padStart(2, "0");
                const day = String(date.getDate()).padStart(2, "0");
                const hours = String(date.getHours()).padStart(2, "0");
                const minutes = String(date.getMinutes()).padStart(2, "0");
                return `${year}-${month}-${day}T${hours}:${minutes}`;
            };

            this.maintenance = {
                title: "",
                description: "",
                strategy: "single",
                active: 1,
                cron: "30 3 * * *",
                durationMinutes: 60,
                intervalDay: 1,
                dateRange: [formatDateTime(now), formatDateTime(oneHourLater)],
                timeRange: [
                    {
                        hours: 2,
                        minutes: 0,
                    },
                    {
                        hours: 3,
                        minutes: 0,
                    },
                ],
                weekdays: [],
                daysOfMonth: [],
                timezoneOption: "SAME_AS_SERVER",
            };
        },

        onMonitorSelect(selectedOption) {
            if (selectedOption.id === "select-all") {
                this.affectedMonitors = this.affectedMonitors.filter((m) => m.id !== "select-all");

                if (this.affectedMonitorsAllSelected) {
                    this.affectedMonitors = [];
                } else {
                    this.affectedMonitors = this.affectedMonitorsOptions.slice();
                }
            }
        },

        /**
         * Set quick duration for single maintenance
         * Calculates end time based on start time + duration in minutes
         * @param {number} minutes Duration in minutes
         * @returns {void}
         */
        setQuickDuration(minutes) {
            if (!this.maintenance.dateRange[0]) {
                this.$root.toastError(this.$t("Please set start time first"));
                return;
            }

            const startDate = new Date(this.maintenance.dateRange[0]);
            const endDate = new Date(startDate.getTime() + minutes * 60000);

            const year = endDate.getFullYear();
            const month = String(endDate.getMonth() + 1).padStart(2, "0");
            const day = String(endDate.getDate()).padStart(2, "0");
            const hours = String(endDate.getHours()).padStart(2, "0");
            const mins = String(endDate.getMinutes()).padStart(2, "0");

            this.maintenance.dateRange[1] = `${year}-${month}-${day}T${hours}:${mins}`;
        },

        /**
         * Handle form submission - show confirmation if no monitors selected
         * @returns {void}
         */
        submit() {
            if (this.processing) {
                return;
            }
            // While unusual, not requiring monitors can allow showing on status pages if a "currently unmonitored" service goes down
            if (!this.hasMonitors && this.hasStatusPages) {
                this.$refs.confirmNoMonitors.show();
                return;
            }
            this.doSubmit();
        },

        /**
         * Create new maintenance
         * @returns {Promise<void>}
         */
        async doSubmit() {
            this.processing = true;

            if (!this.hasMonitors && !this.hasStatusPages) {
                this.$root.toastError(this.$t("noMonitorsOrStatusPagesSelectedError"));
                this.processing = false;
                return;
            }

            if (this.isAdd || this.isClone) {
                this.$root.addMaintenance(this.maintenance, async (res) => {
                    if (res.ok) {
                        await this.addMonitorMaintenance(res.maintenanceID, async () => {
                            await this.addMaintenanceStatusPage(res.maintenanceID, () => {
                                this.$root.toastRes(res);
                                this.processing = false;
                                this.$root.getMaintenanceList();
                                this.$router.push("/maintenance");
                            });
                        });
                    } else {
                        this.$root.toastRes(res);
                        this.processing = false;
                    }
                });
            } else {
                this.$root.getSocket().emit("editMaintenance", this.maintenance, async (res) => {
                    if (res.ok) {
                        await this.addMonitorMaintenance(res.maintenanceID, async () => {
                            await this.addMaintenanceStatusPage(res.maintenanceID, () => {
                                this.processing = false;
                                this.$root.toastRes(res);
                                this.$router.push("/maintenance");
                            });
                        });
                    } else {
                        this.processing = false;
                        this.$root.toastError(res.msg);
                    }
                });
            }
        },

        /**
         * Add monitor to maintenance
         * @param {number} maintenanceID ID of maintenance to modify
         * @param {socketCB} callback Callback for socket response
         * @returns {Promise<void>}
         */
        async addMonitorMaintenance(maintenanceID, callback) {
            await this.$root.addMonitorMaintenance(maintenanceID, this.affectedMonitors, async (res) => {
                if (!res.ok) {
                    this.$root.toastError(res.msg);
                } else {
                    this.$root.getMonitorList();
                }

                callback();
            });
        },

        /**
         * Add status page to maintenance
         * @param {number} maintenanceID ID of maintenance to modify
         * @param {socketCB} callback Callback for socket response
         * @returns {void}
         */
        async addMaintenanceStatusPage(maintenanceID, callback) {
            await this.$root.addMaintenanceStatusPage(
                maintenanceID,
                this.showOnAllPages ? this.selectedStatusPagesOptions : this.selectedStatusPages,
                async (res) => {
                    if (!res.ok) {
                        this.$root.toastError(res.msg);
                    } else {
                        this.$root.getMaintenanceList();
                    }

                    callback();
                }
            );
        },
    },
};
</script>

<style lang="scss" scoped>
.maintenance-editor {
    max-width: 70rem;
    margin-inline: auto;
    overflow-wrap: anywhere;
}

form {
    --editor-padding: clamp(1rem, 2.1vw, 1.5rem);

    padding: 0;
}

.editor-columns {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr);
}

section {
    min-width: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-content: start;
    gap: 1rem;
    padding: var(--editor-padding);
}

h2 {
    margin: 0 0 0.25rem;
    font-size: 1.125rem;
    font-weight: var(--weight-semibold);
}

.schedule {
    border-inline-start: 1px solid var(--color-border);
}

.scope {
    padding-top: 1rem;
    border-top: 1px solid var(--color-border);
}

.gizmo-field-help {
    margin-block: 0.375rem 0;
}

.scope p {
    margin-bottom: 0.5rem;
}

textarea.gizmo-native-control {
    min-height: 5.5rem;
    resize: vertical;
}

fieldset, .dates > div {
    min-width: 0;
}

fieldset {
    padding: 0;
    margin: 0;
    border: 0;
}

legend {
    float: none;
    padding: 0;
    width: auto;
}

.dates, .days, .durations {
    display: grid;
}

.dates {
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 14.75rem), 1fr));
    gap: 0.875rem;

    input {
        min-width: 0;
        max-width: 100%;
        padding-inline: 0.5rem;
        font-variant-numeric: tabular-nums;
    }
}

.durations {
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.5rem;
}

.days {
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 0.375rem;

    label {
        position: relative;
        display: grid;
        margin: 0;
        cursor: pointer;
    }

    span {
        display: grid;
        place-items: center;
        text-align: center;
    }

    input:focus-visible + span {
        outline: 2px solid var(--color-focus-ring);
        outline-offset: 1px;
    }
}

.days span, .durations button {
    min-height: var(--control-height);
    padding: 0.375rem 0.125rem;
    border-radius: var(--radius-sm);
    border: 1px solid var(--color-border-strong);
    background: var(--color-surface);
    font-size: var(--text-ui);
    font-variant-numeric: tabular-nums;

    &:hover {
        background: var(--color-surface-hover);
    }
}

.days input:checked + span, .durations [aria-pressed="true"] {
    border-color: var(--color-interactive);
    color: var(--color-interactive);
    background: var(--color-interactive-subtle);
    font-weight: var(--weight-semibold);
}

.last-day {
    align-items: center;
    margin-top: 0.375rem;
    min-height: var(--control-height);
}

.editor-actions, .scope-summary {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 1rem;
}

.editor-actions {
    position: sticky;
    z-index: 10;
    bottom: var(--app-bottom-height, 0);
    padding: 0.75rem var(--editor-padding);
    border-top: 1px solid var(--color-border);
    border-radius: 0 0 var(--radius-md) var(--radius-md);
    background: var(--color-surface);

    .gizmo-action-bar {
        margin-inline-start: auto;
    }

    #monitor-submit-btn {
        min-width: 6rem;
    }
}

.scope-summary {
    color: var(--color-text-muted);
    font-size: var(--text-meta);
    line-height: var(--line-meta);

    strong {
        margin-inline-start: 0.25rem;
        color: var(--color-text);
        font-variant-numeric: tabular-nums;
    }
}

:deep(input), :deep(textarea), :deep(select), :deep(button) {
    scroll-margin-block: calc(var(--app-header-height) + 1rem) calc(var(--app-bottom-height, 0px) + 7rem);
}

:deep(.dp__input) {
    min-height: var(--control-height);
    border-color: var(--color-border-strong);
}

@media (max-width: 58rem) {
    .editor-columns {
        grid-template-columns: minmax(0, 1fr);
    }

    .schedule {
        border-inline-start: 0;
        border-top: 1px solid var(--color-border);
    }
}

@media (max-width: 36rem) {
    .editor-actions {
        padding: 0.625rem 0.875rem;

        .gizmo-action-bar {
            flex: 1 1 100%;

            > * {
                flex: 1;
            }
        }
    }

    .scope-summary {
        gap: 0.25rem 0.875rem;
    }

    .durations {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .days {
        grid-template-columns: repeat(auto-fit, minmax(2.5rem, 1fr));
    }

    .weekdays {
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 3.5rem), 1fr));
    }
}

@media (max-height: 30rem) {
    .editor-actions {
        position: static;
    }
}
</style>
