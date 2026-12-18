<template>
    <transition name="slide-fade" appear>
        <div v-if="monitor" class="monitor-detail" :class="{ 'identity-collapsed': !identityExpanded }">
            <header class="detail-header">
                <div class="detail-context">
                    <GizmoStatusBadge
                        class="monitor-status"
                        :tone="monitor.active ? statusTone : 'unknown'"
                        :icon="monitor.active ? '' : 'pause'"
                        :text="monitor.active ? status.text : $t('filterActivePaused')"
                        data-testid="monitor-status"
                    />
                    <span class="monitor-id">#{{ monitor.id }}</span>
                    <router-link
                        v-if="group"
                        v-observe-overflow="value => groupClipped = value"
                        class="detail-parent"
                        :to="monitorURL(monitor.parent)"
                    >
                        {{ group }}
                    </router-link>
                </div>
                <h1 v-observe-overflow="value => nameClipped = value" class="monitor-detail-title detail-name">
                    {{ monitor.name }}
                </h1>

                <div class="monitor-detail-actions" role="group" :aria-label="$t('Actions')">
                    <router-link :to="'/edit/' + monitor.id" class="gizmo-native-button gizmo-native-button--secondary">
                        <font-awesome-icon icon="edit" />
                        {{ $t("Edit") }}
                    </router-link>
                    <GizmoButton v-if="monitor.active" variant="secondary" @click="pauseDialog">
                        <font-awesome-icon icon="pause" />
                        {{ $t("Pause") }}
                    </GizmoButton>
                    <GizmoButton v-else :disabled="monitor.forceInactive" @click="resumeMonitor">
                        <font-awesome-icon icon="play" />
                        {{ $t("Resume") }}
                    </GizmoButton>
                    <GizmoMenu align="end">
                        <template #trigger>
                            <GizmoButton variant="secondary">
                                {{ $t("monitorMoreActions") }}
                                <font-awesome-icon icon="chevron-down" />
                            </GizmoButton>
                        </template>
                        <GizmoMenuItem as-child>
                            <router-link :to="'/clone/' + monitor.id">
                                <font-awesome-icon icon="clone" />
                                {{ $t("Clone") }}
                            </router-link>
                        </GizmoMenuItem>
                        <div class="gizmo-menu__separator" role="separator"></div>
                        <GizmoMenuItem variant="danger" @select="deleteDialog">
                            <font-awesome-icon icon="trash" />
                            {{ $t("Delete") }}
                        </GizmoMenuItem>
                    </GizmoMenu>
                </div>

                <p v-observe-overflow="value => targetClipped = value" class="url">
                    <a
                        v-if="
                            monitor.type === 'http' ||
                            monitor.type === 'keyword' ||
                            monitor.type === 'json-query' ||
                            monitor.type === 'real-browser' ||
                            monitor.type === 'websocket-upgrade'
                        "
                        :href="monitor.url"
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        {{ filterPassword(monitor.url) }}
                    </a>
                    <span v-if="monitor.type === 'llm'" data-testid="llm-target">
                        <span class="keyword">{{ llmModelName }}</span>
                        {{ llmTargetName }}
                    </span>
                    <span v-if="isWeb3Monitor" data-testid="web3-target">
                        {{ web3TargetLabel }}
                    </span>
                    <span v-if="monitor.type === 'port'">TCP Port {{ monitor.hostname }}:{{ monitor.port }}</span>
                    <span v-if="monitor.type === 'ping'">Ping: {{ monitor.hostname }}</span>
                    <span v-if="monitor.type === 'globalping'">
                        <a v-if="monitor.subtype === 'http'" :href="monitor.url" target="_blank" rel="noopener noreferrer">
                            {{ filterPassword(monitor.url) }}
                        </a>
                        <span v-if="monitor.hostname">{{ monitor.hostname }}</span>
                        <br />
                        <span>{{ $t("Location") }}:</span>
                        <span class="keyword">{{ monitor.location }}</span>
                        <br />
                        <span v-if="monitor.subtype === 'dns'">
                            [{{ monitor.dns_resolve_type }}]
                            <br />
                            <span>{{ $t("Last Result") }}:</span>
                            <span class="keyword">{{ monitor.dns_last_result }}</span>
                        </span>
                    </span>
                    <span v-if="monitor.type === 'keyword'">
                        <br />
                        <span>{{ $t("Keyword") }}:</span>
                        <span class="keyword">{{ monitor.keyword }}</span>
                        <span v-if="monitor.invertKeyword" alt="Inverted keyword" class="keyword-inverted">↧</span>
                    </span>
                    <span v-if="monitor.type === 'json-query'">
                        <br />
                        <span>{{ $t("Json Query") }}:</span>
                        <span class="keyword">{{ monitor.jsonPath }}</span>
                        <br />
                        <span>{{ $t("Expected Value") }}:</span>
                        <span class="keyword">{{ monitor.expectedValue }}</span>
                    </span>
                    <span v-if="monitor.type === 'dns'">
                        [{{ monitor.dns_resolve_type }}] {{ monitor.hostname }}
                        <br />
                        <span>{{ $t("Last Result") }}:</span>
                        <span class="keyword">{{ monitor.dns_last_result }}</span>
                    </span>
                    <span v-if="monitor.type === 'docker'">Docker container: {{ monitor.docker_container }}</span>
                    <span v-if="monitor.type === 'gamedig'">
                        Gamedig - {{ monitor.game }}: {{ monitor.hostname }}:{{ monitor.port }}
                    </span>
                    <span v-if="monitor.type === 'grpc-keyword'">
                        gRPC - {{ filterPassword(monitor.grpcUrl) }}
                        <br />
                        <span>{{ $t("Keyword") }}:</span>
                        <span class="keyword">{{ monitor.keyword }}</span>
                    </span>
                    <span v-if="monitor.type === 'mongodb'">{{ filterPassword(monitor.databaseConnectionString) }}</span>
                    <span v-if="monitor.type === 'mqtt'">
                        MQTT: {{ monitor.hostname }}:{{ monitor.port }}/{{ monitor.mqttTopic }}
                    </span>
                    <span v-if="monitor.type === 'mysql'">{{ filterPassword(monitor.databaseConnectionString) }}</span>
                    <span v-if="monitor.type === 'oracledb'">
                        {{
                            $t("oracledbConnectionString", {
                                connectionString: filterPassword(monitor.databaseConnectionString),
                            })
                        }}
                    </span>
                    <span v-if="monitor.type === 'postgres'">{{ filterPassword(monitor.databaseConnectionString) }}</span>
                    <span v-if="monitor.type === 'push'">
                        Push:
                        <a :href="pushURL" target="_blank" rel="noopener noreferrer">{{ pushURL }}</a>
                    </span>
                    <span v-if="monitor.type === 'radius'">Radius: {{ filterPassword(monitor.hostname) }}</span>
                    <span v-if="monitor.type === 'redis'">{{ filterPassword(monitor.databaseConnectionString) }}</span>
                    <span v-if="monitor.type === 'sqlserver'">
                        SQL Server: {{ filterPassword(monitor.databaseConnectionString) }}
                    </span>
                    <span v-if="monitor.type === 'steam'">
                        Steam Game Server: {{ monitor.hostname }}:{{ monitor.port }}
                    </span>
                </p>
                <div v-if="monitor.tags?.length" class="tags">
                    <Tag
                        v-for="tag in identityExpanded ? monitor.tags : monitor.tags?.slice(0, 4)"
                        :key="tag.id"
                        :item="tag"
                        :size="'sm'"
                        :scrollable="true"
                        :constrained="true"
                    />
                    <span v-if="!identityExpanded && monitor.tags?.length > 4">+{{ monitor.tags.length - 4 }}</span>
                </div>
                <!-- eslint-disable-next-line vue/no-v-html -->
                <div v-if="monitor.description" v-observe-overflow="value => descriptionClipped = value" class="detail-description" v-html="descriptionHTML"></div>
                <button
                    v-if="hasLongIdentity"
                    type="button"
                    class="identity-toggle"
                    :aria-expanded="identityExpanded"
                    @click="identityExpanded = !identityExpanded"
                >
                    {{ $t(identityExpanded ? "collapseMonitorDetails" : "expandMonitorDetails") }}
                    <font-awesome-icon icon="chevron-down" />
                </button>
            </header>

            <section class="gizmo-workspace-panel detail-health" :aria-label="$t('monitorInventoryHeartbeat')">
                <div class="health-summary">
                    <div class="health-meta">
                        <span>{{ $t("checkEverySecond", [monitor.interval]) }} ({{ secondsToHumanReadableFormat(monitor.interval) }})</span>
                        <span v-if="lastHeartBeat.time">
                            {{ $t("monitorInventoryLastCheck") }}
                            <Datetime :value="lastHeartBeat.time" />
                        </span>
                    </div>
                    <HeartbeatBar v-if="$root.userHeartbeatBar !== 'none'" :monitor-id="monitor.id" />
                    <HeartbeatMessage
                        v-if="monitor.active && lastHeartBeat.msg && (statusTone === 'down' || statusTone === 'degraded')"
                        class="health-message"
                        :class="'health-message--' + statusTone"
                        :message="lastHeartBeat.msg"
                    />
                </div>

                <dl class="monitor-stat-grid">
                    <template v-if="monitor.type !== 'group'">
                        <div class="monitor-stat response-stat">
                            <dt id="current-response">{{ pingTitle() }} <span>{{ $t("Current") }}</span></dt>
                            <dd>
                                <button
                                    id="response-toggle"
                                    type="button"
                                    aria-labelledby="current-response response-toggle"
                                    :aria-expanded="showPingChartBox"
                                    @click="showPingChartBox = !showPingChartBox"
                                >
                                    <CountUp :value="ping" />
                                    <font-awesome-icon icon="chevron-down" />
                                </button>
                            </dd>
                        </div>
                        <div class="monitor-stat response-stat">
                            <dt>{{ pingTitle(true) }} <span>{{ $t("hours", 24) }}</span></dt>
                            <dd><CountUp :value="avgPing" /></dd>
                        </div>
                    </template>
                    <div v-for="period in uptimePeriods" :key="period.type" class="monitor-stat">
                        <dt>{{ $t("Uptime") }} <span>{{ period.label }}</span></dt>
                        <dd><Uptime :monitor="monitor" :type="period.type" /></dd>
                    </div>
                    <div v-if="tlsInfo" class="monitor-stat expiry-stat">
                        <dt id="cert-expiry">{{ $t("Cert Exp.") }} <Datetime :value="tlsInfo.certInfo.validTo" date-only /></dt>
                        <dd>
                            <button
                                id="cert-toggle"
                                type="button"
                                aria-labelledby="cert-expiry cert-toggle"
                                :aria-expanded="showCertInfoBox"
                                @click="toggleCertInfoBox = !toggleCertInfoBox"
                            >
                                {{ $t("days", tlsInfo.certInfo.daysRemaining) }}
                                <font-awesome-icon icon="chevron-down" />
                            </button>
                            <font-awesome-icon
                                v-if="tlsInfo.hostnameMatchMonitorUrl === false"
                                class="cert-info-warn"
                                icon="exclamation-triangle"
                                :title="$t('certHostnameMismatch')"
                            />
                        </dd>
                    </div>
                    <div v-if="domainInfo" class="monitor-stat expiry-stat">
                        <dt>{{ $t("labelDomainExpiry") }} <Datetime :value="domainInfo.expiresOn" date-only /></dt>
                        <dd>{{ $t("days", domainInfo.daysRemaining) }}</dd>
                    </div>
                </dl>
            </section>

            <!-- Push Examples -->
            <div v-if="monitor.type === 'push'" class="gizmo-workspace-panel">
                <button
                    type="button"
                    class="identity-toggle"
                    :aria-expanded="pushMonitor.showPushExamples"
                    @click="pushMonitor.showPushExamples = !pushMonitor.showPushExamples"
                >
                    {{ $t("pushViewCode") }}
                    <font-awesome-icon icon="chevron-down" />
                </button>

                <transition name="slide-fade" appear>
                    <div v-if="pushMonitor.showPushExamples" class="tw-mt-3">
                        <select id="push-current-example" v-model="pushMonitor.currentExample" class="gizmo-native-control gizmo-native-select">
                            <optgroup :label="$t('programmingLanguages')">
                                <option value="csharp">C#</option>
                                <option value="go">Go</option>
                                <option value="java">Java</option>
                                <option value="javascript-fetch">JavaScript (fetch)</option>
                                <option value="php">PHP</option>
                                <option value="python">Python</option>
                                <option value="typescript-fetch">TypeScript (fetch)</option>
                            </optgroup>
                            <optgroup :label="$t('pushOthers')">
                                <option value="bash-curl">Bash (curl)</option>
                                <option value="powershell">PowerShell</option>
                                <option value="docker">Docker</option>
                            </optgroup>
                        </select>

                        <prism-editor
                            v-model="pushMonitor.code"
                            class="css-editor tw-mt-3"
                            :highlight="pushExampleHighlighter"
                            line-numbers
                            readonly
                        ></prism-editor>
                    </div>
                </transition>
            </div>

            <!-- Cert Info Box -->
            <transition name="slide-fade" appear>
                <div v-if="showCertInfoBox" class="gizmo-workspace-panel tw-text-center">
                    <certificate-info :certInfo="tlsInfo.certInfo" :valid="tlsInfo.valid" />
                </div>
            </transition>

            <!-- Ping Chart -->
            <PingChart v-if="showPingChartBox" :monitor-id="monitor.id" :title="pingTitle()" />

            <!-- Screenshot -->
            <div v-if="monitor.type === 'real-browser'" class="gizmo-workspace-panel">
                <div class="monitor-screenshot-grid">
                    <div class="zoom-cursor">
                        <img
                            :src="screenshotURL"
                            style="width: 100%"
                            alt="screenshot of the website"
                            @click="showScreenshotDialog"
                        />
                    </div>
                    <ScreenshotDialog ref="screenshotDialog" :imageURL="screenshotURL" />
                </div>
            </div>

            <MonitorEvents ref="events" :monitor-id="monitor.id">
                <template #actions>
                    <GizmoMenu align="end">
                        <template #trigger>
                            <GizmoButton variant="secondary" size="sm">
                                {{ $t("Clear Data") }}
                                <font-awesome-icon icon="chevron-down" />
                            </GizmoButton>
                        </template>
                        <GizmoMenuItem variant="danger" @select="clearEventsDialog">
                            {{ $t("Events") }}
                        </GizmoMenuItem>
                        <GizmoMenuItem variant="danger" @select="clearHeartbeatsDialog">
                            {{ $t("Heartbeats") }}
                        </GizmoMenuItem>
                    </GizmoMenu>
                </template>
            </MonitorEvents>

            <Confirm
                ref="confirmPause"
                :title="$t('confirmPauseMonitor')"
                :subject="monitor.name"
                :yes-text="$t('Pause')"
                :no-text="$t('Cancel')"
                @yes="pauseMonitor"
            >
                {{ $t("pauseMonitorMsg") }}
            </Confirm>

            <Confirm
                ref="confirmDelete"
                btn-style="btn-danger"
                :title="$t('confirmDeleteMonitor')"
                :subject="monitor.name"
                :yes-text="$t('Delete')"
                :no-text="$t('Cancel')"
                @yes="deleteMonitor"
            >
                <div v-if="monitor && monitor.type === 'group'">
                    <div>{{ $t("deleteGroupMsg") }}</div>
                    <div v-if="hasChildren" class="gizmo-native-check">
                        <input
                            id="delete-children-checkbox"
                            v-model="deleteChildrenMonitors"
                            class="gizmo-native-check__input"
                            type="checkbox"
                        />
                        <label class="gizmo-native-check__label" for="delete-children-checkbox">
                            {{ $t("deleteChildrenMonitors", childrenCount) }}
                        </label>
                    </div>
                </div>
                <div v-else>
                    {{ $t("deleteMonitorMsg") }}
                </div>
            </Confirm>

            <Confirm
                ref="confirmClearEvents"
                btn-style="btn-danger"
                :title="$t('confirmClearEvents')"
                :subject="monitor.name"
                :yes-text="$t('Clear')"
                :no-text="$t('Cancel')"
                @yes="clearEvents"
            >
                {{ $t("clearEventsMsg") }}
            </Confirm>

            <Confirm
                ref="confirmClearHeartbeats"
                btn-style="btn-danger"
                :title="$t('confirmClearHeartbeats')"
                :subject="monitor.name"
                :yes-text="$t('Clear')"
                :no-text="$t('Cancel')"
                @yes="clearHeartbeats"
            >
                {{ $t("clearHeartbeatsMsg") }}
            </Confirm>
        </div>
    </transition>
</template>

<script>
import { defineAsyncComponent } from "vue";
import { useToast } from "vue-toastification";
const toast = useToast();
import Confirm from "../components/Confirm.vue";
import HeartbeatBar from "../components/HeartbeatBar.vue";
import GizmoButton from "../components/gizmo/GizmoButton.vue";
import MonitorEvents from "../components/MonitorEvents.vue";
import GizmoStatusBadge from "../components/gizmo/GizmoStatusBadge.vue";
import HeartbeatMessage from "../components/HeartbeatMessage.vue";
import Datetime from "../components/Datetime.vue";
import CountUp from "../components/CountUp.vue";
import Uptime from "../components/Uptime.vue";
const PingChart = defineAsyncComponent(() => import("../components/PingChart.vue"));
import Tag from "../components/Tag.vue";
import CertificateInfo from "../components/CertificateInfo.vue";
import { getMonitorRelativeURL } from "../util.ts";
import { redactSecret } from "../monitor-identity.ts";
import DOMPurify from "dompurify";
import { marked } from "marked";
import { getResBaseURL, timeDurationFormatter } from "../util-frontend";
import { highlight, languages } from "prismjs/components/prism-core";
import "prismjs/components/prism-clike";
import "prismjs/components/prism-javascript";
import "prismjs/components/prism-css";
import { PrismEditor } from "vue-prism-editor";
import "vue-prism-editor/dist/prismeditor.min.css";
import ScreenshotDialog from "../components/ScreenshotDialog.vue";
import GizmoMenu from "../components/gizmo/GizmoMenu.vue";
import GizmoMenuItem from "../components/gizmo/GizmoMenuItem.vue";
import observeOverflow from "../components/gizmo/observeOverflow.js";

export default {
    directives: { observeOverflow },
    components: {
        GizmoMenu,
        GizmoMenuItem,
        Uptime,
        CountUp,
        Datetime,
        HeartbeatBar,
        Confirm,
        GizmoButton,
        GizmoStatusBadge,
        HeartbeatMessage,
        MonitorEvents,
        PingChart,
        Tag,
        CertificateInfo,
        PrismEditor,
        ScreenshotDialog,
    },
    data() {
        return {
            toggleCertInfoBox: false,
            identityExpanded: false,
            nameClipped: false,
            groupClipped: false,
            targetClipped: false,
            descriptionClipped: false,
            showPingChartBox: true,
            cacheTime: Date.now(),
            pushMonitor: {
                showPushExamples: false,
                currentExample: "javascript-fetch",
                code: "",
            },
            deleteChildrenMonitors: false,
        };
    },
    computed: {
        monitor() {
            let id = this.$route.params.id;
            return this.$root.monitorList[id];
        },
        hasLongIdentity() {
            return this.identityExpanded || this.nameClipped || this.targetClipped || (this.group && this.groupClipped) ||
                this.monitor.tags?.length > 4 || (this.monitor.description && this.descriptionClipped);
        },
        uptimePeriods() {
            return [
                { type: "24", label: this.$t("hours", 24) },
                { type: "720", label: this.$t("days", 30) },
                { type: "1y", label: this.$t("years", 1) },
            ];
        },

        /*
         * An llm monitor may take its endpoint, key and model from a saved AI
         * credential, in which case it has no url of its own to show and its
         * model field may be empty. What it is checking is then the credential:
         * naming it is how this line stays about the target rather than going
         * blank.
         */
        llmCredential() {
            if (!this.monitor?.llmCredentialId) {
                return null;
            }
            return (this.$root.info?.aiCredentials ?? []).find((item) => item.id === this.monitor.llmCredentialId) ?? null;
        },

        llmModelName() {
            return this.monitor?.llmModel || this.llmCredential?.model || "";
        },

        llmTargetName() {
            if (!this.monitor?.llmCredentialId) {
                return this.filterPassword(this.monitor?.url);
            }
            return this.llmCredential?.name ?? this.$t("llmCredentialMissing");
        },

        isWeb3Monitor() {
            return [ "web3-balance", "web3-rpc", "web3-contract" ].includes(this.monitor?.type);
        },

        web3Network() {
            if (!this.monitor?.web3NetworkId) {
                return null;
            }
            return (this.$root.web3NetworkList || []).find((network) => network.id === this.monitor.web3NetworkId) ?? null;
        },

        web3FallbackNetworks() {
            const ids = this.monitor?.web3FallbackNetworkIds ?? (this.monitor?.web3FallbackNetworkId ? [this.monitor.web3FallbackNetworkId] : []);
            return ids.map((id) => (this.$root.web3NetworkList || []).find(
                (network) => Number(network.id) === Number(id)
            )).filter(Boolean);
        },

        /**
         * What this Web3 monitor is actually pointed at.
         *
         * The details header used to name HTTP and LLM targets and leave Web3
         * blank, which made a down RPC check look like it had no destination.
         * @returns {string} network, host, chain, and the address or contract
         */
        web3TargetLabel() {
            const parts = [];
            if (this.web3Network) {
                parts.push(this.web3Network.name);
                if (this.web3Network.rpcHost) {
                    parts.push(this.web3Network.rpcHost);
                }
                if (this.web3Network.chainId) {
                    parts.push(`${this.$t("Chain ID")} ${this.web3Network.chainId}`);
                }
                if (!this.web3Network.active) {
                    parts.push(this.$t("Disabled"));
                }
            } else if (this.monitor?.web3NetworkId) {
                parts.push(this.$t("web3NetworkMissing"));
            }

            if (this.monitor?.type === "web3-balance" && this.monitor.web3Address) {
                parts.push(this.monitor.web3Address);
            }
            if (this.monitor?.type === "web3-contract" && (this.monitor.web3CallTo || this.monitor.web3Address)) {
                parts.push(this.monitor.web3CallTo || this.monitor.web3Address);
            }
            for (const network of this.web3FallbackNetworks) {
                const fallback = [ network.name ];
                if (network.rpcHost) {
                    fallback.push(network.rpcHost);
                }
                parts.push(this.$t("web3FallbackTarget", [ fallback.join(" · ") ]));
            }

            return parts.join(" · ");
        },

        /**
         * Get the count of children monitors for this group
         * @returns {number} Number of children monitors
         */
        childrenCount() {
            if (!this.monitor || this.monitor.type !== "group") {
                return 0;
            }
            const children = Object.values(this.$root.monitorList).filter((m) => m.parent === this.monitor.id);
            return children.length;
        },

        /**
         * Check if the monitor is a group and has children
         * @returns {boolean} True if monitor is a group with children
         */
        hasChildren() {
            return this.childrenCount > 0;
        },

        lastHeartBeat() {
            // Also trigger screenshot refresh here
            // eslint-disable-next-line vue/no-side-effects-in-computed-properties
            this.cacheTime = Date.now();

            if (this.monitor.id in this.$root.lastHeartbeatList && this.$root.lastHeartbeatList[this.monitor.id]) {
                return this.$root.lastHeartbeatList[this.monitor.id];
            }

            return {
                status: -1,
            };
        },

        ping() {
            if (this.lastHeartBeat.ping || this.lastHeartBeat.ping === 0) {
                return this.lastHeartBeat.ping;
            }

            return this.$t("notAvailableShort");
        },

        avgPing() {
            if (this.$root.avgPingList[this.monitor.id] || this.$root.avgPingList[this.monitor.id] === 0) {
                return this.$root.avgPingList[this.monitor.id];
            }

            return this.$t("notAvailableShort");
        },

        status() {
            if (this.$root.statusList[this.monitor.id]) {
                return this.$root.statusList[this.monitor.id];
            }

            return { color: "secondary", text: this.$t("Unknown") };
        },

        statusTone() {
            return {
                primary: "up",
                danger: "down",
                warning: "degraded",
                maintenance: "maintenance",
                secondary: "unknown",
            }[this.status.color] || "unknown";
        },

        tlsInfo() {
            // Add: this.$root.tlsInfoList[this.monitor.id].certInfo
            // Fix: TypeError: Cannot read properties of undefined (reading 'validTo')
            // Reason: TLS Info object format is changed in 1.8.0, if for some reason, it cannot connect to the site after update to 1.8.0, the object is still in the old format.
            if (this.$root.tlsInfoList[this.monitor.id] && this.$root.tlsInfoList[this.monitor.id].certInfo) {
                return this.$root.tlsInfoList[this.monitor.id];
            }

            return null;
        },

        domainInfo() {
            return this.$root.domainInfoList[this.monitor.id] || null;
        },

        showCertInfoBox() {
            return this.tlsInfo != null && this.toggleCertInfoBox;
        },

        group() {
            return this.monitor.path.slice(0, -1).join(" / ");
        },

        pushURL() {
            return this.$root.baseURL + "/api/push/" + this.monitor.pushToken + "?status=up&msg=OK&ping=";
        },

        screenshotURL() {
            return getResBaseURL() + this.monitor.screenshot + "?time=" + this.cacheTime;
        },

        descriptionHTML() {
            if (this.monitor.description != null) {
                return DOMPurify.sanitize(marked(this.monitor.description));
            } else {
                return "";
            }
        },
    },

    watch: {
        "monitor.type"() {
            if (this.monitor && this.monitor.type === "push") {
                this.loadPushExample();
            }
        },
        "pushMonitor.currentExample"() {
            this.loadPushExample();
        },
    },

    mounted() {
        if (this.monitor && this.monitor.type === "push") {
            if (this.lastHeartBeat.status === -1) {
                this.pushMonitor.showPushExamples = true;
            }
            this.loadPushExample();
        }
    },

    methods: {
        getResBaseURL,
        /**
         * Request a test notification be sent for this monitor
         * @returns {void}
         */
        testNotification() {
            this.$root.getSocket().emit("testNotification", this.monitor.id);
            this.$root.toastSuccess("Test notification is requested.");
        },

        /**
         * Show dialog to confirm pause
         * @returns {void}
         */
        pauseDialog() {
            this.$refs.confirmPause.show();
        },

        /**
         * Resume this monitor
         * @returns {void}
         */
        resumeMonitor() {
            this.$root.getSocket().emit("resumeMonitor", this.monitor.id, (res) => {
                this.$root.toastRes(res);
            });
        },

        /**
         * Request that this monitor is paused
         * @returns {void}
         */
        pauseMonitor() {
            this.$root.getSocket().emit("pauseMonitor", this.monitor.id, (res) => {
                this.$root.toastRes(res);
            });
        },

        /**
         * Show dialog to confirm deletion
         * @returns {void}
         */
        deleteDialog() {
            this.$refs.confirmDelete.show();
        },

        /**
         * Show Screenshot Dialog
         * @returns {void}
         */
        showScreenshotDialog() {
            this.$refs.screenshotDialog.show();
        },

        /**
         * Show dialog to confirm clearing events
         * @returns {void}
         */
        clearEventsDialog() {
            this.$refs.confirmClearEvents.show();
        },

        /**
         * Show dialog to confirm clearing heartbeats
         * @returns {void}
         */
        clearHeartbeatsDialog() {
            this.$refs.confirmClearHeartbeats.show();
        },

        /**
         * Request that this monitor is deleted
         * @returns {void}
         */
        deleteMonitor() {
            this.$root.deleteMonitor(this.monitor.id, this.deleteChildrenMonitors, (res) => {
                this.$root.toastRes(res);
                if (res.ok) {
                    this.$router.push("/dashboard");
                }
            });
        },

        /**
         * Request that this monitors events are cleared
         * @returns {void}
         */
        clearEvents() {
            this.$root.clearEvents(this.monitor.id, (res) => {
                if (res.ok) {
                    this.$refs.events?.reload();
                } else {
                    toast.error(res.msg);
                }
            });
        },

        /**
         * Request that this monitors heartbeats are cleared
         * @returns {void}
         */
        clearHeartbeats() {
            this.$root.clearHeartbeats(this.monitor.id, (res) => {
                if (!res.ok) {
                    toast.error(res.msg);
                }
            });
        },

        /**
         * Return the correct title for the ping stat
         * @param {boolean} average Is the statistic an average?
         * @returns {string} Title formatted dependent on monitor type
         */
        pingTitle(average = false) {
            let translationPrefix = "";
            if (average) {
                translationPrefix = "Avg. ";
            }

            if (
                this.monitor.type === "http" ||
                this.monitor.type === "keyword" ||
                this.monitor.type === "json-query" ||
                this.monitor.type === "llm"
            ) {
                return this.$t(translationPrefix + "Response");
            }

            return this.$t(translationPrefix + "Ping");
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
         * Filter and hide password in URL for display
         * @param {string} urlString URL to censor
         * @returns {string} Censored URL
         */
        filterPassword(urlString) {
            return redactSecret(urlString);
        },

        /**
         * Highlight the example code
         * @param {string} code Code
         * @returns {string} Highlighted code
         */
        pushExampleHighlighter(code) {
            return highlight(code, languages.js);
        },

        loadPushExample() {
            this.pushMonitor.code = "";
            this.$root.getSocket().emit("getPushExample", this.pushMonitor.currentExample, (res) => {
                let code = res.code
                    .replace("60", this.monitor.interval)
                    .replace("https://example.com/api/push/key?status=up&msg=OK&ping=", this.pushURL);
                this.pushMonitor.code = code;
            });
        },

        secondsToHumanReadableFormat(seconds) {
            return timeDurationFormatter.secondsToHumanReadableFormat(seconds);
        },
    },
};
</script>

<style lang="scss" scoped>
.monitor-detail {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 1rem;
    container-type: inline-size;
    overflow-wrap: anywhere;
    padding-bottom: 2rem;
}

.detail-header {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 0.375rem 1rem;
}

.detail-context {
    display: flex;
    align-items: center;
    gap: 0.625rem;
    min-width: 0;
    font-size: 0.875rem;
}

.monitor-id {
    flex: none;
    color: var(--color-text-muted);
    font-variant-numeric: tabular-nums;
}

.detail-parent {
    min-width: 0;
    padding-inline-start: 0.625rem;
    border-inline-start: 1px solid var(--color-border-strong);
}

.monitor-status {
    flex: none;
    max-width: 50%;
    font-size: 0.875rem;
    padding: 0.25rem 0.5rem;
}

.monitor-detail-actions {
    grid-column: 2;
    grid-row: 1;
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    max-width: 55cqi;
}

.monitor-detail-title,
.url,
.tags,
.detail-description,
.identity-toggle {
    grid-column: 1 / -1;
}

.monitor-detail-title {
    margin: 0;
    font-size: clamp(1.25rem, 3cqi, 1.5rem);
}

.url {
    margin: 0;
    color: var(--color-text-muted);
    font-size: 0.875rem;

    &:empty { display: none; }
}

.keyword { color: var(--color-text); }

.tags {
    display: flex;
    flex-wrap: wrap;
    gap: 0.375rem;
    align-items: center;
    color: var(--color-text-muted);
    font-size: 0.8125rem;
}

.detail-description {
    min-width: 0;
    overflow-x: auto;
    color: var(--color-text-muted);
    font-size: 0.875rem;
}

.identity-collapsed {
    .detail-parent,
    .detail-name,
    .url {
        /* stylelint-disable-next-line value-no-vendor-prefix */
        display: -webkit-box;
        /* stylelint-disable-next-line value-no-vendor-prefix */
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 4;
        overflow: hidden;
    }

    .detail-description {
        max-height: 6em;
        overflow-y: hidden;
    }
}

.identity-toggle {
    display: inline-flex;
    justify-self: start;
    align-items: center;
    gap: 0.375rem;
    min-height: var(--control-height);
    font-size: 0.875rem;
    color: var(--color-interactive);
}

.detail-health {
    padding: 0;
    font-variant-numeric: tabular-nums;
}

.health-summary {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 0.5rem;
    padding: 0.875rem 1rem;
}

.health-meta {
    display: flex;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.25rem 1rem;
    color: var(--color-text-muted);
    font-size: 0.8125rem;
}

.health-message {
    --message-lines: 6;

    padding: 0.5rem 0.75rem;
    border-radius: var(--radius-sm);
    border-inline-start: 3px solid;
    font-size: 0.875rem;
}

.health-message--down {
    background: var(--status-down-bg);
    color: var(--status-down-fg);
    border-color: var(--status-down);
}

.health-message--degraded {
    background: var(--status-degraded-bg);
    color: var(--status-degraded-fg);
    border-color: var(--status-degraded);
}

.monitor-stat-grid {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: minmax(0, 1fr);
    gap: 1px;
    border-top: 1px solid var(--color-border);
    border-radius: 0 0 var(--radius-md) var(--radius-md);
    background: var(--color-border);
    overflow: hidden;
}

.monitor-stat {
    display: grid;
    grid-template-rows: 1fr auto;
    padding: 0.75rem 0.5rem 0.5rem;
    text-align: center;
    background: var(--color-surface);

    dt {
        align-content: center;
        font-weight: var(--weight-medium);
        font-size: 0.875rem;
        color: var(--color-text-muted);

        :deep(span) {
            display: block;
            font-weight: var(--weight-normal);
            font-size: 0.75rem;
        }
    }

    dd {
        font-variant-numeric: tabular-nums;
        min-height: var(--control-height);
        align-content: center;
        font-size: clamp(1.0625rem, 2.5cqi, 1.375rem);
        font-weight: var(--weight-semibold);
        line-height: 1.25;
    }

    button {
        max-width: 100%;
        min-height: var(--control-height);

        :deep(svg) {
            margin-inline-start: 0.25rem;
            font-size: 0.6875rem;
            color: var(--color-interactive);
        }

        &:hover { color: var(--color-interactive-hover); }
    }
}

.identity-toggle,
.monitor-stat button {
    &[aria-expanded="true"] :deep(svg) { transform: rotate(180deg); }
}

.cert-info-warn {
    margin-inline-start: 0.25rem;
    color: var(--status-degraded-fg);
}

.monitor-screenshot-grid {
    display: grid;
    grid-template-columns: minmax(0, 36rem);
    justify-content: center;
}

@container (max-width: 46rem) {
    .detail-header { grid-template-columns: minmax(0, 1fr); }

    .monitor-detail-actions {
        grid-column: 1;
        grid-row: auto;
        order: 1;
        max-width: none;
        margin-top: 0.25rem;
    }

    .monitor-stat-grid {
        grid-auto-flow: row;
        grid-template-columns: repeat(6, minmax(0, 1fr));
    }

    .monitor-stat { grid-column: span 2; }

    .response-stat,
    .expiry-stat { grid-column: span 3; }
    .expiry-stat:last-child:not(.expiry-stat + .expiry-stat) { grid-column: 1 / -1; }
}

@container (max-width: 30rem) {
    .monitor-detail-actions {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));

        :deep(.gizmo-button),
        .gizmo-native-button {
            width: 100%;
            padding-inline: 0.375rem;
        }
    }

    .health-summary { padding: 0.75rem; }

    .monitor-stat {
        padding: 0.625rem 0.25rem 0.25rem;

        dt { font-size: var(--text-meta); }
    }
}
</style>
