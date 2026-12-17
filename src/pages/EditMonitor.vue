<template>
    <transition name="slide-fade" appear>
        <div class="monitor-editor">
            <h1 class="monitor-editor-title">
                {{ pageName }}
                <span v-if="isEdit || isClone" :title="monitor.name">{{ monitor.name }}</span>
            </h1>
            <form @submit.prevent="submit">
                <div class="monitor-editor-panel">
                    <div ref="fields" class="monitor-editor-grid">
                        <div class="gizmo-workspace-panel monitor-editor-column">
                            <h2 class="editor-section-title" tabindex="-1">{{ $t("General") }}</h2>

                            <i18n-t
                                v-if="monitor.type === 'globalping'"
                                keypath="GlobalpingMonitorDescription"
                                tag="p"
                                class="gizmo-field-help"
                            >
                                <template #accountSettings>
                                    <router-link to="/settings/general">{{ $t("account settings") }}</router-link>
                                </template>
                                <template #docs>
                                    <a
                                        href="https://github.com/jsdelivr/globalping?tab=readme-ov-file#uptime-monitoring-use-cases"
                                        target="_blank"
                                    >
                                        {{ $t("documentation") }}
                                    </a>
                                </template>
                            </i18n-t>

                            <div class="tw-my-3">
                                <label for="type" class="gizmo-field-label">{{ $t("Monitor Type") }}</label>
                                <select
                                    id="type"
                                    v-model="monitor.type"
                                    class="gizmo-native-control gizmo-native-select"
                                    data-testid="monitor-type-select"
                                >
                                    <!-- Unsorted, since HTTP is commonly used -->
                                    <optgroup :label="$t('General Monitor Type')">
                                        <option value="http">HTTP(s)</option>
                                        <option value="keyword">HTTP(s) - {{ $t("Keyword") }}</option>
                                        <option value="port">TCP Port</option>
                                        <option value="ping">Ping</option>
                                        <option value="dns">DNS</option>
                                        <option value="docker">
                                            {{ $t("Docker Container") }}
                                        </option>
                                        <option
                                            v-if="
                                                ['linux', 'win32'].includes($root.info.runtime.platform) &&
                                                !$root.info.isContainer
                                            "
                                            value="system-service"
                                        >
                                            {{ $t("systemService") }}
                                        </option>
                                        <option value="pm2">
                                            {{ $t("PM2 Process") }}
                                        </option>
                                        <option value="real-browser">
                                            HTTP(s) - Browser Engine (Chrome/Chromium) (Beta)
                                        </option>
                                    </optgroup>

                                    <optgroup :label="$t('monitorTypeSpecial')">
                                        <option value="group">
                                            {{ $t("Group") }}
                                        </option>
                                    </optgroup>

                                    <optgroup :label="$t('Passive Monitor Type')">
                                        <option value="push">Push</option>
                                        <option value="manual">
                                            {{ $t("Manual") }}
                                        </option>
                                    </optgroup>

                                    <!-- Should sort from A to Z in this category -->
                                    <optgroup :label="$t('Specific Monitor Type')">
                                        <option value="globalping">
                                            {{ $t("Globalping - Access global monitoring probes") }}
                                        </option>
                                        <option value="grpc-keyword">gRPC(s) - {{ $t("Keyword") }}</option>
                                        <option value="json-query">HTTP(s) - {{ $t("Json Query") }}</option>
                                        <option value="kafka-producer">Kafka Producer</option>
                                        <option value="mqtt">MQTT</option>
                                        <option value="ntp">NTP</option>
                                        <option value="rabbitmq">RabbitMQ</option>
                                        <option v-if="!$root.info.isContainer" value="sip-options">
                                            SIP Options Ping
                                        </option>
                                        <option value="smtp">SMTP</option>
                                        <option value="snmp">SNMP</option>
                                        <option v-if="!$root.info.isContainer" value="tailscale-ping">
                                            Tailscale Ping
                                        </option>
                                        <option value="websocket-upgrade">Websocket Upgrade</option>
                                    </optgroup>

                                    <optgroup :label="$t('monitorTypeAi')">
                                        <option value="llm">{{ $t("LLM Endpoint") }}</option>
                                    </optgroup>

                                    <optgroup :label="$t('monitorTypeWeb3')">
                                        <option value="web3-balance">{{ $t("Web3 Balance") }}</option>
                                        <option value="web3-rpc">{{ $t("Web3 RPC Health") }}</option>
                                        <option value="web3-contract">{{ $t("Web3 Contract Value") }}</option>
                                    </optgroup>

                                    <!-- Should sort from A to Z in this category -->
                                    <optgroup :label="$t('monitorTypeDatabase')">
                                        <option value="sqlserver">Microsoft SQL Server</option>
                                        <option value="mongodb">MongoDB</option>
                                        <option value="mysql">MySQL/MariaDB</option>
                                        <option value="oracledb">Oracle Database</option>
                                        <option value="postgres">PostgreSQL</option>
                                        <option value="radius">Radius</option>
                                        <option value="redis">Redis</option>
                                    </optgroup>

                                    <!-- Should sort from A to Z in this category -->
                                    <optgroup :label="$t('monitorTypeGameServer')">
                                        <option value="gamedig">GameDig</option>
                                        <option value="steam">
                                            {{ $t("Steam Game Server") }}
                                        </option>
                                    </optgroup>
                                </select>
                                <i18n-t
                                    v-if="monitor.type === 'rabbitmq'"
                                    keypath="rabbitmqHelpText"
                                    tag="div"
                                    class="gizmo-field-help"
                                >
                                    <template #rabitmq_documentation>
                                        <a
                                            href="https://www.rabbitmq.com/docs/manage-rabbitmq"
                                            target="_blank"
                                            rel="noopener noreferrer"
                                        >
                                            RabbitMQ documentation
                                        </a>
                                    </template>
                                </i18n-t>
                            </div>

                            <div v-if="monitor.type === 'tailscale-ping'" class="gizmo-native-alert gizmo-native-alert--warning" role="alert">
                                {{ $t("tailscalePingWarning") }}
                            </div>

                            <div v-if="monitor.type === 'globalping'" class="tw-my-3">
                                <label for="subtype" class="gizmo-field-label">{{ $t("Monitor Subtype") }}</label>
                                <select
                                    id="subtype"
                                    v-model="monitor.subtype"
                                    class="gizmo-native-control gizmo-native-select"
                                    data-testid="monitor-subtype-select"
                                >
                                    <option value="ping">Ping</option>
                                    <option value="http">HTTP(s)</option>
                                    <option value="dns">DNS</option>
                                </select>
                            </div>

                            <div v-if="monitor.type === 'sip-options'" class="gizmo-native-alert gizmo-native-alert--warning" role="alert">
                                {{ $t("sipsakPingWarning") }}
                            </div>

                            <!-- Friendly Name -->
                            <div class="tw-my-3">
                                <label for="name" class="gizmo-field-label">{{ $t("Friendly Name") }}</label>
                                <input
                                    id="name"
                                    v-model="monitor.name"
                                    type="text"
                                    class="gizmo-native-control"
                                    data-testid="friendly-name-input"
                                    :placeholder="defaultFriendlyName"
                                />
                            </div>

                            <!-- Manual Status switcher -->
                            <div v-if="monitor.type === 'manual'" class="tw-mb-3">
                                <div class="gizmo-action-group tw-w-full tw-mb-3">
                                    <button class="gizmo-native-button gizmo-native-button--success" @click="monitor.manual_status = 1">
                                        <i class="fas fa-check"></i>
                                        {{ $t("Up") }}
                                    </button>
                                    <button class="gizmo-native-button gizmo-native-button--danger" @click="monitor.manual_status = 0">
                                        <i class="fas fa-times"></i>
                                        {{ $t("Down") }}
                                    </button>
                                </div>
                            </div>

                            <!-- URL -->
                            <div
                                v-if="
                                    monitor.type === 'websocket-upgrade' ||
                                    monitor.type === 'http' ||
                                    monitor.type === 'keyword' ||
                                    monitor.type === 'json-query' ||
                                    monitor.type === 'real-browser' ||
                                    (monitor.type === 'llm' && !monitor.llmCredentialId)
                                "
                                class="tw-my-3"
                            >
                                <label for="url" class="gizmo-field-label">{{ $t("URL") }}</label>
                                <input
                                    id="url"
                                    v-model="monitor.url"
                                    type="url"
                                    class="gizmo-native-control"
                                    :pattern="monitor.type !== 'websocket-upgrade' ? 'https?://.+' : 'wss?://.+'"
                                    required
                                    data-testid="url-input"
                                />
                            </div>

                            <template v-if="monitor.type === 'websocket-upgrade'">
                                <h2 class="editor-section-title" tabindex="-1">{{ $t("WebSocket Options") }}</h2>

                                <!-- Websocket Subprotocol Docs: https://www.iana.org/assignments/websocket/websocket.xml#subprotocol-name -->
                                <div class="tw-my-3">
                                    <label for="ws_subprotocol" class="gizmo-field-label">{{ $t("Subprotocol(s)") }}</label>
                                    <input
                                        id="ws_subprotocol"
                                        v-model="monitor.wsSubprotocol"
                                        type="text"
                                        class="gizmo-native-control"
                                        placeholder="mielecloudconnect,soap"
                                    />
                                    <i18n-t tag="div" class="gizmo-field-help" keypath="wsSubprotocolDescription">
                                        <template #documentation>
                                            <a
                                                href="https://www.iana.org/assignments/websocket/websocket.xml#subprotocol-name"
                                                target="_blank"
                                                rel="noopener noreferrer"
                                            >
                                                {{ $t("documentationOf", ["IANA"]) }}
                                            </a>
                                        </template>
                                    </i18n-t>
                                </div>

                                <!-- Custom Headers -->
                                <div class="tw-my-3">
                                    <label for="ws-headers" class="gizmo-field-label">{{ $t("Headers") }}</label>
                                    <textarea
                                        id="ws-headers"
                                        v-model="monitor.headers"
                                        class="gizmo-native-control"
                                        :placeholder="headersPlaceholder"
                                    ></textarea>
                                </div>
                            </template>

                            <!-- gRPC URL -->
                            <div v-if="monitor.type === 'grpc-keyword'" class="tw-my-3">
                                <label for="grpc-url" class="gizmo-field-label">{{ $t("URL") }}</label>
                                <input
                                    id="grpc-url"
                                    v-model="monitor.grpcUrl"
                                    type="text"
                                    class="gizmo-native-control"
                                    required
                                />
                            </div>

                            <!-- Push URL -->
                            <div v-if="monitor.type === 'push'" class="tw-my-3">
                                <label for="push-url" class="gizmo-field-label">{{ $t("PushUrl") }}</label>
                                <CopyableInput id="push-url" v-model="pushURL" type="url" disabled="disabled" />
                                <div class="gizmo-field-help">
                                    {{ $t("needPushEvery", [monitor.interval]) }}
                                    <br />
                                    {{ $t("pushOptionalParams", ["status, msg, ping"]) }}
                                </div>
                                <button class="gizmo-native-button gizmo-native-button--secondary" type="button" @click="resetToken">
                                    {{ $t("Reset Token") }}
                                </button>
                            </div>

                            <!-- Web3 -->
                            <template v-if="monitor.type === 'web3-balance' || monitor.type === 'web3-rpc' || monitor.type === 'web3-contract'">
                                <div class="tw-my-3">
                                    <label for="web3-network" class="gizmo-field-label">{{ $t("Web3 Network") }}</label>
                                    <select
                                        id="web3-network"
                                        v-model="monitor.web3NetworkId"
                                        class="gizmo-native-control gizmo-native-select"
                                        required
                                    >
                                        <option v-for="net in $root.web3NetworkList" :key="net.id" :value="net.id">
                                            {{ web3NetworkOptionLabel(net) }}
                                        </option>
                                    </select>
                                    <div v-if="$root.web3NetworkList.length === 0" class="gizmo-field-help">
                                        <router-link to="/settings/web3">{{ $t("web3NoNetworks") }}</router-link>
                                    </div>
                                    <div
                                        v-else-if="selectedWeb3Network && !selectedWeb3Network.active"
                                        class="gizmo-native-alert gizmo-native-alert--warning tw-mt-2"
                                        role="status"
                                    >
                                        {{ $t("web3NetworkDisabledHelp") }}
                                    </div>
                                </div>

                                <div class="tw-my-3">
                                    <label for="web3-fallback-network" class="gizmo-field-label">
                                        {{ $t("web3FallbackNetwork") }} ({{ $t("optional") }})
                                    </label>
                                    <div v-for="(id, index) in web3FallbackRows" :key="index" class="tw-flex tw-flex-wrap tw-items-center tw-gap-2 tw-mb-2">
                                        <select
                                            :id="index === 0 ? 'web3-fallback-network' : `web3-fallback-network-${index}`"
                                            :value="id ?? ''"
                                            :aria-label="`${$t('web3FallbackNetwork')} ${index + 1}`"
                                            class="gizmo-native-control gizmo-native-select"
                                            :disabled="!monitor.web3NetworkId"
                                            :data-testid="index === 0 ? 'web3-fallback-network' : `web3-fallback-network-${index}`"
                                            @change="setWeb3Fallback(index, $event.target.value)"
                                        >
                                            <option value="">{{ $t("web3NoFallbackNetwork") }}</option>
                                            <option
                                                v-for="net in fallbackWeb3Networks"
                                                :key="net.id"
                                                :value="net.id"
                                                :disabled="!web3FallbackNetworkEligible(net) || (web3FallbackIds.includes(Number(net.id)) && Number(net.id) !== id)"
                                            >
                                                {{ web3NetworkOptionLabel(net) }}
                                            </option>
                                        </select>
                                        <button v-if="id && index > 0" type="button" class="gizmo-native-button gizmo-native-button--secondary" :aria-label="`${$t('web3FallbackMoveUp')} ${index + 1}`" @click="moveWeb3FallbackUp(index)">
                                            {{ $t("web3FallbackMoveUp") }}
                                        </button>
                                        <button v-if="id" type="button" class="gizmo-native-button gizmo-native-button--secondary" :aria-label="`${$t('web3FallbackRemove')} ${$t('web3FallbackNetwork')} ${index + 1}`" @click="setWeb3Fallback(index, '')">
                                            {{ $t("web3FallbackRemove") }}
                                        </button>
                                    </div>
                                    <div class="gizmo-field-help">{{ $t("web3FallbackHelp") }}</div>
                                    <div
                                        v-if="web3FallbackIssue"
                                        class="gizmo-native-alert gizmo-native-alert--warning tw-mt-2"
                                        role="status"
                                    >
                                        {{ web3FallbackIssue }}
                                    </div>
                                    <div
                                        v-else-if="monitor.type === 'web3-rpc'"
                                        class="gizmo-field-help tw-mt-2"
                                    >
                                        {{ $t("web3FallbackRpcHealthHelp") }}
                                    </div>
                                </div>

                                <div v-if="monitor.type === 'web3-balance'" class="tw-my-3">
                                    <label for="web3-address" class="gizmo-field-label">{{ $t("Address") }}</label>
                                    <input
                                        id="web3-address"
                                        v-model="monitor.web3Address"
                                        type="text"
                                        class="gizmo-native-control"
                                        placeholder="0x…"
                                        pattern="0x[0-9a-fA-F]{40}"
                                        required
                                    />
                                </div>

                                <div v-if="monitor.type === 'web3-balance'" class="tw-my-3">
                                    <label for="web3-contract" class="gizmo-field-label">
                                        {{ $t("Token Contract") }} ({{ $t("optional") }})
                                    </label>
                                    <input
                                        id="web3-contract"
                                        v-model="monitor.web3TokenContract"
                                        type="text"
                                        class="gizmo-native-control"
                                        placeholder="0x…"
                                        pattern="0x[0-9a-fA-F]{40}"
                                        @change="lookUpDecimals"
                                    />
                                    <div class="gizmo-field-help">{{ $t("web3TokenContractHelp") }}</div>
                                </div>

                                <div v-if="monitor.type === 'web3-balance' && monitor.web3TokenContract" class="tw-my-3">
                                    <label for="web3-decimals" class="gizmo-field-label">{{ $t("Decimals") }}</label>
                                    <input
                                        id="web3-decimals"
                                        v-model.number="monitor.web3TokenDecimals"
                                        type="number"
                                        class="gizmo-native-control"
                                        min="0"
                                        max="36"
                                        step="1"
                                        required
                                    />
                                    <div class="gizmo-field-help">{{ $t("web3DecimalsHelp") }}</div>
                                </div>

                                <div v-if="monitor.type === 'web3-balance'" class="tw-my-3">
                                    <label for="web3-min-balance" class="gizmo-field-label">
                                        {{ $t("Minimum Balance") }} ({{ $t("optional") }})
                                    </label>
                                    <input
                                        id="web3-min-balance"
                                        v-model="monitor.web3MinBalance"
                                        type="text"
                                        class="gizmo-native-control"
                                        inputmode="decimal"
                                        pattern="\d+(\.\d+)?"
                                        placeholder="0.05"
                                    />
                                    <div class="gizmo-field-help">{{ $t("web3MinBalanceHelp") }}</div>
                                </div>

                                <div v-if="monitor.type === 'web3-rpc'" class="tw-my-3">
                                    <label for="web3-max-block-age" class="gizmo-field-label">
                                        {{ $t("Maximum Block Age") }} ({{ $t("optional") }})
                                    </label>
                                    <input
                                        id="web3-max-block-age"
                                        v-model.number="monitor.web3MaxBlockAge"
                                        type="number"
                                        class="gizmo-native-control"
                                        min="1"
                                        step="1"
                                        placeholder="120"
                                    />
                                    <div class="gizmo-field-help">{{ $t("web3MaxBlockAgeHelp") }}</div>
                                </div>

                                <template v-if="monitor.type === 'web3-contract'">
                                    <GizmoAlert tone="info" role="status" class="tw-my-3">
                                        <template #title>{{ $t("web3AgentHintTitle") }}</template>
                                        {{ $t("web3AgentHint") }}
                                        <div class="tw-mt-1">
                                            <router-link to="/settings/api-docs">{{ $t("web3AgentHintLink") }}</router-link>
                                        </div>
                                    </GizmoAlert>

                                    <div class="tw-my-3">
                                        <label for="web3-call-to" class="gizmo-field-label">{{ $t("Contract") }}</label>
                                        <input
                                            id="web3-call-to"
                                            v-model="monitor.web3CallTo"
                                            type="text"
                                            class="gizmo-native-control"
                                            placeholder="0x…"
                                            pattern="0x[0-9a-fA-F]{40}"
                                            required
                                        />
                                    </div>

                                    <div class="tw-my-3">
                                        <label for="web3-call-data" class="gizmo-field-label">{{ $t("Calldata") }}</label>
                                        <textarea
                                            id="web3-call-data"
                                            v-model="monitor.web3CallData"
                                            class="gizmo-native-control tw-font-mono"
                                            rows="2"
                                            spellcheck="false"
                                            placeholder="0x18160ddd"
                                            required
                                        ></textarea>
                                        <div class="gizmo-field-help">{{ $t("web3CallDataHelp") }}</div>
                                    </div>

                                    <div class="tw-my-3">
                                        <label for="web3-value-type" class="gizmo-field-label">{{ $t("Value Type") }}</label>
                                        <select
                                            id="web3-value-type"
                                            v-model="monitor.web3ValueType"
                                            class="gizmo-native-control gizmo-native-select"
                                        >
                                            <option v-for="valueType in web3ValueTypes" :key="valueType" :value="valueType">
                                                {{ valueType }}
                                            </option>
                                        </select>
                                        <div class="gizmo-field-help">{{ $t("web3ValueTypeHelp") }}</div>
                                    </div>

                                    <div class="tw-my-3">
                                        <label for="web3-value-offset" class="gizmo-field-label">{{ $t("Word Index") }}</label>
                                        <input
                                            id="web3-value-offset"
                                            v-model.number="monitor.web3ValueOffset"
                                            type="number"
                                            class="gizmo-native-control"
                                            min="0"
                                            step="1"
                                        />
                                        <div class="gizmo-field-help">{{ $t("web3ValueOffsetHelp") }}</div>
                                    </div>

                                    <div v-if="web3ValueIsNumeric" class="tw-my-3">
                                        <label for="web3-value-decimals" class="gizmo-field-label">{{ $t("Decimals") }}</label>
                                        <input
                                            id="web3-value-decimals"
                                            v-model.number="monitor.web3ValueDecimals"
                                            type="number"
                                            class="gizmo-native-control"
                                            min="0"
                                            max="36"
                                            step="1"
                                        />
                                        <div class="gizmo-field-help">{{ $t("web3ValueDecimalsHelp") }}</div>
                                    </div>

                                    <div class="tw-my-3">
                                        <label for="web3-value-operator" class="gizmo-field-label">
                                            {{ $t("Comparison") }} ({{ $t("optional") }})
                                        </label>
                                        <select
                                            id="web3-value-operator"
                                            v-model="monitor.web3ValueOperator"
                                            class="gizmo-native-control gizmo-native-select"
                                        >
                                            <option value="">{{ $t("web3NoComparison") }}</option>
                                            <option v-for="op in web3ValueOperators" :key="op.id" :value="op.id">
                                                {{ op.caption }}
                                            </option>
                                        </select>
                                        <div class="gizmo-field-help">{{ $t("web3ComparisonHelp") }}</div>
                                    </div>

                                    <div v-if="monitor.web3ValueOperator" class="tw-my-3">
                                        <label for="web3-value-threshold" class="gizmo-field-label">{{ $t("Threshold") }}</label>
                                        <input
                                            id="web3-value-threshold"
                                            v-model="monitor.web3ValueThreshold"
                                            type="text"
                                            class="gizmo-native-control"
                                            spellcheck="false"
                                            :placeholder="web3ThresholdPlaceholder"
                                            required
                                        />
                                    </div>

                                    <div class="tw-my-3">
                                        <label for="web3-block-tag" class="gizmo-field-label">{{ $t("Block") }}</label>
                                        <select
                                            id="web3-block-tag"
                                            v-model="monitor.web3BlockTag"
                                            class="gizmo-native-control gizmo-native-select"
                                        >
                                            <option v-for="tag in web3BlockTags" :key="tag" :value="tag">{{ tag }}</option>
                                        </select>
                                        <div class="gizmo-field-help">{{ $t("web3BlockTagHelp") }}</div>
                                    </div>

                                    <div class="tw-my-3">
                                        <button
                                            class="gizmo-native-button gizmo-native-button--secondary"
                                            type="button"
                                            :disabled="web3Reading"
                                            @click="testContractRead"
                                        >
                                            {{ $t("web3TestRead") }}
                                        </button>
                                        <div v-if="web3ReadResult" class="gizmo-field-help tw-break-all">
                                            {{ web3ReadResult }}
                                        </div>
                                        <div
                                            v-if="web3ReadError"
                                            class="gizmo-native-alert gizmo-native-alert--danger tw-mt-2 tw-break-all"
                                            role="alert"
                                        >
                                            {{ web3ReadError }}
                                        </div>
                                    </div>
                                </template>
                            </template>

                            <!-- LLM -->
                            <template v-if="monitor.type === 'llm'">
                                <!--
                                    The AI settings already hold endpoints and
                                    keys for this kind of destination. Naming one
                                    here means a rotated key is entered once
                                    rather than in every monitor that uses it.
                                -->
                                <div class="tw-my-3">
                                    <label for="llm-credential" class="gizmo-field-label">
                                        {{ $t("llmCredentialLabel") }}
                                    </label>
                                    <select
                                        id="llm-credential"
                                        v-model="monitor.llmCredentialId"
                                        data-testid="llm-credential-select"
                                        class="gizmo-native-control gizmo-native-select"
                                    >
                                        <option :value="null">{{ $t("llmCredentialOwn") }}</option>
                                        <option
                                            v-for="credential in monitorLlmCredentials"
                                            :key="credential.id"
                                            :value="credential.id"
                                        >
                                            {{ credential.name }}
                                        </option>
                                    </select>
                                    <div class="gizmo-field-help">
                                        {{ monitor.llmCredentialId ? $t("llmCredentialSelectedHelp") : $t("llmCredentialOwnHelp") }}
                                    </div>
                                </div>

                                <div class="tw-my-3">
                                    <label for="llm-model" class="gizmo-field-label">{{ $t("Model") }}</label>
                                    <input
                                        id="llm-model"
                                        v-model="monitor.llmModel"
                                        data-testid="llm-model-input"
                                        type="text"
                                        class="gizmo-native-control"
                                        list="llm-monitor-model-list"
                                        :placeholder="llmModelPlaceholder"
                                        :required="!monitor.llmCredentialId"
                                    />
                                    <datalist id="llm-monitor-model-list">
                                        <option v-for="model in llmModelSuggestions" :key="model" :value="model" />
                                    </datalist>
                                    <div class="gizmo-field-help">{{ $t("llmModelHelp") }}</div>
                                </div>

                                <div v-if="!monitor.llmCredentialId" class="tw-my-3">
                                    <label for="llm-api-key" class="gizmo-field-label">{{ $t("llmApiKeyLabel") }}</label>
                                    <HiddenInput id="llm-api-key" v-model="monitor.llmApiKey" autocomplete="new-password" />
                                    <div class="gizmo-field-help">{{ $t("llmApiKeyHelp") }}</div>
                                </div>

                                <div class="tw-my-3">
                                    <label for="llm-prompt" class="gizmo-field-label">{{ $t("llmPromptLabel") }}</label>
                                    <textarea
                                        id="llm-prompt"
                                        v-model="monitor.llmPrompt"
                                        data-testid="llm-prompt-input"
                                        class="gizmo-native-control"
                                        rows="2"
                                        placeholder="Reply with the single word: ok"
                                    ></textarea>
                                    <div class="gizmo-field-help">{{ $t("llmPromptHelp") }}</div>
                                </div>

                                <div class="tw-my-3">
                                    <label for="llm-max-tokens" class="gizmo-field-label">{{ $t("llmMaxTokensLabel") }}</label>
                                    <input
                                        id="llm-max-tokens"
                                        v-model.number="monitor.llmMaxTokens"
                                        data-testid="llm-max-tokens-input"
                                        type="number"
                                        class="gizmo-native-control"
                                        min="1"
                                        step="1"
                                    />
                                    <div class="gizmo-field-help">{{ $t("llmMaxTokensHelp") }}</div>
                                </div>

                                <div class="tw-my-3">
                                    <label for="llm-max-latency" class="gizmo-field-label">{{ $t("llmMaxLatencyLabel") }}</label>
                                    <input
                                        id="llm-max-latency"
                                        v-model.number="monitor.llmMaxLatency"
                                        data-testid="llm-max-latency-input"
                                        type="number"
                                        class="gizmo-native-control"
                                        min="1"
                                        step="1"
                                        placeholder="5000"
                                    />
                                    <div class="gizmo-field-help">{{ $t("llmMaxLatencyHelp") }}</div>
                                </div>

                                <GizmoAlert variant="info" class="tw-my-3">
                                    <strong>{{ $t("llmCostTitle") }}</strong>
                                    {{ $t("llmCostHelp", [monitor.interval]) }}
                                </GizmoAlert>
                            </template>

                            <!-- Keyword -->
                            <div
                                v-if="monitor.type === 'keyword' || monitor.type === 'grpc-keyword' || monitor.type === 'llm'"
                                class="tw-my-3"
                            >
                                <label for="keyword" class="gizmo-field-label">{{ $t("Keyword") }}</label>
                                <input
                                    id="keyword"
                                    v-model="monitor.keyword"
                                    type="text"
                                    class="gizmo-native-control"
                                    :required="monitor.type !== 'llm'"
                                    data-testid="keyword-input"
                                />
                                <div class="gizmo-field-help">
                                    {{ monitor.type === "llm" ? $t("llmKeywordHelp") : $t("keywordDescription") }}
                                </div>
                            </div>

                            <!-- Invert keyword -->
                            <div
                                v-if="monitor.type === 'keyword' || monitor.type === 'grpc-keyword' || monitor.type === 'llm'"
                                class="tw-my-3 gizmo-native-check"
                            >
                                <input
                                    id="invert-keyword"
                                    v-model="monitor.invertKeyword"
                                    class="gizmo-native-check__input"
                                    type="checkbox"
                                />
                                <label class="gizmo-native-check__label" for="invert-keyword">
                                    {{ $t("Invert Keyword") }}
                                </label>
                                <div class="gizmo-field-help">
                                    {{ $t("invertKeywordDescription") }}
                                </div>
                            </div>

                            <!-- Remote Browser -->
                            <div v-if="monitor.type === 'real-browser'" class="tw-my-3">
                                <!-- Toggle -->
                                <div class="tw-my-3 gizmo-native-check">
                                    <input
                                        id="toggle"
                                        v-model="remoteBrowsersToggle"
                                        class="gizmo-native-check__input"
                                        type="checkbox"
                                    />
                                    <label class="gizmo-native-check__label" for="toggle">
                                        {{ $t("useRemoteBrowser") }}
                                    </label>
                                    <div class="gizmo-field-help">
                                        {{ $t("remoteBrowserToggle") }}
                                    </div>
                                </div>

                                <div v-if="remoteBrowsersToggle">
                                    <label for="remote-browser" class="gizmo-field-label">{{ $t("Remote Browser") }}</label>
                                    <ActionSelect
                                        id="remote-browser"
                                        v-model="monitor.remote_browser"
                                        :action-aria-label="$t('Add Remote Browser')"
                                        :options="remoteBrowsersOptions"
                                        icon="plus"
                                        :action="() => $refs.remoteBrowserDialog.show()"
                                    />
                                </div>
                            </div>

                            <!-- Game -->
                            <!-- GameDig only -->
                            <div v-if="monitor.type === 'gamedig'" class="tw-my-3">
                                <label for="game" class="gizmo-field-label">{{ $t("Game") }}</label>
                                <select id="game" v-model="monitor.game" class="gizmo-native-control gizmo-native-select" required>
                                    <option v-for="game in gameList" :key="game.keys[0]" :value="game.keys[0]">
                                        {{ game.pretty }}
                                    </option>
                                </select>
                            </div>

                            <template v-if="monitor.type === 'kafka-producer'">
                                <!-- Kafka Brokers List -->
                                <div class="tw-my-3">
                                    <label for="kafkaProducerBrokers" class="gizmo-field-label">
                                        {{ $t("Kafka Brokers") }}
                                    </label>
                                    <VueMultiselect
                                        id="kafkaProducerBrokers"
                                        v-model="monitor.kafkaProducerBrokers"
                                        :multiple="true"
                                        :options="[]"
                                        :placeholder="$t('Enter the list of brokers')"
                                        :tag-placeholder="$t('Press Enter to add broker')"
                                        :max-height="500"
                                        :taggable="true"
                                        :show-no-options="false"
                                        :close-on-select="false"
                                        :clear-on-select="false"
                                        :preserve-search="false"
                                        :preselect-first="false"
                                        @tag="addKafkaProducerBroker"
                                    ></VueMultiselect>
                                </div>

                                <!-- Kafka Topic Name -->
                                <div class="tw-my-3">
                                    <label for="kafkaProducerTopic" class="gizmo-field-label">
                                        {{ $t("Kafka Topic Name") }}
                                    </label>
                                    <input
                                        id="kafkaProducerTopic"
                                        v-model="monitor.kafkaProducerTopic"
                                        type="text"
                                        class="gizmo-native-control"
                                        required
                                    />
                                </div>

                                <!-- Kafka Producer Message -->
                                <div class="tw-my-3">
                                    <label for="kafkaProducerMessage" class="gizmo-field-label">
                                        {{ $t("Kafka Producer Message") }}
                                    </label>
                                    <input
                                        id="kafkaProducerMessage"
                                        v-model="monitor.kafkaProducerMessage"
                                        type="text"
                                        class="gizmo-native-control"
                                        required
                                    />
                                </div>

                                <!-- Kafka SSL -->
                                <div class="tw-my-3 gizmo-native-check">
                                    <input
                                        id="kafkaProducerSsl"
                                        v-model="monitor.kafkaProducerSsl"
                                        class="gizmo-native-check__input"
                                        type="checkbox"
                                    />
                                    <label class="gizmo-native-check__label" for="kafkaProducerSsl">
                                        {{ $t("Enable Kafka SSL") }}
                                    </label>
                                </div>

                                <!-- Kafka SSL -->
                                <div class="tw-my-3 gizmo-native-check">
                                    <input
                                        id="kafkaProducerAllowAutoTopicCreation"
                                        v-model="monitor.kafkaProducerAllowAutoTopicCreation"
                                        class="gizmo-native-check__input"
                                        type="checkbox"
                                    />
                                    <label class="gizmo-native-check__label" for="kafkaProducerAllowAutoTopicCreation">
                                        {{ $t("Enable Kafka Producer Auto Topic Creation") }}
                                    </label>
                                </div>
                            </template>

                            <template v-if="monitor.type === 'rabbitmq'">
                                <!-- RabbitMQ Nodes List -->
                                <div class="tw-my-3">
                                    <label for="rabbitmqNodes" class="gizmo-field-label">{{ $t("RabbitMQ Nodes") }}</label>
                                    <VueMultiselect
                                        id="rabbitmqNodes"
                                        v-model="monitor.rabbitmqNodes"
                                        :required="true"
                                        :multiple="true"
                                        :options="[]"
                                        :placeholder="$t('Enter the list of nodes')"
                                        :tag-placeholder="$t('Press Enter to add node')"
                                        :max-height="500"
                                        :taggable="true"
                                        :show-no-options="false"
                                        :close-on-select="false"
                                        :clear-on-select="false"
                                        :preserve-search="false"
                                        :preselect-first="false"
                                        @tag="addRabbitmqNode"
                                    ></VueMultiselect>
                                    <div class="gizmo-field-help">
                                        {{ $t("rabbitmqNodesDescription", ["https://node1.rabbitmq.com:15672"]) }}
                                    </div>
                                </div>

                                <div class="tw-my-3">
                                    <label for="rabbitmqUsername" class="gizmo-field-label">
                                        RabbitMQ {{ $t("RabbitMQ Username") }}
                                    </label>
                                    <input
                                        id="rabbitmqUsername"
                                        v-model="monitor.rabbitmqUsername"
                                        type="text"
                                        required
                                        class="gizmo-native-control"
                                    />
                                </div>

                                <div class="tw-my-3">
                                    <label for="rabbitmqPassword" class="gizmo-field-label">
                                        {{ $t("RabbitMQ Password") }}
                                    </label>
                                    <HiddenInput
                                        id="rabbitmqPassword"
                                        v-model="monitor.rabbitmqPassword"
                                        autocomplete="off"
                                        required
                                    ></HiddenInput>
                                </div>
                            </template>

                            <!-- Hostname -->
                            <!-- TCP Port / Ping / DNS / Steam / MQTT / Radius / Tailscale Ping / SNMP / SMTP / SIP Options / NTP only -->
                            <div
                                v-if="
                                    monitor.type === 'port' ||
                                    monitor.type === 'ping' ||
                                    monitor.type === 'dns' ||
                                    monitor.type === 'steam' ||
                                    monitor.type === 'gamedig' ||
                                    monitor.type === 'mqtt' ||
                                    monitor.type === 'radius' ||
                                    monitor.type === 'tailscale-ping' ||
                                    monitor.type === 'smtp' ||
                                    monitor.type === 'snmp' ||
                                    monitor.type === 'sip-options' ||
                                    monitor.type === 'ntp'
                                "
                                class="tw-my-3"
                            >
                                <label for="hostname" class="gizmo-field-label">{{ $t("Hostname") }}</label>
                                <input
                                    id="hostname"
                                    v-model="monitor.hostname"
                                    type="text"
                                    autocapitalize="none"
                                    autocorrect="off"
                                    :spellcheck="false"
                                    class="gizmo-native-control"
                                    required
                                    data-testid="hostname-input"
                                />
                                <div v-if="monitor.type === 'mqtt'" class="gizmo-field-help">
                                    <i18n-t tag="p" keypath="mqttHostnameTip">
                                        <template #hostnameFormat>
                                            <code>[mqtt,mqtts,ws,wss]://hostname</code>
                                        </template>
                                    </i18n-t>
                                </div>
                            </div>

                            <!-- Globalping -->
                            <template v-if="monitor.type === 'globalping'">
                                <!-- Hostname -->
                                <div v-if="monitor.subtype === 'ping' || monitor.subtype === 'dns'" class="tw-my-3">
                                    <label for="hostname" class="gizmo-field-label">{{ $t("Hostname") }}</label>
                                    <input
                                        id="hostname"
                                        v-model="monitor.hostname"
                                        type="text"
                                        autocapitalize="none"
                                        autocorrect="off"
                                        :spellcheck="false"
                                        class="gizmo-native-control"
                                        required
                                        data-testid="hostname-input"
                                    />
                                    <div class="gizmo-field-help">
                                        {{ $t("GlobalpingHostname") }}
                                    </div>
                                </div>

                                <div v-if="monitor.subtype === 'http'" class="tw-my-3">
                                    <label for="url" class="gizmo-field-label">{{ $t("URL") }}</label>
                                    <input
                                        id="url"
                                        v-model="monitor.url"
                                        type="url"
                                        class="gizmo-native-control"
                                        pattern="https?://.+"
                                        required
                                        data-testid="url-input"
                                    />
                                    <div class="gizmo-field-help">
                                        {{ $t("GlobalpingHostname") }}
                                    </div>
                                </div>

                                <!-- Location -->
                                <div class="tw-my-3">
                                    <label for="location" class="gizmo-field-label">{{ $t("Location") }}</label>
                                    <input
                                        id="location"
                                        v-model="monitor.location"
                                        type="text"
                                        class="gizmo-native-control"
                                        required
                                    />
                                    <i18n-t keypath="GlobalpingLocationDescription" tag="div" class="gizmo-field-help">
                                        <template #plus>
                                            <code>+</code>
                                        </template>
                                        <template #amazonPlusGermany>
                                            <code>amazon+germany</code>
                                        </template>
                                        <template #comcastPlusCalifornia>
                                            <code>comcast+california</code>
                                        </template>
                                        <template #datacenter>
                                            <code>+datacenter</code>
                                        </template>
                                        <template #fullDocs>
                                            <a
                                                href="https://github.com/jsdelivr/globalping?tab=readme-ov-file#basic-location-targeting-"
                                                target="_blank"
                                            >
                                                {{ $t("GlobalpingLocationDocs") }}
                                            </a>
                                        </template>
                                    </i18n-t>
                                </div>

                                <!-- IP Family -->
                                <div class="tw-my-3">
                                    <label for="ipFamily" class="gizmo-field-label">{{ $t("Ip Family") }}</label>
                                    <select id="ipFamily" v-model="monitor.ipFamily" class="gizmo-native-control gizmo-native-select">
                                        <option :value="null">{{ $t("auto-select") }}</option>
                                        <option value="ipv4">IPv4</option>
                                        <option value="ipv6">IPv6</option>
                                    </select>
                                    <div class="gizmo-field-help">
                                        {{ $t("GlobalpingIpFamilyInfo") }}
                                    </div>
                                </div>

                                <div v-if="monitor.subtype === 'http' || monitor.subtype === 'dns'" class="tw-my-3">
                                    <label for="dns_resolve_server" class="gizmo-field-label">
                                        {{ $t("Resolver Server") }}
                                    </label>
                                    <input
                                        id="dns_resolve_server"
                                        v-model="monitor.dns_resolve_server"
                                        type="text"
                                        class="gizmo-native-control"
                                    />
                                    <div class="gizmo-field-help">
                                        {{ $t("GlobalpingResolverInfo") }}
                                    </div>
                                </div>

                                <!-- DNS -->
                                <template v-if="monitor.subtype === 'dns'">
                                    <!-- Port -->
                                    <div class="tw-my-3">
                                        <label for="port" class="gizmo-field-label">{{ $t("Port") }}</label>
                                        <input
                                            id="port"
                                            v-model="monitor.port"
                                            type="number"
                                            class="gizmo-native-control"
                                            required
                                            min="0"
                                            max="65535"
                                            step="1"
                                            value="53"
                                        />
                                        <div class="gizmo-field-help">
                                            {{ $t("dnsPortDescription") }}
                                        </div>
                                    </div>

                                    <div class="tw-my-3">
                                        <label for="dns_resolve_type" class="gizmo-field-label">
                                            {{ $t("Resource Record Type") }}
                                        </label>

                                        <!-- :allow-empty="false" is not working, set a default value instead https://github.com/shentao/vue-multiselect/issues/336   -->
                                        <VueMultiselect
                                            id="dns_resolve_type"
                                            v-model="monitor.dns_resolve_type"
                                            :options="globalpingdnsresolvetypeoptions"
                                            :multiple="false"
                                            :close-on-select="true"
                                            :clear-on-select="false"
                                            :preserve-search="false"
                                            :placeholder="$t('Pick a RR-Type...')"
                                            :preselect-first="false"
                                            :max-height="500"
                                            :taggable="false"
                                            data-testid="resolve-type-select"
                                        ></VueMultiselect>

                                        <div class="gizmo-field-help">
                                            {{ $t("rrtypeDescription") }}
                                        </div>
                                    </div>

                                    <div class="tw-my-3">
                                        <label for="keyword" class="gizmo-field-label">{{ $t("RecordMatch") }}</label>
                                        <input
                                            id="keyword"
                                            v-model="monitor.keyword"
                                            type="text"
                                            class="gizmo-native-control"
                                        />
                                        <div class="gizmo-field-help">
                                            {{ $t("RegexMatch") }}
                                        </div>
                                    </div>
                                </template>

                                <!-- Protocol -->
                                <div class="tw-my-3">
                                    <label for="protocol" class="gizmo-field-label">{{ $t("Protocol") }}</label>
                                    <select id="protocol" v-model="monitor.protocol" class="gizmo-native-control gizmo-native-select" required>
                                        <template v-if="monitor.subtype === 'ping'">
                                            <option value="ICMP">ICMP</option>
                                            <option value="TCP">TCP</option>
                                        </template>
                                        <template v-else-if="monitor.subtype === 'http'">
                                            <option :value="null">{{ $t("auto-select") }}</option>
                                            <option value="HTTP2">HTTP2</option>
                                        </template>
                                        <template v-else-if="monitor.subtype === 'dns'">
                                            <option value="UDP">UDP</option>
                                            <option value="TCP">TCP</option>
                                        </template>
                                    </select>
                                </div>
                            </template>

                            <!-- Port -->
                            <!-- For TCP Port / Steam / MQTT / Radius Type / SNMP / SIP Options / NTP -->
                            <div
                                v-if="
                                    monitor.type === 'port' ||
                                    monitor.type === 'steam' ||
                                    monitor.type === 'gamedig' ||
                                    monitor.type === 'mqtt' ||
                                    monitor.type === 'radius' ||
                                    monitor.type === 'smtp' ||
                                    monitor.type === 'snmp' ||
                                    monitor.type === 'sip-options' ||
                                    monitor.type === 'ntp' ||
                                    (monitor.type === 'globalping' &&
                                        monitor.subtype === 'ping' &&
                                        monitor.protocol === 'TCP')
                                "
                                class="tw-my-3"
                            >
                                <label for="port" class="gizmo-field-label">{{ $t("Port") }}</label>
                                <input
                                    id="port"
                                    v-model="monitor.port"
                                    type="number"
                                    class="gizmo-native-control"
                                    required
                                    min="0"
                                    max="65535"
                                    step="1"
                                />
                            </div>

                            <!-- Gamedig Token -->
                            <div v-if="monitor.type === 'gamedig'" class="tw-my-3">
                                <label for="gamedig-token" class="gizmo-field-label">{{ $t("gamedigToken") }}</label>
                                <input
                                    id="gamedig-token"
                                    v-model="monitor.gamedigToken"
                                    type="password"
                                    class="gizmo-native-control"
                                    :placeholder="$t('gamedigToken')"
                                />
                                <div class="gizmo-field-help">
                                    {{ $t("gamedigTokenDescription") }}
                                </div>
                            </div>

                            <!-- SNMP Monitor Type -->
                            <div v-if="monitor.type === 'snmp'" class="tw-my-3">
                                <label for="snmp_community_string" class="gizmo-field-label">
                                    {{ $t("Community String") }}
                                </label>
                                <!-- TODO: Rename monitor.radiusPassword to monitor.password for general use -->
                                <HiddenInput
                                    id="snmp_community_string"
                                    v-model="monitor.radiusPassword"
                                    autocomplete="off"
                                    required
                                    placeholder="public"
                                ></HiddenInput>

                                <div class="gizmo-field-help">{{ $t("snmpCommunityStringHelptext") }}</div>
                            </div>

                            <div v-if="monitor.type === 'snmp'" class="tw-my-3">
                                <label for="snmp_oid" class="gizmo-field-label">{{ $t("OID (Object Identifier)") }}</label>
                                <input
                                    id="snmp_oid"
                                    v-model="monitor.snmpOid"
                                    :title="
                                        $t('Please enter a valid OID.') +
                                        ' ' +
                                        $t('Example:', ['1.3.6.1.4.1.9.6.1.101'])
                                    "
                                    type="text"
                                    class="gizmo-native-control"
                                    pattern="^([0-2])((\.0)|(\.[1-9][0-9]*))*$"
                                    placeholder="1.3.6.1.4.1.9.6.1.101"
                                    required
                                />
                                <div class="gizmo-field-help">{{ $t("snmpOIDHelptext") }}</div>
                            </div>

                            <div v-if="monitor.type === 'snmp'" class="tw-my-3">
                                <label for="snmp_version" class="gizmo-field-label">{{ $t("SNMP Version") }}</label>
                                <select id="snmp_version" v-model="monitor.snmpVersion" class="gizmo-native-control gizmo-native-select">
                                    <option value="1">SNMPv1</option>
                                    <option value="2c">SNMPv2c</option>
                                    <option value="3">SNMPv3</option>
                                </select>
                            </div>
                            <div v-if="monitor.type === 'snmp' && monitor.snmpVersion === '3'" class="tw-my-3">
                                <label for="snmp_v3_username" class="gizmo-field-label">
                                    {{ $t("snmpV3Username") }}
                                </label>

                                <input
                                    id="snmp_v3_username"
                                    v-model="monitor.snmpV3Username"
                                    type="text"
                                    class="gizmo-native-control"
                                    placeholder="SNMPv3 username"
                                    required
                                />
                            </div>

                            <div v-if="monitor.type === 'smtp'" class="tw-my-3">
                                <label for="smtp_security" class="gizmo-field-label">{{ $t("SMTP Security") }}</label>
                                <select id="smtp_security" v-model="monitor.smtpSecurity" class="gizmo-native-control gizmo-native-select">
                                    <option value="secure">SMTPS</option>
                                    <option value="nostarttls">{{ $t("Ignore STARTTLS") }}</option>
                                    <option value="starttls">{{ $t("Use STARTTLS") }}</option>
                                </select>
                                <div class="gizmo-field-help">
                                    {{ $t("smtpHelpText") }}
                                </div>
                            </div>

                            <div v-if="monitor.type === 'port'" class="tw-my-3">
                                <label for="port_security" class="gizmo-field-label">{{ $t("SSL/TLS") }}</label>
                                <select id="port_security" v-model="monitor.smtpSecurity" class="gizmo-native-control gizmo-native-select">
                                    <option value="nostarttls">{{ $t("None") }}</option>
                                    <option value="secure">SSL</option>
                                    <option value="starttls">STARTTLS</option>
                                </select>
                            </div>

                            <!-- Expected TLS Alert (for TCP monitor mTLS verification) -->
                            <template v-if="monitor.type === 'port'">
                                <div class="tw-my-3">
                                    <label for="expected_tls_alert" class="gizmo-field-label">
                                        {{ $t("Expected TLS Alert") }}
                                    </label>
                                    <select
                                        id="expected_tls_alert"
                                        v-model="monitor.expectedTlsAlert"
                                        class="gizmo-native-control gizmo-native-select"
                                    >
                                        <option value="none">{{ $t("None (Successful Connection)") }}</option>
                                        <!-- TLS alert names are from RFC 8446 spec and should NOT be translated -->
                                        <optgroup :label="$t('TLS Alerts')">
                                            <option value="certificate_required">certificate_required (116)</option>
                                            <option value="bad_certificate">bad_certificate (42)</option>
                                            <option value="certificate_unknown">certificate_unknown (46)</option>
                                            <option value="unknown_ca">unknown_ca (48)</option>
                                            <option value="access_denied">access_denied (49)</option>
                                            <option value="handshake_failure">handshake_failure (40)</option>
                                            <option value="certificate_expired">certificate_expired (45)</option>
                                            <option value="certificate_revoked">certificate_revoked (44)</option>
                                        </optgroup>
                                    </select>
                                    <i18n-t tag="div" class="gizmo-field-help" keypath="expectedTlsAlertDescription">
                                        <template #code>
                                            <code>certificate_required</code>
                                        </template>
                                        <template #link>
                                            <a
                                                href="https://www.rfc-editor.org/rfc/rfc8446#section-6.2"
                                                target="_blank"
                                                rel="noopener noreferrer"
                                            >
                                                {{ $t("TLS Alert Spec") }}
                                            </a>
                                        </template>
                                    </i18n-t>
                                </div>
                            </template>

                            <!-- NTP Configuration -->
                            <template v-if="monitor.type === 'ntp'">
                                <h4 class="tw-mt-4">{{ $t("ntpThresholdsTitle") }}</h4>

                                <div class="tw-my-3">
                                    <label for="ntp-stratum-threshold" class="gizmo-field-label">
                                        {{ $t("ntpStratumThreshold") }}
                                    </label>
                                    <input
                                        id="ntp-stratum-threshold"
                                        v-model.number="monitor.ntpStratumThreshold"
                                        type="number"
                                        class="gizmo-native-control"
                                        min="1"
                                        max="15"
                                        placeholder="5"
                                    />
                                    <div class="gizmo-field-help">
                                        {{ $t("ntpStratumThresholdHelp") }}
                                    </div>
                                </div>

                                <div class="tw-my-3">
                                    <label for="ntp-offset-threshold" class="gizmo-field-label">
                                        {{ $t("ntpOffsetThreshold") }}
                                    </label>
                                    <input
                                        id="ntp-offset-threshold"
                                        v-model.number="monitor.ntpTimeOffsetThreshold"
                                        type="number"
                                        class="gizmo-native-control"
                                        min="1"
                                        placeholder="1000"
                                    />
                                    <div class="gizmo-field-help">
                                        {{ $t("ntpOffsetThresholdHelp") }}
                                    </div>
                                </div>

                                <div class="tw-my-3">
                                    <label for="ntp-dispersion-threshold" class="gizmo-field-label">
                                        {{ $t("ntpDispersionThreshold") }}
                                    </label>
                                    <input
                                        id="ntp-dispersion-threshold"
                                        v-model.number="monitor.ntpRootDispersionThreshold"
                                        type="number"
                                        class="gizmo-native-control"
                                        min="1"
                                        placeholder="500"
                                    />
                                    <div class="gizmo-field-help">
                                        {{ $t("ntpDispersionThresholdHelp") }}
                                    </div>
                                </div>
                            </template>

                            <!-- Json Query -->
                            <!-- For Json Query / SNMP -->
                            <div v-if="monitor.type === 'json-query' || monitor.type === 'snmp'" class="tw-my-3">
                                <div class="tw-my-2">
                                    <label for="jsonPath" class="gizmo-field-label tw-mb-0">
                                        {{ $t("Json Query Expression") }}
                                    </label>
                                    <i18n-t tag="div" class="gizmo-field-help tw-mb-2" keypath="jsonQueryDescription">
                                        <a href="https://jsonata.org/" target="_blank" rel="noopener noreferrer">
                                            jsonata.org
                                        </a>
                                        <a href="https://try.jsonata.org/" target="_blank" rel="noopener noreferrer">
                                            {{ $t("playground") }}
                                        </a>
                                    </i18n-t>
                                    <input
                                        id="jsonPath"
                                        v-model="monitor.jsonPath"
                                        type="text"
                                        class="gizmo-native-control"
                                        placeholder="$"
                                        required
                                    />
                                </div>

                                <div class="tw-flex tw-items-start">
                                    <div class="tw-me-2">
                                        <label for="json_path_operator" class="gizmo-field-label">{{ $t("Condition") }}</label>
                                        <select
                                            id="json_path_operator"
                                            v-model="monitor.jsonPathOperator"
                                            class="gizmo-native-control gizmo-native-select tw-me-3"
                                            required
                                        >
                                            <option value=">">&gt;</option>
                                            <option value=">=">&gt;=</option>
                                            <option value="<">&lt;</option>
                                            <option value="<=">&lt;=</option>
                                            <option value="!=">&#33;=</option>
                                            <option value="==">==</option>
                                            <option value="contains">contains</option>
                                        </select>
                                    </div>
                                    <div class="tw-flex-1">
                                        <label for="expectedValue" class="gizmo-field-label">{{ $t("Expected Value") }}</label>
                                        <input
                                            v-if="
                                                monitor.jsonPathOperator !== 'contains' &&
                                                monitor.jsonPathOperator !== '==' &&
                                                monitor.jsonPathOperator !== '!='
                                            "
                                            id="expectedValue"
                                            v-model="monitor.expectedValue"
                                            type="number"
                                            class="gizmo-native-control"
                                            required
                                            step=".01"
                                        />
                                        <input
                                            v-else
                                            id="expectedValue"
                                            v-model="monitor.expectedValue"
                                            type="text"
                                            class="gizmo-native-control"
                                            required
                                        />
                                    </div>
                                </div>
                            </div>

                            <!-- DNS Resolver Server -->
                            <!-- For DNS Type -->
                            <template v-if="monitor.type === 'dns'">
                                <div class="tw-my-3">
                                    <label for="dns_resolve_server" class="gizmo-field-label">
                                        {{ $t("Resolver Server(s)") }}
                                    </label>
                                    <input
                                        id="dns_resolve_server"
                                        v-model="monitor.dns_resolve_server"
                                        type="text"
                                        class="gizmo-native-control"
                                        required
                                    />
                                    <div class="gizmo-field-help">
                                        {{ $t("resolverserverDescription") }}
                                    </div>
                                </div>

                                <!-- Port -->
                                <div class="tw-my-3">
                                    <label for="port" class="gizmo-field-label">{{ $t("Port") }}</label>
                                    <input
                                        id="port"
                                        v-model="monitor.port"
                                        type="number"
                                        class="gizmo-native-control"
                                        required
                                        min="0"
                                        max="65535"
                                        step="1"
                                    />
                                    <div class="gizmo-field-help">
                                        {{ $t("dnsPortDescription") }}
                                    </div>
                                </div>

                                <div class="tw-my-3">
                                    <label for="dns_resolve_type" class="gizmo-field-label">
                                        {{ $t("Resource Record Type") }}
                                    </label>

                                    <!-- :allow-empty="false" is not working, set a default value instead https://github.com/shentao/vue-multiselect/issues/336   -->
                                    <VueMultiselect
                                        id="dns_resolve_type"
                                        v-model="monitor.dns_resolve_type"
                                        :options="dnsresolvetypeOptions"
                                        :multiple="false"
                                        :close-on-select="true"
                                        :clear-on-select="false"
                                        :preserve-search="false"
                                        :placeholder="$t('Pick a RR-Type...')"
                                        :preselect-first="false"
                                        :max-height="500"
                                        :taggable="false"
                                        data-testid="resolve-type-select"
                                    ></VueMultiselect>

                                    <div class="gizmo-field-help">
                                        {{ $t("rrtypeDescription") }}
                                    </div>
                                </div>
                            </template>

                            <!-- Docker Container Name / ID -->
                            <!-- For Docker Type -->
                            <div v-if="monitor.type === 'docker'" class="tw-my-3">
                                <label for="docker_container" class="gizmo-field-label">{{ $t("Container Name / ID") }}</label>
                                <input
                                    id="docker_container"
                                    v-model="monitor.docker_container"
                                    type="text"
                                    class="gizmo-native-control"
                                    required
                                />
                            </div>

                            <!-- Docker Host -->
                            <!-- For Docker Type -->
                            <div v-if="monitor.type === 'docker'" class="tw-my-3">
                                <div class="tw-mb-3">
                                    <label for="docker-host" class="gizmo-field-label">{{ $t("Docker Host") }}</label>
                                    <ActionSelect
                                        id="docker-host"
                                        v-model="monitor.docker_host"
                                        :action-aria-label="$t('openModalTo', $t('Setup Docker Host'))"
                                        :options="dockerHostOptionsList"
                                        :disabled="$root.dockerHostList == null || $root.dockerHostList.length === 0"
                                        :icon="'plus'"
                                        :action="() => $refs.dockerHostDialog.show()"
                                        :required="true"
                                    />
                                </div>
                            </div>

                            <!-- MQTT -->
                            <!-- For MQTT Type -->
                            <template v-if="monitor.type === 'mqtt'">
                                <div class="tw-my-3">
                                    <label for="mqttUsername" class="gizmo-field-label">MQTT {{ $t("Username") }}</label>
                                    <input
                                        id="mqttUsername"
                                        v-model="monitor.mqttUsername"
                                        type="text"
                                        class="gizmo-native-control"
                                    />
                                </div>

                                <div class="tw-my-3">
                                    <label for="mqttPassword" class="gizmo-field-label">MQTT {{ $t("Password") }}</label>
                                    <HiddenInput
                                        id="mqttPassword"
                                        v-model="monitor.mqttPassword"
                                        autocomplete="new-password"
                                    />
                                </div>

                                <div class="tw-my-3">
                                    <label for="mqttTopic" class="gizmo-field-label">MQTT {{ $t("Topic") }}</label>
                                    <input
                                        id="mqttTopic"
                                        v-model="monitor.mqttTopic"
                                        type="text"
                                        class="gizmo-native-control"
                                        required
                                    />
                                    <div class="gizmo-field-help">
                                        {{ $t("topicExplanation") }}
                                    </div>
                                </div>

                                <div class="tw-my-3">
                                    <label for="mqttWebsocketPath" class="gizmo-field-label">
                                        {{ $t("mqttWebSocketPath") }}
                                    </label>
                                    <input
                                        v-if="/(mqtts?|wss?):\/\/.+/.test(monitor.hostname)"
                                        id="mqttWebsocketPath"
                                        v-model="monitor.mqttWebsocketPath"
                                        type="text"
                                        class="gizmo-native-control"
                                    />
                                    <input v-else type="text" class="gizmo-native-control" disabled />
                                    <div class="gizmo-field-help">
                                        {{ $t("mqttWebsocketPathExplanation") }}
                                    </div>
                                </div>

                                <div class="tw-my-3">
                                    <label for="mqttCheckType" class="gizmo-field-label">MQTT {{ $t("Check Type") }}</label>
                                    <select
                                        id="mqttCheckType"
                                        v-model="monitor.mqttCheckType"
                                        class="gizmo-native-control gizmo-native-select"
                                        required
                                    >
                                        <option value="keyword">{{ $t("Keyword") }}</option>
                                        <option value="json-query">{{ $t("Json Query") }}</option>
                                    </select>
                                </div>

                                <div v-if="monitor.mqttCheckType === 'keyword'" class="tw-my-3">
                                    <label for="mqttSuccessKeyword" class="gizmo-field-label">
                                        MQTT {{ $t("successKeyword") }}
                                    </label>
                                    <input
                                        id="mqttSuccessKeyword"
                                        v-model="monitor.mqttSuccessMessage"
                                        type="text"
                                        class="gizmo-native-control"
                                    />
                                    <div class="gizmo-field-help">
                                        {{ $t("successKeywordExplanation") }}
                                    </div>
                                </div>

                                <!-- Json Query -->
                                <div v-if="monitor.mqttCheckType === 'json-query'" class="tw-my-3">
                                    <label for="jsonPath" class="gizmo-field-label">{{ $t("Json Query") }}</label>
                                    <input
                                        id="jsonPath"
                                        v-model="monitor.jsonPath"
                                        type="text"
                                        class="gizmo-native-control"
                                        required
                                    />

                                    <i18n-t tag="div" class="gizmo-field-help" keypath="jsonQueryDescription">
                                        <a href="https://jsonata.org/" target="_blank" rel="noopener noreferrer">
                                            jsonata.org
                                        </a>
                                        <a href="https://try.jsonata.org/" target="_blank" rel="noopener noreferrer">
                                            {{ $t("here") }}
                                        </a>
                                    </i18n-t>
                                    <br />

                                    <label for="expectedValue" class="gizmo-field-label">{{ $t("Expected Value") }}</label>
                                    <input
                                        id="expectedValue"
                                        v-model="monitor.expectedValue"
                                        type="text"
                                        class="gizmo-native-control"
                                        required
                                    />
                                </div>
                            </template>

                            <template v-if="monitor.type === 'radius'">
                                <div class="tw-my-3">
                                    <label for="radius_username" class="gizmo-field-label">Radius {{ $t("Username") }}</label>
                                    <input
                                        id="radius_username"
                                        v-model="monitor.radiusUsername"
                                        type="text"
                                        class="gizmo-native-control"
                                        required
                                    />
                                </div>

                                <div class="tw-my-3">
                                    <label for="radius_password" class="gizmo-field-label">Radius {{ $t("Password") }}</label>
                                    <HiddenInput
                                        id="radius_password"
                                        v-model="monitor.radiusPassword"
                                        autocomplete="new-password"
                                        :required="true"
                                    />
                                </div>

                                <div class="tw-my-3">
                                    <label for="radius_secret" class="gizmo-field-label">{{ $t("RadiusSecret") }}</label>
                                    <HiddenInput
                                        id="radius_secret"
                                        v-model="monitor.radiusSecret"
                                        autocomplete="new-password"
                                        :required="true"
                                    />
                                    <div class="gizmo-field-help">{{ $t("RadiusSecretDescription") }}</div>
                                </div>

                                <div class="tw-my-3">
                                    <label for="radius_called_station_id" class="gizmo-field-label">
                                        {{ $t("RadiusCalledStationId") }}
                                    </label>
                                    <input
                                        id="radius_called_station_id"
                                        v-model="monitor.radiusCalledStationId"
                                        type="text"
                                        class="gizmo-native-control"
                                        required
                                    />
                                    <div class="gizmo-field-help">{{ $t("RadiusCalledStationIdDescription") }}</div>
                                </div>

                                <div class="tw-my-3">
                                    <label for="radius_calling_station_id" class="gizmo-field-label">
                                        {{ $t("RadiusCallingStationId") }}
                                    </label>
                                    <input
                                        id="radius_calling_station_id"
                                        v-model="monitor.radiusCallingStationId"
                                        type="text"
                                        class="gizmo-native-control"
                                        required
                                    />
                                    <div class="gizmo-field-help">{{ $t("RadiusCallingStationIdDescription") }}</div>
                                </div>
                            </template>

                            <!-- SQL Server / PostgreSQL / MySQL / Oracle / Redis / MongoDB -->
                            <template
                                v-if="
                                    monitor.type === 'sqlserver' ||
                                    monitor.type === 'postgres' ||
                                    monitor.type === 'mysql' ||
                                    monitor.type === 'oracledb' ||
                                    monitor.type === 'redis' ||
                                    monitor.type === 'mongodb'
                                "
                            >
                                <div class="tw-my-3">
                                    <label for="connectionString" class="gizmo-field-label">
                                        {{ $t("Connection String") }}
                                    </label>
                                    <input
                                        id="connectionString"
                                        v-model="monitor.databaseConnectionString"
                                        type="text"
                                        class="gizmo-native-control"
                                        required
                                    />
                                </div>
                            </template>

                            <template v-if="monitor.type === 'oracledb'">
                                <div class="tw-my-3">
                                    <label for="oracledb-user" class="gizmo-field-label">{{ $t("Username") }}</label>
                                    <input
                                        id="oracledb-user"
                                        v-model="monitor.basic_auth_user"
                                        type="text"
                                        class="gizmo-native-control"
                                        required
                                    />
                                </div>

                                <div class="tw-my-3">
                                    <label for="oracledb-pass" class="gizmo-field-label">{{ $t("Password") }}</label>
                                    <HiddenInput
                                        id="oracledb-pass"
                                        v-model="monitor.basic_auth_pass"
                                        autocomplete="new-password"
                                        :required="true"
                                    />
                                </div>
                            </template>

                            <template v-if="monitor.type === 'system-service'">
                                <div class="tw-my-3">
                                    <label for="system-service-name" class="gizmo-field-label">
                                        {{ $t("systemServiceName") }}
                                    </label>
                                    <input
                                        id="system-service-name"
                                        v-model="monitor.system_service_name"
                                        type="text"
                                        class="gizmo-native-control"
                                        required
                                        :placeholder="$root.info.runtime.platform === 'win32' ? 'Dnscache' : 'nginx'"
                                    />

                                    <div class="gizmo-field-help">
                                        <template v-if="$root.info.runtime.platform === 'linux'">
                                            {{
                                                $t("systemServiceDescriptionLinux", {
                                                    service_name: monitor.system_service_name || "nginx",
                                                })
                                            }}
                                        </template>
                                        <template v-else-if="$root.info.runtime.platform === 'win32'">
                                            {{
                                                $t("systemServiceDescriptionWindows", {
                                                    service_name: monitor.system_service_name || "Dnscache",
                                                })
                                            }}
                                        </template>
                                        <template v-else>
                                            {{
                                                $t("systemServiceDescription", {
                                                    service_name: monitor.system_service_name || "nginx",
                                                })
                                            }}
                                        </template>

                                        <template
                                            v-if="
                                                !monitor.system_service_name ||
                                                /^[a-zA-Z0-9_\-\.\@\ ]+$/.test(monitor.system_service_name)
                                            "
                                        >
                                            <div v-if="$root.info.runtime.platform === 'linux'" class="tw-mt-2">
                                                <div>
                                                    <i18n-t keypath="systemServiceCommandHint" tag="span">
                                                        <template #command>
                                                            <code>
                                                                systemctl is-active
                                                                {{ monitor.system_service_name || "nginx" }}
                                                            </code>
                                                        </template>
                                                    </i18n-t>
                                                </div>
                                                <div class="tw-text-content-muted tw-text-sm">
                                                    {{ $t("systemServiceExpectedOutput", ["active"]) }}
                                                </div>
                                            </div>
                                            <div v-else-if="$root.info.runtime.platform === 'win32'" class="tw-mt-2">
                                                <div>
                                                    <i18n-t keypath="systemServiceCommandHint" tag="span">
                                                        <template #command>
                                                            <code>
                                                                (Get-Service -Name '{{
                                                                    (
                                                                        monitor.system_service_name || "Dnscache"
                                                                    ).replaceAll("'", "''")
                                                                }}').Status
                                                            </code>
                                                        </template>
                                                    </i18n-t>
                                                </div>
                                                <div class="tw-text-content-muted tw-text-sm">
                                                    {{ $t("systemServiceExpectedOutput", ["Running"]) }}
                                                </div>
                                            </div>
                                        </template>
                                    </div>
                                </div>
                            </template>

                            <template v-if="monitor.type === 'pm2'">
                                <div class="tw-my-3">
                                    <div class="tw-flex tw-justify-between tw-items-center">
                                        <label for="pm2-process-name" class="gizmo-field-label tw-mb-0">
                                            {{ $t("PM2 Process") }}
                                        </label>
                                        <button
                                            class="gizmo-native-button gizmo-native-button--secondary gizmo-native-button--sm"
                                            type="button"
                                            :disabled="pm2ProcessLoading"
                                            @click="loadPM2ProcessList"
                                        >
                                            {{ pm2ProcessLoading ? $t("Loading...") : $t("Refresh") }}
                                        </button>
                                    </div>
                                    <select
                                        v-if="pm2ProcessOptions.length > 0"
                                        id="pm2-process-name"
                                        v-model="monitor.system_service_name"
                                        class="gizmo-native-control gizmo-native-select tw-mt-2"
                                        required
                                    >
                                        <option disabled value="">{{ $t("Select PM2 process") }}</option>
                                        <!-- Save the PM2 name because PM2 can reassign numeric IDs after delete/recreate. -->
                                        <option
                                            v-for="item in pm2ProcessOptions"
                                            :key="`${item.name}-${item.id}`"
                                            :value="item.name"
                                        >
                                            {{ item.name }} (#{{ item.id }}) - {{ item.status }}
                                        </option>
                                    </select>
                                    <input
                                        v-else
                                        id="pm2-process-name"
                                        v-model="monitor.system_service_name"
                                        type="text"
                                        class="gizmo-native-control tw-mt-2"
                                        placeholder="api"
                                        required
                                    />
                                    <div v-if="pm2ProcessError" class="tw-text-status-down-fg tw-text-sm tw-mt-2">
                                        {{ pm2ProcessError }}
                                    </div>

                                    <div class="gizmo-field-help">
                                        {{
                                            $t("pm2Description", {
                                                service_name: monitor.system_service_name || "api",
                                            })
                                        }}
                                        <div class="tw-mt-2">
                                            <i18n-t keypath="systemServiceCommandHint" tag="span">
                                                <template #command>
                                                    <code>pm2 jlist</code>
                                                </template>
                                            </i18n-t>
                                        </div>
                                        <div class="tw-text-content-muted tw-text-sm">
                                            {{ $t("pm2ExpectedStates") }}
                                        </div>
                                    </div>
                                </div>
                            </template>

                            <template v-if="monitor.type === 'mysql'">
                                <div class="tw-my-3">
                                    <label for="mysql-password" class="gizmo-field-label">{{ $t("Password") }}</label>
                                    <!-- TODO: Rename monitor.radiusPassword to monitor.password for general use -->
                                    <HiddenInput
                                        id="mysql-password"
                                        v-model="monitor.radiusPassword"
                                        autocomplete="off"
                                    ></HiddenInput>
                                </div>
                            </template>

                            <!-- SQL Server / PostgreSQL / MySQL / Oracle -->
                            <template
                                v-if="
                                    monitor.type === 'sqlserver' ||
                                    monitor.type === 'postgres' ||
                                    monitor.type === 'mysql' ||
                                    monitor.type === 'oracledb'
                                "
                            >
                                <div class="tw-my-3">
                                    <label for="sqlQuery" class="gizmo-field-label">{{ $t("Query") }}</label>
                                    <textarea
                                        id="sqlQuery"
                                        v-model="monitor.databaseQuery"
                                        class="gizmo-native-control"
                                        :placeholder="
                                            $t('Example:', [
                                                monitor.type === 'oracledb' ? 'SELECT 1 FROM DUAL' : 'SELECT 1',
                                            ])
                                        "
                                    ></textarea>
                                </div>
                            </template>

                            <!-- MongoDB -->
                            <template v-if="monitor.type === 'mongodb'">
                                <div class="tw-my-3">
                                    <label for="mongodbCommand" class="gizmo-field-label">{{ $t("Command") }}</label>
                                    <textarea
                                        id="mongodbCommand"
                                        v-model="monitor.databaseQuery"
                                        class="gizmo-native-control"
                                        :placeholder="$t('Example:', ['{ &quot;ping&quot;: 1 }'])"
                                    ></textarea>
                                    <i18n-t tag="div" class="gizmo-field-help" keypath="mongodbCommandDescription">
                                        <template #documentation>
                                            <a
                                                href="https://www.mongodb.com/docs/manual/reference/command/"
                                                target="_blank"
                                                rel="noopener noreferrer"
                                            >
                                                {{ $t("documentationOf", ["MongoDB"]) }}
                                            </a>
                                        </template>
                                    </i18n-t>
                                </div>
                                <div class="tw-my-3">
                                    <label for="jsonPath" class="gizmo-field-label">{{ $t("Json Query") }}</label>
                                    <input id="jsonPath" v-model="monitor.jsonPath" type="text" class="gizmo-native-control" />

                                    <i18n-t tag="div" class="gizmo-field-help" keypath="jsonQueryDescription">
                                        <a href="https://jsonata.org/" target="_blank" rel="noopener noreferrer">
                                            jsonata.org
                                        </a>
                                        <a href="https://try.jsonata.org/" target="_blank" rel="noopener noreferrer">
                                            {{ $t("here") }}
                                        </a>
                                    </i18n-t>
                                </div>
                                <div class="tw-my-3">
                                    <label for="expectedValue" class="gizmo-field-label">{{ $t("Expected Value") }}</label>
                                    <input
                                        id="expectedValue"
                                        v-model="monitor.expectedValue"
                                        type="text"
                                        class="gizmo-native-control"
                                    />
                                </div>
                            </template>

                            <!-- Conditions -->
                            <EditMonitorConditions
                                v-if="supportsConditions && conditionVariables.length > 0"
                                v-model="monitor.conditions"
                                :condition-variables="conditionVariables"
                                class="tw-my-3"
                            />

                            <!-- Interval -->
                            <h2 class="editor-section-title" tabindex="-1">{{ $t("monitorSchedule") }}</h2>
                            <div class="tw-my-3">
                                <label for="interval" class="gizmo-field-label">
                                    {{ $t("Heartbeat Interval") }} ({{ $t("checkEverySecond", [monitor.interval]) }})
                                </label>
                                <input
                                    id="interval"
                                    v-model="monitor.interval"
                                    type="number"
                                    class="gizmo-native-control"
                                    required
                                    :min="minInterval"
                                    step="1"
                                    @focus="lowIntervalConfirmation.editedValue = true"
                                    @blur="finishUpdateInterval"
                                />

                                <div class="gizmo-field-help">
                                    {{ monitor.humanReadableInterval }}
                                </div>

                                <div v-if="monitor.interval < 20" class="gizmo-field-help">
                                    {{ $t("minimumIntervalWarning") }}
                                </div>
                            </div>

                            <div class="tw-my-3">
                                <label for="maxRetries" class="gizmo-field-label">{{ $t("Retries") }}</label>
                                <input
                                    id="maxRetries"
                                    v-model="monitor.maxretries"
                                    type="number"
                                    class="gizmo-native-control"
                                    required
                                    min="0"
                                    step="1"
                                />
                                <div class="gizmo-field-help">
                                    {{ $t("retriesDescription") }}
                                </div>
                            </div>

                            <div v-if="monitor.maxretries" class="tw-my-3">
                                <label for="retry-interval" class="gizmo-field-label">
                                    {{ $t("Heartbeat Retry Interval") }}
                                    <span>({{ $t("retryCheckEverySecond", [monitor.retryInterval]) }})</span>
                                </label>
                                <input
                                    id="retry-interval"
                                    v-model="monitor.retryInterval"
                                    type="number"
                                    class="gizmo-native-control"
                                    required
                                    :min="minInterval"
                                    step="1"
                                    @focus="lowIntervalConfirmation.editedValue = true"
                                />
                                <div v-if="monitor.retryInterval < 20" class="gizmo-field-help">
                                    {{ $t("minimumIntervalWarning") }}
                                </div>
                            </div>

                            <!-- Retry only on status code failure: JSON Query only -->
                            <div v-if="monitor.type === 'json-query' && monitor.maxretries > 0" class="tw-my-3">
                                <div class="gizmo-native-check">
                                    <input
                                        id="retry-only-on-status-code-failure"
                                        v-model="monitor.retryOnlyOnStatusCodeFailure"
                                        type="checkbox"
                                        class="gizmo-native-check__input"
                                    />
                                    <label for="retry-only-on-status-code-failure" class="gizmo-native-check__label">
                                        {{ $t("Only retry if status code check fails") }}
                                    </label>
                                </div>
                                <div class="gizmo-field-help">
                                    {{ $t("retryOnlyOnStatusCodeFailureDescription") }}
                                </div>
                            </div>

                            <!-- Timeout: HTTP / JSON query / Keyword / Ping / RabbitMQ / SNMP / Websocket Upgrade only -->
                            <div
                                v-if="
                                    monitor.type === 'http' ||
                                    monitor.type === 'json-query' ||
                                    monitor.type === 'keyword' ||
                                    monitor.type === 'ping' ||
                                    monitor.type === 'rabbitmq' ||
                                    monitor.type === 'snmp' ||
                                    monitor.type === 'websocket-upgrade' ||
                                    monitor.type === 'kafka-producer' ||
                                    monitor.type === 'llm'
                                "
                                class="tw-my-3"
                            >
                                <label for="timeout" class="gizmo-field-label">
                                    {{
                                        monitor.type === "ping"
                                            ? $t("pingGlobalTimeoutLabel")
                                            : monitor.type === "kafka-producer"
                                              ? $t("Connection Timeout")
                                              : $t("Request Timeout")
                                    }}
                                    <span v-if="monitor.type !== 'ping'">
                                        ({{ $t("timeoutAfter", [monitor.timeout || clampTimeout(monitor.interval)]) }})
                                    </span>
                                </label>
                                <input
                                    id="timeout"
                                    v-model="monitor.timeout"
                                    data-testid="timeout-input"
                                    type="number"
                                    class="gizmo-native-control"
                                    :min="timeoutMin"
                                    :max="timeoutMax"
                                    :step="timeoutStep"
                                    required
                                />
                                <div v-if="monitor.type === 'ping'" class="gizmo-field-help">
                                    {{ $t("pingGlobalTimeoutDescription") }}
                                </div>
                            </div>

                            <div class="tw-my-3">
                                <label for="resend-interval" class="gizmo-field-label">
                                    {{ $t("Resend Notification if Down X times consecutively") }}
                                    <span v-if="monitor.resendInterval > 0">
                                        ({{ $t("resendEveryXTimes", [monitor.resendInterval]) }})
                                    </span>
                                    <span v-else>({{ $t("resendDisabled") }})</span>
                                </label>
                                <input
                                    id="resend-interval"
                                    v-model="monitor.resendInterval"
                                    type="number"
                                    class="gizmo-native-control"
                                    required
                                    min="0"
                                    step="1"
                                />
                            </div>

                            <h2 v-if="monitor.type !== 'push'" class="editor-section-title" tabindex="-1">{{ $t("Advanced") }}</h2>

                            <div
                                v-if="
                                    monitor.type === 'http' ||
                                    monitor.type === 'keyword' ||
                                    monitor.type === 'json-query' ||
                                    (monitor.type === 'port' &&
                                        ['starttls', 'secure'].includes(monitor.smtpSecurity)) ||
                                    (monitor.type === 'globalping' && monitor.subtype === 'http')
                                "
                                class="tw-my-3 gizmo-native-check"
                                :title="monitor.ignoreTls ? $t('ignoredTLSError') : ''"
                            >
                                <input
                                    id="expiry-notification"
                                    v-model="monitor.expiryNotification"
                                    class="gizmo-native-check__input"
                                    type="checkbox"
                                    :disabled="monitor.ignoreTls"
                                />
                                <label class="gizmo-native-check__label" for="expiry-notification">
                                    {{ $t("Certificate Expiry Notification") }}
                                </label>
                                <div class="gizmo-field-help">
                                    {{ $t("certificateExpiryNotificationHelp") }}
                                </div>
                            </div>

                            <!-- Screenshot Delay - Real Browser only -->
                            <div v-if="monitor.type === 'real-browser'" class="tw-my-3">
                                <label for="screenshot-delay" class="gizmo-field-label">
                                    {{
                                        $t("Screenshot Delay", {
                                            milliseconds: $t("milliseconds", monitor.screenshot_delay),
                                        })
                                    }}
                                </label>
                                <input
                                    id="screenshot-delay"
                                    v-model="monitor.screenshot_delay"
                                    type="number"
                                    class="gizmo-native-control"
                                    min="0"
                                    :max="Math.floor(monitor.interval * 1000 * 0.5)"
                                    step="100"
                                />
                                <div class="gizmo-field-help">
                                    {{
                                        $t("screenshotDelayDescription", {
                                            maxValueMs: Math.floor(monitor.interval * 1000 * 0.5),
                                        })
                                    }}
                                </div>
                                <div v-if="monitor.screenshot_delay" class="gizmo-field-help tw-text-status-degraded-fg">
                                    {{ $t("screenshotDelayWarning") }}
                                </div>
                            </div>

                            <div v-if="showDomainExpiryNotification" class="tw-my-3 gizmo-native-check">
                                <input
                                    id="domain-expiry-notification"
                                    v-model="monitor.domainExpiryNotification"
                                    class="gizmo-native-check__input"
                                    type="checkbox"
                                />
                                <label class="gizmo-native-check__label" for="domain-expiry-notification">
                                    {{ $t("labelDomainNameExpiryNotification") }}
                                </label>
                                <div class="gizmo-field-help">
                                    {{ $t("domainExpiryNotificationHelp") }}
                                </div>
                                <div
                                    v-if="monitor.domainExpiryNotification && domainExpiryUnsupportedReason"
                                    class="gizmo-field-help"
                                >
                                    {{ domainExpiryUnsupportedReason }}
                                </div>
                            </div>
                            <div v-if="monitor.type === 'websocket-upgrade'" class="tw-my-3 gizmo-native-check">
                                <input
                                    id="wsIgnoreSecWebsocketAcceptHeader"
                                    v-model="monitor.wsIgnoreSecWebsocketAcceptHeader"
                                    class="gizmo-native-check__input"
                                    type="checkbox"
                                />
                                <i18n-t
                                    tag="label"
                                    keypath="Ignore Sec-WebSocket-Accept header"
                                    class="gizmo-native-check__label"
                                    for="wsIgnoreSecWebsocketAcceptHeader"
                                >
                                    <code>Sec-Websocket-Accept</code>
                                </i18n-t>
                                <div class="gizmo-field-help">
                                    {{ $t("ignoreSecWebsocketAcceptHeaderDescription") }}
                                </div>
                            </div>

                            <div
                                v-if="
                                    monitor.type === 'http' ||
                                    monitor.type === 'keyword' ||
                                    monitor.type === 'json-query' ||
                                    monitor.type === 'redis' ||
                                    (monitor.type === 'globalping' && monitor.subtype === 'http')
                                "
                                class="tw-my-3 gizmo-native-check"
                            >
                                <input
                                    id="ignore-tls"
                                    v-model="monitor.ignoreTls"
                                    class="gizmo-native-check__input"
                                    type="checkbox"
                                    value=""
                                />
                                <label class="gizmo-native-check__label" for="ignore-tls">
                                    {{ monitor.type === "redis" ? $t("ignoreTLSErrorGeneral") : $t("ignoreTLSError") }}
                                </label>
                            </div>

                            <div
                                v-if="
                                    monitor.type === 'http' ||
                                    monitor.type === 'keyword' ||
                                    monitor.type === 'json-query' ||
                                    (monitor.type === 'globalping' && monitor.subtype === 'http')
                                "
                                class="tw-my-3 gizmo-native-check"
                            >
                                <input
                                    id="cache-bust"
                                    v-model="monitor.cacheBust"
                                    class="gizmo-native-check__input"
                                    type="checkbox"
                                    value=""
                                />
                                <label class="gizmo-native-check__label" for="cache-bust">
                                    <i18n-t
                                        tag="label"
                                        keypath="cacheBusterParam"
                                        class="gizmo-native-check__label"
                                        for="cache-bust"
                                    >
                                        <code>uptime_gizmo_cachebuster</code>
                                    </i18n-t>
                                </label>
                                <div class="gizmo-field-help">
                                    {{ $t("cacheBusterParamDescription") }}
                                </div>
                            </div>

                            <div class="tw-my-3 gizmo-native-check">
                                <input
                                    id="upside-down"
                                    v-model="monitor.upsideDown"
                                    class="gizmo-native-check__input"
                                    type="checkbox"
                                />
                                <label class="gizmo-native-check__label" for="upside-down">
                                    {{ $t("Upside Down Mode") }}
                                </label>
                                <div class="gizmo-field-help">
                                    {{ $t("upsideDownModeDescription") }}
                                </div>
                            </div>

                            <div v-if="monitor.type === 'gamedig'" class="tw-my-3 gizmo-native-check">
                                <input
                                    id="gamedig-guess-port"
                                    v-model="monitor.gamedigGivenPortOnly"
                                    :true-value="false"
                                    :false-value="true"
                                    class="gizmo-native-check__input"
                                    type="checkbox"
                                />
                                <label class="gizmo-native-check__label" for="gamedig-guess-port">
                                    {{ $t("gamedigGuessPort") }}
                                </label>
                                <div class="gizmo-field-help">
                                    {{ $t("gamedigGuessPortDescription") }}
                                </div>
                            </div>

                            <!-- Max Packets / Count -->
                            <div
                                v-if="
                                    monitor.type === 'ping' ||
                                    (monitor.type === 'globalping' && monitor.subtype === 'ping')
                                "
                                class="tw-my-3"
                            >
                                <label for="ping-count" class="gizmo-field-label">{{ $t("pingCountLabel") }}</label>
                                <input
                                    id="ping-count"
                                    v-model="monitor.ping_count"
                                    type="number"
                                    class="gizmo-native-control"
                                    required
                                    min="1"
                                    max="100"
                                    step="1"
                                />
                                <div class="gizmo-field-help">
                                    {{ $t("pingCountDescription") }}
                                </div>
                            </div>

                            <!-- Numeric Output -->
                            <div v-if="monitor.type === 'ping'" class="tw-my-3 gizmo-native-check">
                                <input
                                    id="ping_numeric"
                                    v-model="monitor.ping_numeric"
                                    type="checkbox"
                                    class="gizmo-native-check__input"
                                    :checked="monitor.ping_numeric"
                                />
                                <label class="gizmo-native-check__label" for="ping_numeric">
                                    {{ $t("pingNumericLabel") }}
                                </label>
                                <div class="gizmo-field-help">
                                    {{ $t("pingNumericDescription") }}
                                </div>
                            </div>

                            <!-- Packet size -->
                            <div v-if="monitor.type === 'ping'" class="tw-my-3">
                                <label for="packet-size" class="gizmo-field-label">{{ $t("Packet Size") }}</label>
                                <input
                                    id="packet-size"
                                    v-model="monitor.packetSize"
                                    type="number"
                                    class="gizmo-native-control"
                                    required
                                    min="1"
                                    :max="65500"
                                    step="1"
                                />
                                <div
                                    v-if="$root.info.runtime.platform === 'linux' && monitor.packetSize < 16"
                                    class="gizmo-field-help tw-text-status-degraded-fg"
                                >
                                    {{ $t("pingPacketSizeWarning") }}
                                </div>
                            </div>

                            <!-- per-request timeout -->
                            <div v-if="monitor.type === 'ping'" class="tw-my-3">
                                <label for="ping_per_request_timeout" class="gizmo-field-label">
                                    {{ $t("pingPerRequestTimeoutLabel") }}
                                </label>
                                <input
                                    id="ping_per_request_timeout"
                                    v-model="monitor.ping_per_request_timeout"
                                    type="number"
                                    class="gizmo-native-control"
                                    required
                                    min="0"
                                    max="300"
                                    step="1"
                                />
                                <div class="gizmo-field-help">
                                    {{ $t("pingPerRequestTimeoutDescription") }}
                                </div>
                            </div>

                            <!-- Websocket Upgrade only -->
                            <template v-if="monitor.type === 'websocket-upgrade'">
                                <div class="tw-my-3">
                                    <label for="acceptedStatusCodes" class="gizmo-field-label">
                                        {{ $t("Accepted Status Codes") }}
                                    </label>

                                    <VueMultiselect
                                        id="acceptedStatusCodes"
                                        v-model="monitor.accepted_statuscodes"
                                        :options="acceptedWebsocketCodeOptions"
                                        :multiple="true"
                                        :close-on-select="false"
                                        :clear-on-select="false"
                                        :preserve-search="true"
                                        :placeholder="$t('Pick Accepted Status Codes...')"
                                        :preselect-first="false"
                                        :max-height="600"
                                        :taggable="true"
                                    ></VueMultiselect>

                                    <div class="gizmo-field-help">
                                        {{ $t("acceptedStatusCodesDescription") }}
                                    </div>
                                    <i18n-t tag="div" class="gizmo-field-help" keypath="wsCodeDescription">
                                        <template #rfc6455>
                                            <a
                                                href="https://datatracker.ietf.org/doc/html/rfc6455#section-7.4"
                                                target="_blank"
                                                rel="noopener noreferrer"
                                            >
                                                RFC 6455
                                            </a>
                                        </template>
                                    </i18n-t>
                                </div>
                            </template>

                            <!-- HTTP / Keyword only -->
                            <template
                                v-if="
                                    monitor.type === 'http' ||
                                    monitor.type === 'keyword' ||
                                    monitor.type === 'json-query' ||
                                    monitor.type === 'grpc-keyword'
                                "
                            >
                                <div class="tw-my-3">
                                    <label for="maxRedirects" class="gizmo-field-label">{{ $t("Max. Redirects") }}</label>
                                    <input
                                        id="maxRedirects"
                                        v-model="monitor.maxredirects"
                                        type="number"
                                        class="gizmo-native-control"
                                        required
                                        min="0"
                                        step="1"
                                    />
                                    <div class="gizmo-field-help">
                                        {{ $t("maxRedirectDescription") }}
                                    </div>
                                </div>

                                <div
                                    v-if="
                                        monitor.type === 'http' ||
                                        monitor.type === 'keyword' ||
                                        monitor.type === 'json-query'
                                    "
                                    class="tw-my-3"
                                >
                                    <div class="gizmo-native-check">
                                        <input
                                            id="saveErrorResponse"
                                            v-model="monitor.saveErrorResponse"
                                            class="gizmo-native-check__input"
                                            type="checkbox"
                                        />
                                        <label class="gizmo-native-check__label" for="saveErrorResponse">
                                            {{ $t("saveErrorResponseForNotifications") }}
                                        </label>
                                    </div>
                                    <i18n-t keypath="saveResponseDescription" tag="div" class="gizmo-field-help">
                                        <template #templateVariable>
                                            <code>heartbeatJSON.response</code>
                                        </template>
                                    </i18n-t>
                                </div>

                                <div
                                    v-if="
                                        (monitor.type === 'http' ||
                                            monitor.type === 'keyword' ||
                                            monitor.type === 'json-query') &&
                                        monitor.saveErrorResponse
                                    "
                                    class="tw-my-3"
                                >
                                    <div class="gizmo-native-check">
                                        <input
                                            id="saveResponse"
                                            v-model="monitor.saveResponse"
                                            class="gizmo-native-check__input"
                                            type="checkbox"
                                        />
                                        <label class="gizmo-native-check__label" for="saveResponse">
                                            {{ $t("saveResponseForNotifications") }}
                                        </label>
                                    </div>
                                    <i18n-t keypath="saveResponseDescription" tag="div" class="gizmo-field-help">
                                        <template #templateVariable>
                                            <code>heartbeatJSON.response</code>
                                        </template>
                                    </i18n-t>
                                </div>

                                <div
                                    v-if="
                                        (monitor.type === 'http' ||
                                            monitor.type === 'keyword' ||
                                            monitor.type === 'json-query') &&
                                        (monitor.saveResponse || monitor.saveErrorResponse)
                                    "
                                    class="tw-my-3"
                                >
                                    <label for="responseMaxLength" class="gizmo-field-label">
                                        {{ $t("responseMaxLength") }}
                                    </label>
                                    <input
                                        id="responseMaxLength"
                                        v-model="monitor.responseMaxLength"
                                        type="number"
                                        class="gizmo-native-control"
                                        required
                                        min="0"
                                        step="1"
                                    />
                                    <div class="gizmo-field-help">
                                        {{ $t("responseMaxLengthDescription") }}
                                    </div>
                                </div>

                                <div class="tw-my-3">
                                    <label for="acceptedStatusCodes" class="gizmo-field-label">
                                        {{ $t("Accepted Status Codes") }}
                                    </label>

                                    <VueMultiselect
                                        id="acceptedStatusCodes"
                                        v-model="monitor.accepted_statuscodes"
                                        :options="acceptedStatusCodeOptions"
                                        :multiple="true"
                                        :close-on-select="false"
                                        :clear-on-select="false"
                                        :preserve-search="true"
                                        :placeholder="$t('Pick Accepted Status Codes...')"
                                        :preselect-first="false"
                                        :max-height="600"
                                        :taggable="true"
                                    ></VueMultiselect>

                                    <div class="gizmo-field-help">
                                        {{ $t("acceptedStatusCodesDescription") }}
                                    </div>
                                </div>

                                <div class="tw-my-3">
                                    <label for="ipFamily" class="gizmo-field-label">{{ $t("Ip Family") }}</label>
                                    <select id="ipFamily" v-model="monitor.ipFamily" class="gizmo-native-control gizmo-native-select">
                                        <option :value="null">{{ $t("auto-select") }}</option>
                                        <option value="ipv4">IPv4</option>
                                        <option value="ipv6">IPv6</option>
                                    </select>
                                    <i18n-t
                                        v-if="monitor.ipFamily == null"
                                        keypath="ipFamilyDescriptionAutoSelect"
                                        tag="div"
                                        class="gizmo-field-help"
                                    >
                                        <template #happyEyeballs>
                                            <a href="https://en.wikipedia.org/wiki/Happy_Eyeballs" target="_blank">
                                                {{ $t("Happy Eyeballs algorithm") }}
                                            </a>
                                        </template>
                                    </i18n-t>
                                </div>
                            </template>

                            <!-- Globalping Accepted Status Codes -->
                            <div v-if="monitor.type === 'globalping' && monitor.subtype === 'http'" class="tw-my-3">
                                <label for="acceptedStatusCodes" class="gizmo-field-label">
                                    {{ $t("Accepted Status Codes") }}
                                </label>

                                <VueMultiselect
                                    id="acceptedStatusCodes"
                                    v-model="monitor.accepted_statuscodes"
                                    :options="acceptedStatusCodeOptions"
                                    :multiple="true"
                                    :close-on-select="false"
                                    :clear-on-select="false"
                                    :preserve-search="true"
                                    :placeholder="$t('Pick Accepted Status Codes...')"
                                    :preselect-first="false"
                                    :max-height="600"
                                    :taggable="true"
                                ></VueMultiselect>

                                <div class="gizmo-field-help">
                                    {{ $t("acceptedStatusCodesDescription") }}
                                </div>
                            </div>

                            <!-- Parent Monitor -->
                            <div class="tw-my-3">
                                <label for="monitorGroupSelector" class="gizmo-field-label">{{ $t("Monitor Group") }}</label>
                                <ActionSelect
                                    id="monitorGroupSelector"
                                    v-model="monitor.parent"
                                    :action-aria-label="$t('openModalTo', 'setup a new monitor group')"
                                    :options="parentMonitorOptionsList"
                                    :disabled="sortedGroupMonitorList.length === 0 && draftGroupName == null"
                                    :icon="'plus'"
                                    :action="() => $refs.createGroupDialog.show()"
                                />
                            </div>

                            <!-- Description -->
                            <div class="tw-my-3">
                                <label for="description" class="gizmo-field-label">{{ $t("Description") }}</label>
                                <input
                                    id="description"
                                    v-model="monitor.description"
                                    type="text"
                                    class="gizmo-native-control"
                                />
                                <div class="gizmo-field-help">{{ $t("descriptionHelpText") }}</div>
                            </div>

                            <h2 class="editor-section-title" tabindex="-1">{{ $t("Tags") }}</h2>
                            <div class="tw-my-3">
                                <tags-manager ref="tagsManager" :pre-selected-tags="monitor.tags"></tags-manager>
                            </div>
                        </div>

                        <div class="gizmo-workspace-panel monitor-editor-column">
                            <!-- Notifications -->
                            <h2 class="editor-section-title" tabindex="-1">{{ $t("Notifications") }}</h2>
                            <p v-if="$root.notificationList.length === 0" class="editor-hint">
                                {{ $t("Not available, please setup.") }}
                            </p>

                            <div
                                v-for="notification in $root.notificationList"
                                :key="notification.id"
                                class="gizmo-native-check gizmo-native-switch tw-my-3"
                            >
                                <input
                                    :id="'notification' + notification.id"
                                    v-model="monitor.notificationIDList[notification.id]"
                                    class="gizmo-native-check__input"
                                    type="checkbox"
                                />

                                <label class="gizmo-native-check__label" :for="'notification' + notification.id">
                                    {{ notification.name }}
                                    <a href="#" @click="$refs.notificationDialog.show(notification.id)">
                                        {{ $t("Edit") }}
                                    </a>
                                </label>

                                <span v-if="notification.isDefault == true" class="gizmo-inline-badge tw-ms-2">
                                    {{ $t("Default") }}
                                </span>
                            </div>

                            <GizmoButton variant="secondary" @click="$refs.notificationDialog.show()">
                                <font-awesome-icon icon="plus" />
                                {{ $t("Setup Notification") }}
                            </GizmoButton>

                            <!-- WebSocket Authentication -->
                            <template v-if="monitor.type === 'websocket-upgrade'">
                                <h2 class="editor-section-title" tabindex="-1">{{ $t("Authentication") }}</h2>

                                <!-- Auth Method -->
                                <div class="tw-my-3">
                                    <label for="ws-auth-method" class="gizmo-field-label">{{ $t("Method") }}</label>
                                    <select id="ws-auth-method" v-model="monitor.authMethod" class="gizmo-native-control gizmo-native-select">
                                        <option :value="null">
                                            {{ $t("None") }}
                                        </option>
                                        <option value="basic">
                                            {{ $t("HTTP Basic Auth") }}
                                        </option>
                                        <option value="bearer">
                                            {{ $t("Bearer Token") }}
                                        </option>
                                        <option value="oauth2-cc">
                                            {{ $t("OAuth2: Client Credentials") }}
                                        </option>
                                        <option value="mtls">mTLS</option>
                                    </select>
                                </div>

                                <template v-if="monitor.authMethod === 'basic'">
                                    <div class="tw-my-3">
                                        <label for="ws-basicauth-user" class="gizmo-field-label">{{ $t("Username") }}</label>
                                        <input
                                            id="ws-basicauth-user"
                                            v-model="monitor.basic_auth_user"
                                            type="text"
                                            class="gizmo-native-control"
                                            :placeholder="$t('Username')"
                                        />
                                    </div>
                                    <div class="tw-my-3">
                                        <label for="ws-basicauth-pass" class="gizmo-field-label">{{ $t("Password") }}</label>
                                        <HiddenInput
                                            id="ws-basicauth-pass"
                                            v-model="monitor.basic_auth_pass"
                                            autocomplete="new-password"
                                            :placeholder="$t('Password')"
                                        />
                                    </div>
                                </template>

                                <template v-else-if="monitor.authMethod === 'bearer'">
                                    <div class="tw-my-3">
                                        <label for="ws-bearer-token" class="gizmo-field-label">{{ $t("Token") }}</label>
                                        <HiddenInput
                                            id="ws-bearer-token"
                                            v-model="monitor.bearer_token"
                                            autocomplete="new-password"
                                            :placeholder="$t('Token')"
                                        />
                                    </div>
                                </template>

                                <template v-else-if="monitor.authMethod === 'oauth2-cc'">
                                    <div class="tw-my-3">
                                        <label for="ws-oauth-auth-method" class="gizmo-field-label">
                                            {{ $t("Authentication Method") }}
                                        </label>
                                        <select
                                            id="ws-oauth-auth-method"
                                            v-model="monitor.oauth_auth_method"
                                            class="gizmo-native-control gizmo-native-select"
                                        >
                                            <option value="client_secret_basic">
                                                {{ $t("Authorization Header") }}
                                            </option>
                                            <option value="client_secret_post">
                                                {{ $t("Form Data Body") }}
                                            </option>
                                        </select>
                                    </div>
                                    <div class="tw-my-3">
                                        <label for="ws-oauth-token-url" class="gizmo-field-label">
                                            {{ $t("OAuth Token URL") }}
                                        </label>
                                        <input
                                            id="ws-oauth-token-url"
                                            v-model="monitor.oauth_token_url"
                                            type="text"
                                            class="gizmo-native-control"
                                            :placeholder="$t('OAuth Token URL')"
                                            required
                                        />
                                    </div>
                                    <div class="tw-my-3">
                                        <label for="ws-oauth-client-id" class="gizmo-field-label">
                                            {{ $t("Client ID") }}
                                        </label>
                                        <input
                                            id="ws-oauth-client-id"
                                            v-model="monitor.oauth_client_id"
                                            type="text"
                                            class="gizmo-native-control"
                                            :placeholder="$t('Client ID')"
                                            required
                                        />
                                    </div>
                                    <template
                                        v-if="
                                            monitor.oauth_auth_method === 'client_secret_post' ||
                                            monitor.oauth_auth_method === 'client_secret_basic'
                                        "
                                    >
                                        <div class="tw-my-3">
                                            <label for="ws-oauth-client-secret" class="gizmo-field-label">
                                                {{ $t("Client Secret") }}
                                            </label>
                                            <HiddenInput
                                                id="ws-oauth-client-secret"
                                                v-model="monitor.oauth_client_secret"
                                                :placeholder="$t('Client Secret')"
                                                :required="true"
                                            />
                                        </div>
                                        <div class="tw-my-3">
                                            <label for="ws-oauth-scopes" class="gizmo-field-label">
                                                {{ $t("OAuth Scope") }}
                                            </label>
                                            <input
                                                id="ws-oauth-scopes"
                                                v-model="monitor.oauth_scopes"
                                                type="text"
                                                class="gizmo-native-control"
                                                :placeholder="$t('Optional: Space separated list of scopes')"
                                            />
                                        </div>
                                        <div class="tw-my-3">
                                            <label for="ws-oauth-audience" class="gizmo-field-label">
                                                {{ $t("OAuth Audience") }}
                                            </label>
                                            <input
                                                id="ws-oauth-audience"
                                                v-model="monitor.oauth_audience"
                                                type="text"
                                                class="gizmo-native-control"
                                                :placeholder="$t('Optional: The audience to request the JWT for')"
                                            />
                                        </div>
                                    </template>
                                </template>

                                <template v-else-if="monitor.authMethod === 'mtls'">
                                    <div class="tw-my-3">
                                        <label for="ws-tls-cert" class="gizmo-field-label">
                                            {{ $t("mtls-auth-server-cert-label") }}
                                        </label>
                                        <textarea
                                            id="ws-tls-cert"
                                            v-model="monitor.tlsCert"
                                            class="gizmo-native-control"
                                            :placeholder="$t('mtls-auth-server-cert-placeholder')"
                                            required
                                        ></textarea>
                                    </div>
                                    <div class="tw-my-3">
                                        <label for="ws-tls-key" class="gizmo-field-label">
                                            {{ $t("mtls-auth-server-key-label") }}
                                        </label>
                                        <textarea
                                            id="ws-tls-key"
                                            v-model="monitor.tlsKey"
                                            class="gizmo-native-control"
                                            :placeholder="$t('mtls-auth-server-key-placeholder')"
                                            required
                                        ></textarea>
                                    </div>
                                    <div class="tw-my-3">
                                        <label for="ws-tls-ca" class="gizmo-field-label">
                                            {{ $t("mtls-auth-server-ca-label") }}
                                        </label>
                                        <textarea
                                            id="ws-tls-ca"
                                            v-model="monitor.tlsCa"
                                            class="gizmo-native-control"
                                            :placeholder="$t('mtls-auth-server-ca-placeholder')"
                                        ></textarea>
                                    </div>
                                </template>
                            </template>

                            <!-- Proxies -->
                            <div
                                v-if="
                                    monitor.type === 'http' ||
                                    monitor.type === 'keyword' ||
                                    monitor.type === 'json-query'
                                "
                            >
                                <h2 class="editor-section-title" tabindex="-1">{{ $t("Proxy") }}</h2>
                                <p v-if="$root.proxyList.length === 0" class="editor-hint">
                                    {{ $t("Not available, please setup.") }}
                                </p>

                                <div v-if="$root.proxyList.length > 0" class="gizmo-native-check tw-my-3">
                                    <input
                                        id="proxy-disable"
                                        v-model="monitor.proxyId"
                                        :value="null"
                                        name="proxy"
                                        class="gizmo-native-check__input"
                                        type="radio"
                                    />
                                    <label class="gizmo-native-check__label" for="proxy-disable">{{ $t("No Proxy") }}</label>
                                </div>

                                <div v-for="proxy in $root.proxyList" :key="proxy.id" class="gizmo-native-check tw-my-3">
                                    <input
                                        :id="`proxy-${proxy.id}`"
                                        v-model="monitor.proxyId"
                                        :value="proxy.id"
                                        name="proxy"
                                        class="gizmo-native-check__input"
                                        type="radio"
                                    />

                                    <label class="gizmo-native-check__label" :for="`proxy-${proxy.id}`">
                                        {{ proxy.host }}:{{ proxy.port }} ({{ proxy.protocol }})
                                        <a href="#" @click="$refs.proxyDialog.show(proxy.id)">{{ $t("Edit") }}</a>
                                    </label>

                                    <span v-if="proxy.default === true" class="gizmo-inline-badge tw-ms-2">
                                        {{ $t("default") }}
                                    </span>
                                </div>

                                <GizmoButton variant="secondary" @click="$refs.proxyDialog.show()">
                                    <font-awesome-icon icon="plus" />
                                    {{ $t("Setup Proxy") }}
                                </GizmoButton>
                            </div>

                            <!-- Kafka SASL Options -->
                            <!-- Kafka Producer only -->
                            <template v-if="monitor.type === 'kafka-producer'">
                                <h2 class="editor-section-title" tabindex="-1">{{ $t("Kafka SASL Options") }}</h2>
                                <div class="tw-my-3">
                                    <label class="gizmo-field-label" for="kafkaProducerSaslMechanism">
                                        {{ $t("Mechanism") }}
                                    </label>
                                    <VueMultiselect
                                        id="kafkaProducerSaslMechanism"
                                        v-model="monitor.kafkaProducerSaslOptions.mechanism"
                                        :options="kafkaSaslMechanismOptions"
                                        :multiple="false"
                                        :clear-on-select="false"
                                        :preserve-search="false"
                                        :placeholder="$t('Pick a SASL Mechanism...')"
                                        :preselect-first="false"
                                        :max-height="500"
                                        :allow-empty="false"
                                        :taggable="false"
                                    ></VueMultiselect>
                                </div>
                                <div v-if="monitor.kafkaProducerSaslOptions.mechanism !== 'None'">
                                    <div v-if="monitor.kafkaProducerSaslOptions.mechanism !== 'aws'" class="tw-my-3">
                                        <label for="kafkaProducerSaslUsername" class="gizmo-field-label">
                                            {{ $t("Username") }}
                                        </label>
                                        <input
                                            id="kafkaProducerSaslUsername"
                                            v-model="monitor.kafkaProducerSaslOptions.username"
                                            type="text"
                                            autocomplete="kafkaProducerSaslUsername"
                                            class="gizmo-native-control"
                                        />
                                    </div>
                                    <div v-if="monitor.kafkaProducerSaslOptions.mechanism !== 'aws'" class="tw-my-3">
                                        <label for="kafkaProducerSaslPassword" class="gizmo-field-label">
                                            {{ $t("Password") }}
                                        </label>
                                        <HiddenInput
                                            id="kafkaProducerSaslPassword"
                                            v-model="monitor.kafkaProducerSaslOptions.password"
                                            autocomplete="kafkaProducerSaslPassword"
                                        />
                                    </div>
                                    <div v-if="monitor.kafkaProducerSaslOptions.mechanism === 'aws'" class="tw-my-3">
                                        <label for="kafkaProducerSaslAuthorizationIdentity" class="gizmo-field-label">
                                            {{ $t("Authorization Identity") }}
                                        </label>
                                        <input
                                            id="kafkaProducerSaslAuthorizationIdentity"
                                            v-model="monitor.kafkaProducerSaslOptions.authorizationIdentity"
                                            type="text"
                                            autocomplete="kafkaProducerSaslAuthorizationIdentity"
                                            class="gizmo-native-control"
                                            required
                                        />
                                    </div>
                                    <div v-if="monitor.kafkaProducerSaslOptions.mechanism === 'aws'" class="tw-my-3">
                                        <label for="kafkaProducerSaslAccessKeyId" class="gizmo-field-label">
                                            {{ $t("AccessKey Id") }}
                                        </label>
                                        <input
                                            id="kafkaProducerSaslAccessKeyId"
                                            v-model="monitor.kafkaProducerSaslOptions.accessKeyId"
                                            type="text"
                                            autocomplete="kafkaProducerSaslAccessKeyId"
                                            class="gizmo-native-control"
                                            required
                                        />
                                    </div>
                                    <div v-if="monitor.kafkaProducerSaslOptions.mechanism === 'aws'" class="tw-my-3">
                                        <label for="kafkaProducerSaslSecretAccessKey" class="gizmo-field-label">
                                            {{ $t("Secret AccessKey") }}
                                        </label>
                                        <HiddenInput
                                            id="kafkaProducerSaslSecretAccessKey"
                                            v-model="monitor.kafkaProducerSaslOptions.secretAccessKey"
                                            autocomplete="kafkaProducerSaslSecretAccessKey"
                                            :required="true"
                                        />
                                    </div>
                                    <div v-if="monitor.kafkaProducerSaslOptions.mechanism === 'aws'" class="tw-my-3">
                                        <label for="kafkaProducerSaslSessionToken" class="gizmo-field-label">
                                            {{ $t("Session Token") }}
                                        </label>
                                        <HiddenInput
                                            id="kafkaProducerSaslSessionToken"
                                            v-model="monitor.kafkaProducerSaslOptions.sessionToken"
                                            autocomplete="kafkaProducerSaslSessionToken"
                                        />
                                    </div>
                                </div>
                            </template>

                            <!-- HTTP Options -->
                            <template
                                v-if="
                                    monitor.type === 'http' ||
                                    monitor.type === 'keyword' ||
                                    monitor.type === 'json-query'
                                "
                            >
                                <h2 class="editor-section-title" tabindex="-1">{{ $t("HTTP Options") }}</h2>

                                <!-- Method -->
                                <div class="tw-my-3">
                                    <label for="method" class="gizmo-field-label">{{ $t("Method") }}</label>
                                    <select id="method" v-model="monitor.method" class="gizmo-native-control gizmo-native-select">
                                        <option value="GET">GET</option>
                                        <option value="POST">POST</option>
                                        <option value="PUT">PUT</option>
                                        <option value="PATCH">PATCH</option>
                                        <option value="DELETE">DELETE</option>
                                        <option value="HEAD">HEAD</option>
                                        <option value="OPTIONS">OPTIONS</option>
                                    </select>
                                </div>

                                <!-- Encoding -->
                                <div class="tw-my-3">
                                    <label for="httpBodyEncoding" class="gizmo-field-label">{{ $t("Body Encoding") }}</label>
                                    <select
                                        id="httpBodyEncoding"
                                        v-model="monitor.httpBodyEncoding"
                                        class="gizmo-native-control gizmo-native-select"
                                    >
                                        <option value="json">JSON</option>
                                        <option value="form">x-www-form-urlencoded</option>
                                        <option value="xml">XML</option>
                                    </select>
                                </div>

                                <!-- Body -->
                                <div class="tw-my-3">
                                    <label for="body" class="gizmo-field-label">{{ $t("Body") }}</label>
                                    <textarea
                                        id="body"
                                        v-model="monitor.body"
                                        class="gizmo-native-control"
                                        :placeholder="bodyPlaceholder"
                                    ></textarea>
                                </div>

                                <!-- Headers -->
                                <div class="tw-my-3">
                                    <label for="headers" class="gizmo-field-label">{{ $t("Headers") }}</label>
                                    <textarea
                                        id="headers"
                                        v-model="monitor.headers"
                                        class="gizmo-native-control"
                                        :placeholder="headersPlaceholder"
                                    ></textarea>
                                </div>

                                <!-- HTTP Auth -->
                                <h2 class="editor-section-title" tabindex="-1">{{ $t("Authentication") }}</h2>

                                <!-- Method -->
                                <div class="tw-my-3">
                                    <label for="http-auth-method" class="gizmo-field-label">{{ $t("Method") }}</label>
                                    <select id="http-auth-method" v-model="monitor.authMethod" class="gizmo-native-control gizmo-native-select">
                                        <option :value="null">
                                            {{ $t("None") }}
                                        </option>
                                        <option value="basic">
                                            {{ $t("HTTP Basic Auth") }}
                                        </option>
                                        <option value="bearer">
                                            {{ $t("Bearer Token") }}
                                        </option>
                                        <option value="oauth2-cc">
                                            {{ $t("OAuth2: Client Credentials") }}
                                        </option>
                                        <option value="ntlm">NTLM</option>
                                        <option value="mtls">mTLS</option>
                                    </select>
                                </div>
                                <template v-if="monitor.authMethod && monitor.authMethod !== null">
                                    <template v-if="monitor.authMethod === 'mtls'">
                                        <div class="tw-my-3">
                                            <label for="tls-cert" class="gizmo-field-label">
                                                {{ $t("mtls-auth-server-cert-label") }}
                                            </label>
                                            <textarea
                                                id="tls-cert"
                                                v-model="monitor.tlsCert"
                                                class="gizmo-native-control"
                                                :placeholder="$t('mtls-auth-server-cert-placeholder')"
                                                required
                                            ></textarea>
                                        </div>
                                        <div class="tw-my-3">
                                            <label for="tls-key" class="gizmo-field-label">
                                                {{ $t("mtls-auth-server-key-label") }}
                                            </label>
                                            <textarea
                                                id="tls-key"
                                                v-model="monitor.tlsKey"
                                                class="gizmo-native-control"
                                                :placeholder="$t('mtls-auth-server-key-placeholder')"
                                                required
                                            ></textarea>
                                        </div>
                                        <div class="tw-my-3">
                                            <label for="tls-ca" class="gizmo-field-label">
                                                {{ $t("mtls-auth-server-ca-label") }}
                                            </label>
                                            <textarea
                                                id="tls-ca"
                                                v-model="monitor.tlsCa"
                                                class="gizmo-native-control"
                                                :placeholder="$t('mtls-auth-server-ca-placeholder')"
                                            ></textarea>
                                        </div>
                                    </template>
                                    <template v-else-if="monitor.authMethod === 'bearer'">
                                        <div class="tw-my-3">
                                            <label for="bearer-token" class="gizmo-field-label">{{ $t("Token") }}</label>
                                            <HiddenInput
                                                id="bearer-token"
                                                v-model="monitor.bearer_token"
                                                autocomplete="new-password"
                                                :placeholder="$t('Token')"
                                            />
                                        </div>
                                    </template>
                                    <template v-else-if="monitor.authMethod === 'oauth2-cc'">
                                        <div class="tw-my-3">
                                            <label for="oauth_auth_method" class="gizmo-field-label">
                                                {{ $t("Authentication Method") }}
                                            </label>
                                            <select
                                                id="oauth_auth_method"
                                                v-model="monitor.oauth_auth_method"
                                                class="gizmo-native-control gizmo-native-select"
                                            >
                                                <option value="client_secret_basic">
                                                    {{ $t("Authorization Header") }}
                                                </option>
                                                <option value="client_secret_post">
                                                    {{ $t("Form Data Body") }}
                                                </option>
                                            </select>
                                        </div>
                                        <div class="tw-my-3">
                                            <label for="oauth_token_url" class="gizmo-field-label">
                                                {{ $t("OAuth Token URL") }}
                                            </label>
                                            <input
                                                id="oauth_token_url"
                                                v-model="monitor.oauth_token_url"
                                                type="text"
                                                class="gizmo-native-control"
                                                :placeholder="$t('OAuth Token URL')"
                                                required
                                            />
                                        </div>
                                        <div class="tw-my-3">
                                            <label for="oauth_client_id" class="gizmo-field-label">
                                                {{ $t("Client ID") }}
                                            </label>
                                            <input
                                                id="oauth_client_id"
                                                v-model="monitor.oauth_client_id"
                                                type="text"
                                                class="gizmo-native-control"
                                                :placeholder="$t('Client ID')"
                                                required
                                            />
                                        </div>
                                        <template
                                            v-if="
                                                monitor.oauth_auth_method === 'client_secret_post' ||
                                                monitor.oauth_auth_method === 'client_secret_basic'
                                            "
                                        >
                                            <div class="tw-my-3">
                                                <label for="oauth_client_secret" class="gizmo-field-label">
                                                    {{ $t("Client Secret") }}
                                                </label>
                                                <HiddenInput
                                                    id="oauth_client_secret"
                                                    v-model="monitor.oauth_client_secret"
                                                    :placeholder="$t('Client Secret')"
                                                    :required="true"
                                                />
                                            </div>
                                            <div class="tw-my-3">
                                                <label for="oauth_scopes" class="gizmo-field-label">
                                                    {{ $t("OAuth Scope") }}
                                                </label>
                                                <input
                                                    id="oauth_scopes"
                                                    v-model="monitor.oauth_scopes"
                                                    type="text"
                                                    class="gizmo-native-control"
                                                    :placeholder="$t('Optional: Space separated list of scopes')"
                                                />
                                            </div>
                                            <div class="tw-my-3">
                                                <label for="oauth_audience" class="gizmo-field-label">
                                                    {{ $t("OAuth Audience") }}
                                                </label>
                                                <input
                                                    id="oauth_audience"
                                                    v-model="monitor.oauth_audience"
                                                    type="text"
                                                    class="gizmo-native-control"
                                                    :placeholder="$t('Optional: The audience to request the JWT for')"
                                                />
                                            </div>
                                        </template>
                                    </template>
                                    <template v-else>
                                        <div class="tw-my-3">
                                            <label for="basicauth-user" class="gizmo-field-label">{{ $t("Username") }}</label>
                                            <input
                                                id="basicauth-user"
                                                v-model="monitor.basic_auth_user"
                                                type="text"
                                                class="gizmo-native-control"
                                                :placeholder="$t('Username')"
                                            />
                                        </div>

                                        <div class="tw-my-3">
                                            <label for="basicauth-pass" class="gizmo-field-label">{{ $t("Password") }}</label>
                                            <HiddenInput
                                                id="basicauth-pass"
                                                v-model="monitor.basic_auth_pass"
                                                autocomplete="new-password"
                                                :placeholder="$t('Password')"
                                            />
                                        </div>
                                        <template v-if="monitor.authMethod === 'ntlm'">
                                            <div class="tw-my-3">
                                                <label for="ntlm-domain" class="gizmo-field-label">{{ $t("Domain") }}</label>
                                                <input
                                                    id="ntlm-domain"
                                                    v-model="monitor.authDomain"
                                                    type="text"
                                                    class="gizmo-native-control"
                                                    :placeholder="$t('Domain')"
                                                />
                                            </div>

                                            <div class="tw-my-3">
                                                <label for="ntlm-workstation" class="gizmo-field-label">
                                                    {{ $t("Workstation") }}
                                                </label>
                                                <input
                                                    id="ntlm-workstation"
                                                    v-model="monitor.authWorkstation"
                                                    type="text"
                                                    class="gizmo-native-control"
                                                    :placeholder="$t('Workstation')"
                                                />
                                            </div>
                                        </template>
                                    </template>
                                </template>
                            </template>

                            <!-- Globalping HTTP Options -->
                            <template v-if="monitor.type === 'globalping' && monitor.subtype === 'http'">
                                <h2 class="editor-section-title" tabindex="-1">{{ $t("HTTP Options") }}</h2>

                                <!-- Method -->
                                <div class="tw-my-3">
                                    <label for="method" class="gizmo-field-label">{{ $t("Method") }}</label>
                                    <select id="method" v-model="monitor.method" class="gizmo-native-control gizmo-native-select">
                                        <option value="HEAD">HEAD</option>
                                        <option value="GET">GET</option>
                                        <option value="OPTIONS">OPTIONS</option>
                                    </select>
                                </div>

                                <!-- Headers -->
                                <div class="tw-my-3">
                                    <label for="headers" class="gizmo-field-label">{{ $t("Headers") }}</label>
                                    <textarea
                                        id="headers"
                                        v-model="monitor.headers"
                                        class="gizmo-native-control"
                                        :placeholder="headersPlaceholder"
                                    ></textarea>
                                </div>

                                <!-- HTTP Auth -->
                                <h2 class="editor-section-title" tabindex="-1">{{ $t("Authentication") }}</h2>

                                <!-- Method -->
                                <div class="tw-my-3">
                                    <label for="http-auth-method" class="gizmo-field-label">{{ $t("Method") }}</label>
                                    <select id="http-auth-method" v-model="monitor.authMethod" class="gizmo-native-control gizmo-native-select">
                                        <option :value="null">
                                            {{ $t("None") }}
                                        </option>
                                        <option value="basic">
                                            {{ $t("HTTP Basic Auth") }}
                                        </option>
                                        <option value="bearer">
                                            {{ $t("Bearer Token") }}
                                        </option>
                                        <option value="oauth2-cc">
                                            {{ $t("OAuth2: Client Credentials") }}
                                        </option>
                                    </select>
                                </div>

                                <template v-if="monitor.authMethod === 'basic'">
                                    <div class="tw-my-3">
                                        <label for="basicauth-user" class="gizmo-field-label">{{ $t("Username") }}</label>
                                        <input
                                            id="basicauth-user"
                                            v-model="monitor.basic_auth_user"
                                            type="text"
                                            class="gizmo-native-control"
                                            :placeholder="$t('Username')"
                                        />
                                    </div>

                                    <div class="tw-my-3">
                                        <label for="basicauth-pass" class="gizmo-field-label">{{ $t("Password") }}</label>
                                        <input
                                            id="basicauth-pass"
                                            v-model="monitor.basic_auth_pass"
                                            type="password"
                                            autocomplete="new-password"
                                            class="gizmo-native-control"
                                            :placeholder="$t('Password')"
                                        />
                                    </div>
                                </template>
                                <template v-else-if="monitor.authMethod === 'bearer'">
                                    <div class="tw-my-3">
                                        <label for="bearer-token-globalping" class="gizmo-field-label">
                                            {{ $t("Token") }}
                                        </label>
                                        <HiddenInput
                                            id="bearer-token-globalping"
                                            v-model="monitor.bearer_token"
                                            autocomplete="new-password"
                                            :placeholder="$t('Token')"
                                        />
                                    </div>
                                </template>
                                <template v-else-if="monitor.authMethod === 'oauth2-cc'">
                                    <div class="tw-my-3">
                                        <label for="oauth_auth_method" class="gizmo-field-label">
                                            {{ $t("Authentication Method") }}
                                        </label>
                                        <select
                                            id="oauth_auth_method"
                                            v-model="monitor.oauth_auth_method"
                                            class="gizmo-native-control gizmo-native-select"
                                        >
                                            <option value="client_secret_basic">
                                                {{ $t("Authorization Header") }}
                                            </option>
                                            <option value="client_secret_post">
                                                {{ $t("Form Data Body") }}
                                            </option>
                                        </select>
                                    </div>
                                    <div class="tw-my-3">
                                        <label for="oauth_token_url" class="gizmo-field-label">
                                            {{ $t("OAuth Token URL") }}
                                        </label>
                                        <input
                                            id="oauth_token_url"
                                            v-model="monitor.oauth_token_url"
                                            type="text"
                                            class="gizmo-native-control"
                                            :placeholder="$t('OAuth Token URL')"
                                            required
                                        />
                                    </div>
                                    <div class="tw-my-3">
                                        <label for="oauth_client_id" class="gizmo-field-label">{{ $t("Client ID") }}</label>
                                        <input
                                            id="oauth_client_id"
                                            v-model="monitor.oauth_client_id"
                                            type="text"
                                            class="gizmo-native-control"
                                            :placeholder="$t('Client ID')"
                                            required
                                        />
                                    </div>
                                    <template
                                        v-if="
                                            monitor.oauth_auth_method === 'client_secret_post' ||
                                            monitor.oauth_auth_method === 'client_secret_basic'
                                        "
                                    >
                                        <div class="tw-my-3">
                                            <label for="oauth_client_secret" class="gizmo-field-label">
                                                {{ $t("Client Secret") }}
                                            </label>
                                            <input
                                                id="oauth_client_secret"
                                                v-model="monitor.oauth_client_secret"
                                                type="password"
                                                class="gizmo-native-control"
                                                :placeholder="$t('Client Secret')"
                                                required
                                            />
                                        </div>
                                        <div class="tw-my-3">
                                            <label for="oauth_scopes" class="gizmo-field-label">{{ $t("OAuth Scope") }}</label>
                                            <input
                                                id="oauth_scopes"
                                                v-model="monitor.oauth_scopes"
                                                type="text"
                                                class="gizmo-native-control"
                                                :placeholder="$t('Optional: Space separated list of scopes')"
                                            />
                                        </div>
                                        <div class="tw-my-3">
                                            <label for="oauth_audience" class="gizmo-field-label">
                                                {{ $t("OAuth Audience") }}
                                            </label>
                                            <input
                                                id="oauth_audience"
                                                v-model="monitor.oauth_audience"
                                                type="text"
                                                class="gizmo-native-control"
                                                :placeholder="$t('Optional: The audience to request the JWT for')"
                                            />
                                        </div>
                                    </template>
                                </template>

                                <!-- Response -->
                                <h2 class="editor-section-title" tabindex="-1">{{ $t("Response") }}</h2>
                                <div class="tw-my-3">
                                    <label for="checkfor" class="gizmo-field-label">{{ $t("Check for") }}</label>
                                    <select id="checkfor" v-model="monitor.responsecheck" class="gizmo-native-control gizmo-native-select">
                                        <option :value="null">
                                            {{ $t("None") }}
                                        </option>
                                        <option value="keyword">
                                            {{ $t("Keyword") }}
                                        </option>
                                        <option value="json-query">
                                            {{ $t("Json Query Expression") }}
                                        </option>
                                    </select>
                                </div>

                                <!-- Keyword -->
                                <template v-if="monitor.responsecheck === 'keyword'">
                                    <div class="tw-my-3">
                                        <label for="keyword" class="gizmo-field-label">{{ $t("Keyword") }}</label>
                                        <input
                                            id="keyword"
                                            v-model="monitor.keyword"
                                            type="text"
                                            class="gizmo-native-control"
                                        />
                                        <div class="gizmo-field-help">
                                            {{ $t("keywordDescription") }}
                                        </div>
                                    </div>

                                    <!-- Invert keyword -->
                                    <div class="tw-my-3 gizmo-native-check">
                                        <input
                                            id="invert-keyword"
                                            v-model="monitor.invertKeyword"
                                            class="gizmo-native-check__input"
                                            type="checkbox"
                                        />
                                        <label class="gizmo-native-check__label" for="invert-keyword">
                                            {{ $t("Invert Keyword") }}
                                        </label>
                                        <div class="gizmo-field-help">
                                            {{ $t("invertKeywordDescription") }}
                                        </div>
                                    </div>
                                </template>

                                <!-- Json Query -->
                                <template v-if="monitor.responsecheck === 'json-query'">
                                    <div class="tw-my-3">
                                        <div class="tw-my-2">
                                            <label for="jsonPath" class="gizmo-field-label tw-mb-0">
                                                {{ $t("Json Query Expression") }}
                                            </label>
                                            <i18n-t tag="div" class="gizmo-field-help tw-mb-2" keypath="jsonQueryDescription">
                                                <a href="https://jsonata.org/">jsonata.org</a>
                                                <a href="https://try.jsonata.org/">{{ $t("playground") }}</a>
                                            </i18n-t>
                                            <input
                                                id="jsonPath"
                                                v-model="monitor.jsonPath"
                                                type="text"
                                                class="gizmo-native-control"
                                                placeholder="$"
                                                required
                                            />
                                        </div>

                                        <div class="tw-flex tw-items-start">
                                            <div class="tw-me-2">
                                                <label for="json_path_operator" class="gizmo-field-label">
                                                    {{ $t("Condition") }}
                                                </label>
                                                <select
                                                    id="json_path_operator"
                                                    v-model="monitor.jsonPathOperator"
                                                    class="gizmo-native-control gizmo-native-select tw-me-3"
                                                    required
                                                >
                                                    <option value=">">&gt;</option>
                                                    <option value=">=">&gt;=</option>
                                                    <option value="<">&lt;</option>
                                                    <option value="<=">&lt;=</option>
                                                    <option value="!=">&#33;=</option>
                                                    <option value="==">==</option>
                                                    <option value="contains">contains</option>
                                                </select>
                                            </div>
                                            <div class="tw-flex-1">
                                                <label for="expectedValue" class="gizmo-field-label">
                                                    {{ $t("Expected Value") }}
                                                </label>
                                                <input
                                                    v-if="
                                                        monitor.jsonPathOperator !== 'contains' &&
                                                        monitor.jsonPathOperator !== '==' &&
                                                        monitor.jsonPathOperator !== '!='
                                                    "
                                                    id="expectedValue"
                                                    v-model="monitor.expectedValue"
                                                    type="number"
                                                    class="gizmo-native-control"
                                                    required
                                                    step=".01"
                                                />
                                                <input
                                                    v-else
                                                    id="expectedValue"
                                                    v-model="monitor.expectedValue"
                                                    type="text"
                                                    class="gizmo-native-control"
                                                    required
                                                />
                                            </div>
                                        </div>
                                    </div>
                                </template>
                            </template>

                            <!-- gRPC Options -->
                            <template v-if="monitor.type === 'grpc-keyword'">
                                <!-- Proto service enable TLS -->
                                <h2 class="editor-section-title" tabindex="-1">{{ $t("GRPC Options") }}</h2>
                                <div class="tw-my-3 gizmo-native-check">
                                    <input
                                        id="grpc-enable-tls"
                                        v-model="monitor.grpcEnableTls"
                                        class="gizmo-native-check__input"
                                        type="checkbox"
                                        value=""
                                    />
                                    <label class="gizmo-native-check__label" for="grpc-enable-tls">
                                        {{ $t("Enable TLS") }}
                                    </label>
                                    <div class="gizmo-field-help">
                                        {{ $t("enableGRPCTls") }}
                                    </div>
                                </div>
                                <!-- Proto service name data -->
                                <div class="tw-my-3">
                                    <label for="grpc-service-name" class="gizmo-field-label">{{ $t("Proto Service Name") }}</label>
                                    <input
                                        id="grpc-service-name"
                                        v-model="monitor.grpcServiceName"
                                        type="text"
                                        class="gizmo-native-control"
                                        :placeholder="protoServicePlaceholder"
                                        required
                                    />
                                </div>

                                <!-- Proto method data -->
                                <div class="tw-my-3">
                                    <label for="grpc-method" class="gizmo-field-label">{{ $t("Proto Method") }}</label>
                                    <input
                                        id="grpc-method"
                                        v-model="monitor.grpcMethod"
                                        type="text"
                                        class="gizmo-native-control"
                                        :placeholder="protoMethodPlaceholder"
                                        required
                                    />
                                    <div class="gizmo-field-help">
                                        {{ $t("grpcMethodDescription") }}
                                    </div>
                                </div>

                                <!-- Proto data -->
                                <div class="tw-my-3">
                                    <label for="protobuf" class="gizmo-field-label">{{ $t("Proto Content") }}</label>
                                    <textarea
                                        id="protobuf"
                                        v-model="monitor.grpcProtobuf"
                                        class="gizmo-native-control"
                                        :placeholder="protoBufDataPlaceholder"
                                    ></textarea>
                                </div>

                                <!-- Body -->
                                <div class="tw-my-3">
                                    <label for="body" class="gizmo-field-label">{{ $t("Body") }}</label>
                                    <textarea
                                        id="body"
                                        v-model="monitor.grpcBody"
                                        class="gizmo-native-control"
                                        :placeholder="bodyPlaceholder"
                                    ></textarea>
                                </div>
                            </template>
                        </div>
                    </div>

                    <div class="monitor-editor-actions gizmo-workspace-panel">
                        <GizmoMenu class="section-menu" @update:open="collectSections" @close-auto-focus="focusSection">
                            <template #trigger>
                                <GizmoButton variant="secondary">
                                    <font-awesome-icon icon="list" />
                                    {{ $t("monitorEditorSections") }}
                                </GizmoButton>
                            </template>
                            <GizmoMenuItem
                                v-for="heading in sections"
                                :key="heading.textContent"
                                @select="sectionTarget = heading"
                            >
                                {{ heading.textContent }}
                            </GizmoMenuItem>
                        </GizmoMenu>
                        <GizmoButton
                            id="monitor-submit-btn"
                            class="monitor-save"
                            type="submit"
                            :loading="processing"
                            data-testid="save-button"
                        >
                            <font-awesome-icon v-if="!processing" icon="save" />
                            {{ $t("Save") }}
                        </GizmoButton>
                    </div>
                </div>
            </form>

            <NotificationDialog ref="notificationDialog" @added="addedNotification" />
            <DockerHostDialog ref="dockerHostDialog" @added="addedDockerHost" />
            <ProxyDialog ref="proxyDialog" @added="addedProxy" />
            <CreateGroupDialog ref="createGroupDialog" @added="addedDraftGroup" />
            <RemoteBrowserDialog ref="remoteBrowserDialog" />
            <Confirm
                ref="confirmLowIntervalValue"
                btn-style="btn-danger"
                :yes-text="$t('Confirm')"
                :no-text="$t('Cancel')"
                @yes="handleIntervalConfirm"
            >
                <p>{{ $t("lowIntervalWarning") }}</p>
                <p>{{ $t("Please use this option carefully!") }}</p>
            </Confirm>
        </div>
    </transition>
</template>

<script>
import VueMultiselect from "vue-multiselect";
import { useToast } from "vue-toastification";
import ActionSelect from "../components/ActionSelect.vue";
import GizmoAlert from "../components/gizmo/GizmoAlert.vue";
import GizmoButton from "../components/gizmo/GizmoButton.vue";
import GizmoMenu from "../components/gizmo/GizmoMenu.vue";
import GizmoMenuItem from "../components/gizmo/GizmoMenuItem.vue";
import CopyableInput from "../components/CopyableInput.vue";
import CreateGroupDialog from "../components/CreateGroupDialog.vue";
import Confirm from "../components/Confirm.vue";
import NotificationDialog from "../components/NotificationDialog.vue";
import DockerHostDialog from "../components/DockerHostDialog.vue";
import RemoteBrowserDialog from "../components/RemoteBrowserDialog.vue";
import ProxyDialog from "../components/ProxyDialog.vue";
import TagsManager from "../components/TagsManager.vue";
import { genSecret, MIN_INTERVAL_SECOND, sleep, TYPES_WITH_DOMAIN_EXPIRY_SUPPORT_VIA_FIELD } from "../util.ts";
import { timeDurationFormatter } from "../util-frontend";
import { getLLMProvider } from "../llm-providers.ts";
import isFQDN from "validator/lib/isFQDN";
import isIP from "validator/lib/isIP";
import HiddenInput from "../components/HiddenInput.vue";
import EditMonitorConditions from "../components/EditMonitorConditions.vue";

const toast = useToast();

const pushTokenLength = 32;

const defaultValueList = {
    http: {
        url: "https://",
        accepted_statuscodes: ["200-299"],
    },
    "websocket-upgrade": {
        url: "wss://",
        accepted_statuscodes: ["1000"],
    },
};

const monitorDefaults = {
    type: "http",
    name: "",
    parent: null,
    url: defaultValueList.http.url,
    wsSubprotocol: "",
    method: "GET",
    protocol: null,
    location: "world",
    ipFamily: null,
    interval: 60,
    humanReadableInterval: timeDurationFormatter.secondsToHumanReadableFormat(60),
    retryInterval: 60,
    resendInterval: 0,
    maxretries: 0,
    retryOnlyOnStatusCodeFailure: false,
    notificationIDList: {},
    ignoreTls: false,
    upsideDown: false,
    expiryNotification: false,
    domainExpiryNotification: true,
    maxredirects: 10,
    accepted_statuscodes: defaultValueList.http.accepted_statuscodes,
    saveResponse: false,
    saveErrorResponse: true,
    responseMaxLength: 1024,
    dns_resolve_type: "A",
    dns_resolve_server: "",
    docker_container: "",
    docker_host: null,
    proxyId: null,
    basic_auth_user: "",
    basic_auth_pass: "",
    bearer_token: "",
    mqttUsername: "",
    mqttPassword: "",
    mqttTopic: "",
    mqttWebsocketPath: "",
    mqttSuccessMessage: "",
    mqttCheckType: "keyword",
    authMethod: null,
    oauth_auth_method: "client_secret_basic",
    httpBodyEncoding: "json",
    kafkaProducerBrokers: [],
    kafkaProducerSaslOptions: {
        mechanism: "None",
    },
    cacheBust: false,
    kafkaProducerSsl: false,
    kafkaProducerAllowAutoTopicCreation: false,
    gamedigGivenPortOnly: true,
    gamedigToken: "",
    remote_browser: null,
    screenshot_delay: 0,
    rabbitmqNodes: [],
    rabbitmqUsername: "",
    rabbitmqPassword: "",
    conditions: [],
    system_service_name: "",
    ntpStratumThreshold: 5,
    ntpTimeOffsetThreshold: 1000,
    ntpRootDispersionThreshold: 500,
    web3NetworkId: null,
    web3FallbackNetworkId: null,
    web3FallbackNetworkIds: [],
    web3Address: "",
    web3TokenContract: "",
    // Most ERC-20s use 18; read from the contract when one is entered.
    web3TokenDecimals: 18,
    web3MinBalance: "",
    // No default: block production differs by orders of magnitude between
    // chains, so any number here would be wrong for most of them.
    web3MaxBlockAge: null,
    web3CallTo: "",
    web3CallData: "",
    web3ValueOffset: 0,
    web3ValueType: "uint256",
    // Zero, not 18: most values read this way are counts, ids or rates rather
    // than token amounts, and 18 would silently turn a threshold of 1000 into
    // 0.000000000000001.
    web3ValueDecimals: 0,
    web3ValueOperator: "",
    web3ValueThreshold: "",
    web3BlockTag: "latest",
    llmCredentialId: null,
    llmModel: "",
    llmApiKey: "",
    llmPrompt: "",
    // Low on purpose: every check spends tokens, and the assertion this type
    // makes needs a few words, not an essay.
    llmMaxTokens: 16,
    // No default: a ceiling that is wrong for the model in use would fail a
    // working endpoint, so latency is only recorded until someone sets one.
    llmMaxLatency: null,
};

export default {
    components: {
        HiddenInput,
        ActionSelect,
        GizmoAlert,
        GizmoButton,
        GizmoMenu,
        GizmoMenuItem,
        ProxyDialog,
        CopyableInput,
        CreateGroupDialog,
        Confirm,
        NotificationDialog,
        DockerHostDialog,
        RemoteBrowserDialog,
        TagsManager,
        VueMultiselect,
        EditMonitorConditions,
    },

    data() {
        return {
            minInterval: MIN_INTERVAL_SECOND,
            sections: [],
            sectionTarget: null,
            processing: false,
            monitor: {
                notificationIDList: {},
                // Do not add default value here, please check init() method
            },
            domainExpiryUnsupportedReason: null,
            checkDomainDebounce: null,
            acceptedStatusCodeOptions: [],
            acceptedWebsocketCodeOptions: [],
            dnsresolvetypeOptions: [],
            globalpingdnsresolvetypeoptions: [],
            kafkaSaslMechanismOptions: [],
            gameList: null,
            connectionStringTemplates: {
                sqlserver:
                    "Server=<hostname>,<port>;Database=<your database>;User Id=<your user id>;Password=<your password>;Encrypt=<true/false>;TrustServerCertificate=<Yes/No>;Connection Timeout=<int>",
                postgres: "postgres://username:password@host:port/database",
                mysql: "mysql://username:password@host:port/database",
                oracledb: "localhost:1521/FREEPDB1",
                redis: "redis://user:password@host:port",
                mongodb: "mongodb://username:password@host:port/database",
            },
            draftGroupName: null,
            remoteBrowsersEnabled: false,
            lowIntervalConfirmation: {
                confirmed: false,
                editedValue: false,
            },
            pm2ProcessOptions: [],
            pm2ProcessLoading: false,
            pm2ProcessError: "",
            web3Reading: false,
            web3ReadResult: "",
            web3ReadError: "",
        };
    },

    computed: {
        /**
         * Saved AI credentials an llm monitor can send its request through.
         *
         * A credential is only listed when the server knows where it answers
         * chat completions: a Claude key, for instance, is a different API
         * shape than this monitor sends.
         * @returns {object[]} the credentials that can be named here
         */
        monitorLlmCredentials() {
            return (this.$root.info?.aiCredentials ?? []).filter((credential) => credential.monitorUsable);
        },

        // The credential this monitor names, if it names one.
        monitorLlmCredential() {
            return this.monitorLlmCredentials.find((item) => item.id === this.monitor.llmCredentialId) ?? null;
        },

        // The provider behind that credential.
        monitorLlmProvider() {
            return this.monitorLlmCredential ? getLLMProvider(this.monitorLlmCredential.provider) : null;
        },

        // Models to suggest, which are known only once a provider is.
        llmModelSuggestions() {
            return this.monitorLlmProvider?.models ?? [];
        },

        // What the model field shows while it is empty, which is the model a
        // blank field ends up sending.
        llmModelPlaceholder() {
            return this.monitorLlmCredential?.model || this.monitorLlmProvider?.defaultModel || "gpt-4o-mini";
        },

        /*
         * Kept in step with VALUE_TYPES, VALUE_OPERATORS and BLOCK_TAGS in
         * server/modules/web3-rpc.js, which is what actually enforces them.
         */
        web3ValueTypes() {
            return [ "uint256", "int256", "bool", "address", "bytes32" ];
        },

        web3BlockTags() {
            return [ "latest", "safe", "finalized" ];
        },

        /**
         * Which comparisons the chosen value type allows.
         *
         * Ordering an address or a bool is meaningless, and offering it would
         * invite a monitor that looks configured and tests nothing.
         * @returns {Array<{id: string, caption: string}>} the operators to offer
         */
        web3ValueOperators() {
            const equality = [
                { id: "eq", caption: "== " + this.$t("web3OperatorEquals") },
                { id: "ne", caption: "!= " + this.$t("web3OperatorNotEquals") },
            ];

            if (!this.web3ValueIsNumeric) {
                return equality;
            }

            return [
                { id: "gte", caption: ">= " + this.$t("web3OperatorAtLeast") },
                { id: "lte", caption: "<= " + this.$t("web3OperatorAtMost") },
                { id: "gt", caption: "> " + this.$t("web3OperatorAbove") },
                { id: "lt", caption: "< " + this.$t("web3OperatorBelow") },
                ...equality,
            ];
        },

        web3ValueIsNumeric() {
            return this.monitor.web3ValueType === "uint256" || this.monitor.web3ValueType === "int256";
        },

        /**
         * The network currently named on this monitor, if it is still in the list.
         * @returns {object|null} the network, or null
         */
        selectedWeb3Network() {
            if (!this.monitor.web3NetworkId) {
                return null;
            }
            return (this.$root.web3NetworkList || []).find(
                (network) => Number(network.id) === Number(this.monitor.web3NetworkId)
            ) ?? null;
        },

        fallbackWeb3Networks() {
            return (this.$root.web3NetworkList || []).filter(
                (network) => Number(network.id) !== Number(this.monitor.web3NetworkId)
            );
        },

        web3FallbackIds() {
            return this.monitor.web3FallbackNetworkIds ?? (this.monitor.web3FallbackNetworkId ? [Number(this.monitor.web3FallbackNetworkId)] : []);
        },

        web3FallbackRows() {
            return this.web3FallbackIds.length < 10 ? [...this.web3FallbackIds, null] : this.web3FallbackIds;
        },

        web3FallbackIssue() {
            for (const id of this.web3FallbackIds) {
                const fallback = (this.$root.web3NetworkList || []).find((network) => Number(network.id) === id);
                if (!fallback) {
                    return this.$t("web3FallbackMissing");
                }
                if (Number(fallback.id) === Number(this.monitor.web3NetworkId)) {
                    return this.$t("web3FallbackMustDiffer");
                }
                if (!fallback.active) {
                    return this.$t("web3FallbackDisabledHelp");
                }
                if (
                    !this.selectedWeb3Network
                    || String(fallback.chainId) !== String(this.selectedWeb3Network.chainId)
                ) {
                    return this.$t("web3FallbackChainMismatch");
                }
            }
            return "";
        },

        web3ThresholdPlaceholder() {
            switch (this.monitor.web3ValueType) {
                case "address":
                    return "0x…";
                case "bytes32":
                    return "0x" + "…";
                case "bool":
                    return "true";
                default:
                    return "1000";
            }
        },

        timeoutStep() {
            return this.monitor.type === "ping" ? 1 : 0.1;
        },

        timeoutMin() {
            return this.monitor.type === "ping" ? 1 : 0;
        },

        timeoutMax() {
            return this.monitor.type === "ping" ? 60 : undefined;
        },

        defaultFriendlyName() {
            if (this.monitor.hostname) {
                return this.monitor.hostname;
            }
            if (this.monitor.system_service_name) {
                return this.monitor.system_service_name;
            }
            if (this.monitor.url) {
                if (this.monitor.url !== "http://" && this.monitor.url !== "https://") {
                    // Ensure monitor without a URL is not affected by invisible URL.
                    try {
                        const url = new URL(this.monitor.url);
                        return url.hostname;
                    } catch (e) {
                        return this.monitor.url.replace(/https?:\/\//, "");
                    }
                }
            }
            // Default placeholder if neither hostname nor URL is available
            return this.$t("defaultFriendlyName");
        },

        showDomainExpiryNotification() {
            return this.monitor.type in TYPES_WITH_DOMAIN_EXPIRY_SUPPORT_VIA_FIELD;
        },

        pageName() {
            let name = "Add New Monitor";
            if (this.isClone) {
                name = "Clone Monitor";
            } else if (this.isEdit) {
                name = "Edit";
            }
            return this.$t(name);
        },

        remoteBrowsersOptions() {
            return this.$root.remoteBrowserList.map((browser) => {
                return {
                    label: browser.name,
                    value: browser.id,
                };
            });
        },

        remoteBrowsersToggle: {
            get() {
                return this.remoteBrowsersEnabled || this.monitor.remote_browser != null;
            },
            set(value) {
                if (value) {
                    this.remoteBrowsersEnabled = true;
                    if (this.monitor.remote_browser == null && this.$root.remoteBrowserList.length > 0) {
                        // set a default remote browser if there is one. Otherwise, the user will have to select one manually.
                        this.monitor.remote_browser = this.$root.remoteBrowserList[0].id;
                    }
                } else {
                    this.remoteBrowsersEnabled = false;
                    this.monitor.remote_browser = null;
                }
            },
        },

        isAdd() {
            return this.$route.path === "/add";
        },

        isClone() {
            return this.$route.path.startsWith("/clone");
        },

        isEdit() {
            return this.$route.path.startsWith("/edit");
        },

        pushURL() {
            return this.$root.baseURL + "/api/push/" + this.monitor.pushToken + "?status=up&msg=OK&ping=";
        },

        protoServicePlaceholder() {
            return this.$t("Example:", ["Health"]);
        },

        protoMethodPlaceholder() {
            return this.$t("Example:", ["check"]);
        },

        protoBufDataPlaceholder() {
            return this.$t("Example:", [
                `
syntax = "proto3";

package grpc.health.v1;

service Health {
  rpc Check(HealthCheckRequest) returns (HealthCheckResponse);
  rpc Watch(HealthCheckRequest) returns (stream HealthCheckResponse);
}

message HealthCheckRequest {
  string service = 1;
}

message HealthCheckResponse {
  enum ServingStatus {
    UNKNOWN = 0;
    SERVING = 1;
    NOT_SERVING = 2;
    SERVICE_UNKNOWN = 3;  // Used only by the Watch method.
  }
  ServingStatus status = 1;
}
            `,
            ]);
        },

        bodyPlaceholder() {
            if (this.monitor && this.monitor.httpBodyEncoding && this.monitor.httpBodyEncoding === "xml") {
                return this.$t("Example:", [
                    `
<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>
    <Uptime>Kuma</Uptime>
  </soap:Body>
</soap:Envelope>`,
                ]);
            }
            if (this.monitor && this.monitor.httpBodyEncoding === "form") {
                return this.$t("Example:", ["key1=value1&key2=value2"]);
            }
            return this.$t("Example:", [
                `
{
    "key": "value"
}`,
            ]);
        },

        headersPlaceholder() {
            return this.$t("Example:", [
                `
{
    "HeaderName": "HeaderValue"
}`,
            ]);
        },

        currentGameObject() {
            if (this.gameList) {
                for (let game of this.gameList) {
                    if (game.keys[0] === this.monitor.game) {
                        return game;
                    }
                }
            }
            return null;
        },

        // Filter result by active state, weight and alphabetical
        // Only return groups which arent't itself and one of its descendants
        sortedGroupMonitorList() {
            let result = Object.values(this.$root.monitorList);

            // Only groups, not itself, not a descendant
            result = result.filter(
                (monitor) =>
                    monitor.type === "group" &&
                    monitor.id !== this.monitor.id &&
                    !this.monitor.childrenIDs?.includes(monitor.id)
            );

            // Filter result by active state, weight and alphabetical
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

        /**
         * Generates the parent monitor options list based on the sorted group monitor list and draft group name.
         * @returns {Array} The parent monitor options list.
         */
        parentMonitorOptionsList() {
            let list = [];
            if (this.sortedGroupMonitorList.length === 0 && this.draftGroupName == null) {
                list = [
                    {
                        label: this.$t("noGroupMonitorMsg"),
                        value: null,
                    },
                ];
            } else {
                list = [
                    {
                        label: this.$t("None"),
                        value: null,
                    },
                    ...this.sortedGroupMonitorList.map((monitor) => {
                        return {
                            label: monitor.pathName,
                            value: monitor.id,
                        };
                    }),
                ];
            }

            if (this.draftGroupName != null) {
                list = [
                    {
                        label: this.draftGroupName,
                        value: -1,
                    },
                ].concat(list);
            }

            return list;
        },

        dockerHostOptionsList() {
            if (this.$root.dockerHostList && this.$root.dockerHostList.length > 0) {
                return this.$root.dockerHostList.map((host) => {
                    return {
                        label: host.name,
                        value: host.id,
                    };
                });
            } else {
                return [
                    {
                        label: this.$t("noDockerHostMsg"),
                        value: null,
                    },
                ];
            }
        },

        supportsConditions() {
            return this.$root.monitorTypeList[this.monitor.type]?.supportsConditions || false;
        },

        conditionVariables() {
            return this.$root.monitorTypeList[this.monitor.type]?.conditionVariables || [];
        },
    },
    watch: {
        "$root.proxyList"() {
            if (this.isAdd) {
                if (this.$root.proxyList && !this.monitor.proxyId) {
                    const proxy = this.$root.proxyList.find((proxy) => proxy.default);

                    if (proxy) {
                        this.monitor.proxyId = proxy.id;
                    }
                }
            }
        },

        "$route.fullPath"() {
            this.init();
        },

        /*
         * A comparison the new type cannot make would otherwise stay selected
         * while disappearing from the dropdown, and the form would be refused on
         * save for a reason nothing on screen explains. The threshold goes with
         * it: an amount is not an address.
         */
        "monitor.web3ValueType"() {
            if (!this.web3ValueIsNumeric && ![ "", "eq", "ne" ].includes(this.monitor.web3ValueOperator)) {
                this.monitor.web3ValueOperator = "";
                this.monitor.web3ValueThreshold = "";
            }
        },

        "monitor.interval"(value, oldValue) {
            // Link interval and retryInterval if they are the same value.
            if (this.monitor.retryInterval === oldValue) {
                this.monitor.retryInterval = value;
            }
            // Converting monitor.interval to human readable format.
            this.monitor.humanReadableInterval = timeDurationFormatter.secondsToHumanReadableFormat(value);
        },

        "monitor.timeout"(value, oldValue) {
            if (this.monitor.type === "ping") {
                this.finishUpdateInterval();
            } else {
                // keep timeout within 80% range
                if (value && value !== oldValue) {
                    this.monitor.timeout = this.clampTimeout(value);
                }
            }
        },

        "monitor.ping_count"() {
            if (this.monitor.type === "ping") {
                this.finishUpdateInterval();
            }
        },

        "monitor.ping_per_request_timeout"() {
            if (this.monitor.type === "ping") {
                this.finishUpdateInterval();
            }
        },

        showDomainExpiryNotification() {
            this.checkDomain();
        },

        "monitor.hostname"() {
            this.checkDomain();
        },

        "monitor.url"() {
            this.checkDomain();
        },

        "monitor.grpcUrl"() {
            this.checkDomain();
        },

        "monitor.type"(newType, oldType) {
            this.checkDomain();

            if (newType === "pm2") {
                this.loadPM2ProcessList();
            }

            if (newType === "globalping" && !this.monitor.subtype) {
                this.monitor.subtype = "ping";
            }

            if (newType === "dns" && !this.monitor.dns_resolve_server) {
                this.monitor.dns_resolve_server = "1.1.1.1";
            }

            // Change to websocket-upgrade (override http defaults)
            if (newType === "websocket-upgrade") {
                if (!this.monitor.url || this.monitor.url === defaultValueList.http.url) {
                    this.monitor.url = defaultValueList["websocket-upgrade"].url;
                }

                if (
                    !this.monitor.accepted_statuscodes ||
                    (this.monitor.accepted_statuscodes.length === 1 &&
                        this.monitor.accepted_statuscodes[0] === defaultValueList.http.accepted_statuscodes)
                ) {
                    this.monitor.accepted_statuscodes = defaultValueList["websocket-upgrade"].accepted_statuscodes;
                }
            }

            // Change to http (override websocket-upgrade defaults)
            // Because user may see wss:// and default to http code 1000, which is strange for http monitor.
            if (["http", "keyword", "real-browser"].includes(newType)) {
                if (!this.monitor.url || this.monitor.url === defaultValueList["websocket-upgrade"].url) {
                    this.monitor.url = defaultValueList.http.url;
                }

                if (
                    !this.monitor.accepted_statuscodes ||
                    (this.monitor.accepted_statuscodes.length === 1 &&
                        this.monitor.accepted_statuscodes[0] ===
                            defaultValueList["websocket-upgrade"].accepted_statuscodes)
                ) {
                    this.monitor.accepted_statuscodes = defaultValueList.http.accepted_statuscodes;
                }
            }

            if (this.monitor.type === "push") {
                if (!this.monitor.pushToken) {
                    // ideally this would require checking if the generated token is already used
                    // it's very unlikely to get a collision though (62^32 ~ 2.27265788 * 10^57 unique tokens)
                    this.monitor.pushToken = genSecret(pushTokenLength);
                }
            }

            // NTP servers may rate-limit frequent queries; default to 5 minutes
            if (this.monitor.type === "ntp" && (oldType || this.isAdd)) {
                this.monitor.interval = 300;
            }

            // Set default port for DNS if not already defined
            if (
                !this.monitor.port ||
                this.monitor.port === "53" ||
                this.monitor.port === "1812" ||
                this.monitor.port === "123"
            ) {
                if (this.monitor.type === "dns") {
                    this.monitor.port = "53";
                } else if (this.monitor.type === "radius") {
                    this.monitor.port = "1812";
                } else if (this.monitor.type === "snmp") {
                    this.monitor.port = "161";
                } else if (this.monitor.type === "ntp") {
                    this.monitor.port = "123";
                } else if (this.monitor.type === "globalping" && this.monitor.subtype === "ping") {
                    this.monitor.port = "80";
                } else {
                    this.monitor.port = undefined;
                }
            }

            // Set a default timeout if the monitor type has changed or if it's a new monitor
            if (oldType || this.isAdd) {
                if (this.monitor.type === "snmp") {
                    // snmp is not expected to be executed via the internet => we can choose a lower default timeout
                    this.monitor.timeout = 5;
                } else if (this.monitor.type === "ping") {
                    this.monitor.timeout = 10;
                } else if (this.monitor.type === "kafka-producer") {
                    this.monitor.timeout = 1;
                } else {
                    this.monitor.timeout = 48;
                }
            }

            // Set default SNMP version
            if (!this.monitor.snmpVersion) {
                this.monitor.snmpVersion = "2c";
            }

            // Set default jsonPath
            if (!this.monitor.jsonPath) {
                this.monitor.jsonPath = "$";
            }

            // Set default condition for jsonPathOperator
            if (!this.monitor.jsonPathOperator) {
                this.monitor.jsonPathOperator = "==";
            }

            // Get the game list from server
            if (this.monitor.type === "gamedig") {
                this.$root.getSocket().emit("getGameList", (res) => {
                    if (res.ok) {
                        this.gameList = res.gameList;
                    } else {
                        this.$root.toastError(res.msg);
                    }
                });
            }

            // Set default database connection string if empty or it is a template from another database monitor type
            for (let monitorType in this.connectionStringTemplates) {
                if (this.monitor.type === monitorType) {
                    let isTemplate = false;
                    for (let key in this.connectionStringTemplates) {
                        if (this.monitor.databaseConnectionString === this.connectionStringTemplates[key]) {
                            isTemplate = true;
                            break;
                        }
                    }
                    if (!this.monitor.databaseConnectionString || isTemplate) {
                        this.monitor.databaseConnectionString = this.connectionStringTemplates[monitorType];
                    }
                    break;
                }
            }

            // Reset conditions since condition variables likely change:
            if (oldType && newType !== oldType) {
                this.monitor.conditions = [];
            }
        },

        "monitor.subtype"(newSubtype, oldSubtype) {
            if (!oldSubtype && !this.monitor.protocol) {
                if (newSubtype === "ping") {
                    this.monitor.protocol = "ICMP";
                } else if (newSubtype === "dns") {
                    this.monitor.protocol = "UDP";
                } else if (newSubtype === "http") {
                    this.monitor.protocol = null;
                }
            }

            if (!oldSubtype && this.monitor.port === undefined) {
                if (newSubtype === "dns") {
                    this.monitor.port = "53";
                }
            }

            if (oldSubtype && newSubtype !== oldSubtype) {
                if (newSubtype === "ping") {
                    this.monitor.protocol = "ICMP";
                    this.monitor.port = "80";
                } else if (newSubtype === "dns") {
                    this.monitor.protocol = "UDP";
                    this.monitor.port = "53";
                } else if (newSubtype === "http") {
                    this.monitor.protocol = null;
                }
            }

            if (newSubtype === "http") {
                if (this.monitor.keyword) {
                    this.monitor.responsecheck = "keyword";
                } else if (this.monitor.expectedValue) {
                    this.monitor.responsecheck = "json-query";
                } else {
                    this.monitor.responsecheck = null;
                }
            }
        },

        "monitor.responsecheck"(newSubtype) {
            if (newSubtype !== "keyword") {
                this.monitor.keyword = null;
            }
            if (newSubtype !== "json-query") {
                this.monitor.expectedValue = null;
            }
        },

        currentGameObject(newGameObject, previousGameObject) {
            if (!this.monitor.port || (previousGameObject && previousGameObject.options.port === this.monitor.port)) {
                this.monitor.port = newGameObject.options.port;
            }
            this.monitor.game = newGameObject.keys[0];
        },

        "monitor.ignoreTls"(newVal) {
            if (newVal) {
                this.monitor.expiryNotification = false;
            }
        },
    },
    mounted() {
        this.init();

        let acceptedStatusCodeOptions = ["100-199", "200-299", "300-399", "400-499", "500-599"];

        let acceptedWebsocketCodeOptions = [];

        let dnsresolvetypeOptions = ["A", "AAAA", "CAA", "CNAME", "MX", "NS", "PTR", "SOA", "SRV", "TXT"];
        const globalpingdnsresolvetypeoptions = [
            "A",
            "AAAA",
            "ANY",
            "CNAME",
            "DNSKEY",
            "DS",
            "HTTPS",
            "MX",
            "NS",
            "NSEC",
            "PTR",
            "RRSIG",
            "SOA",
            "SRV",
            "SVCB",
            "TXT",
        ];

        let kafkaSaslMechanismOptions = ["None", "plain", "scram-sha-256", "scram-sha-512", "aws"];

        for (let i = 100; i <= 999; i++) {
            acceptedStatusCodeOptions.push(i.toString());
        }

        for (let i = 1000; i <= 4999; i++) {
            acceptedWebsocketCodeOptions.push(i.toString());
        }

        this.acceptedWebsocketCodeOptions = acceptedWebsocketCodeOptions;
        this.acceptedStatusCodeOptions = acceptedStatusCodeOptions;
        this.dnsresolvetypeOptions = dnsresolvetypeOptions;
        this.globalpingdnsresolvetypeoptions = globalpingdnsresolvetypeoptions;
        this.kafkaSaslMechanismOptions = kafkaSaslMechanismOptions;
    },
    methods: {
        // Read the visible headings when opening the menu so every monitor type
        // uses the same conditions as its fields, including subtype changes.
        collectSections(open) {
            if (open) {
                this.sections = Array.from(this.$refs.fields.querySelectorAll(".editor-section-title"));
            }
        },
        focusSection(event) {
            const target = this.sectionTarget;
            this.sectionTarget = null;
            this.sections = [];
            if (target?.isConnected) {
                event.preventDefault();
                target.focus({ preventScroll: true });
                target.scrollIntoView({ block: "start" });
            }
        },

        loadPM2ProcessList() {
            this.pm2ProcessLoading = true;
            this.pm2ProcessError = "";

            this.$root.getSocket().emit("getPM2ProcessList", (res) => {
                this.pm2ProcessLoading = false;

                if (!res.ok) {
                    this.pm2ProcessOptions = [];
                    this.pm2ProcessError = res.msg || "Unable to query PM2 process list.";
                    return;
                }

                this.pm2ProcessOptions = (res.processList || []).map((item) => {
                    return {
                        id: item.id,
                        name: item.name,
                        status: item.status,
                    };
                });

                const selectedProcess = this.pm2ProcessOptions.find(
                    (item) =>
                        item.id === this.monitor.system_service_name || item.name === this.monitor.system_service_name
                );

                // Convert a legacy numeric id to the stable process name without replacing a missing saved target.
                if (selectedProcess) {
                    this.monitor.system_service_name = selectedProcess.name;
                }
            });
        },

        /**
         * Name, host, chain and disabled state — a dropdown of names alone
         * cannot tell two "Mainnet" rows apart, or that one is switched off.
         * @param {object} network a web3 network from the list
         * @returns {string} the option label
         */
        web3NetworkOptionLabel(network) {
            const parts = [ network.name ];
            if (network.rpcHost) {
                parts.push(network.rpcHost);
            }
            if (network.chainId) {
                parts.push(`${this.$t("Chain ID")} ${network.chainId}`);
            }
            if (!network.active) {
                parts.push(this.$t("Disabled"));
            }
            return parts.join(" · ");
        },

        /**
         * Only active networks on the primary chain are valid fallback choices.
         * @param {object} network a Web3 network from the list
         * @returns {boolean} whether the option can be selected
         */
        web3FallbackNetworkEligible(network) {
            return Boolean(
                network.active
                && this.selectedWeb3Network
                && network.chainId
                && this.selectedWeb3Network.chainId
                && String(network.chainId) === String(this.selectedWeb3Network.chainId)
            );
        },

        setWeb3Fallback(index, value) {
            const ids = [...this.web3FallbackIds];
            ids.splice(index, 1, ...(value ? [Number(value)] : []));
            this.monitor.web3FallbackNetworkIds = ids;
            this.monitor.web3FallbackNetworkId = ids[0] ?? null;
        },

        moveWeb3FallbackUp(index) {
            const ids = [...this.web3FallbackIds];
            [ids[index - 1], ids[index]] = [ids[index], ids[index - 1]];
            this.monitor.web3FallbackNetworkIds = ids;
            this.monitor.web3FallbackNetworkId = ids[0] ?? null;
        },

        /**
         * Ask the chain how many decimals the token uses.
         *
         * Filled in rather than left to the operator because getting it wrong is
         * silent: a threshold off by a factor of ten either alerts constantly or
         * never at all, and nothing in the result would say which. It stays
         * editable for the contracts that do not answer, or answer oddly.
         * @returns {void}
         */
        lookUpDecimals() {
            const contract = (this.monitor.web3TokenContract || "").trim();

            if (!contract || !this.monitor.web3NetworkId) {
                return;
            }

            this.$root.getSocket().emit("web3TokenDecimals", { networkId: this.monitor.web3NetworkId, fallbackNetworkIds: this.web3FallbackIds }, contract, (res) => {
                if (res.ok) {
                    this.monitor.web3TokenDecimals = res.decimals;
                } else {
                    // Not fatal: the field is still there to be filled in by
                    // hand, so say what happened rather than block the form.
                    this.$root.toastError(res.msg);
                }
            });
        },

        /**
         * Make the call once, now, and show what came back.
         *
         * The two mistakes available here — calldata that reads the wrong
         * function, and a word index pointing at the wrong part of the result —
         * both produce a monitor that runs happily and reports a number that
         * means something else. Neither is visible without doing the read, so
         * the form offers to do it.
         * @returns {void}
         */
        testContractRead() {
            this.web3Reading = true;
            this.web3ReadResult = "";
            this.web3ReadError = "";

            this.$root.getSocket().emit(
                "web3ContractRead",
                { networkId: this.monitor.web3NetworkId, fallbackNetworkIds: this.web3FallbackIds },
                {
                    to: (this.monitor.web3CallTo || "").trim(),
                    data: (this.monitor.web3CallData || "").trim(),
                    offset: this.monitor.web3ValueOffset ?? 0,
                    type: this.monitor.web3ValueType,
                    decimals: this.monitor.web3ValueDecimals ?? 0,
                    blockTag: this.monitor.web3BlockTag,
                },
                (res) => {
                    this.web3Reading = false;

                    if (res.ok) {
                        // The raw result as well as the decoded value: a wrong
                        // word index is only obvious next to what came back.
                        this.web3ReadResult = this.$t("web3ReadResult", [ res.value, res.raw ]);
                    } else {
                        this.web3ReadResult = "";
                        this.web3ReadError = res.msg;
                    }
                }
            );
        },

        init() {
            if (this.isAdd) {
                this.monitor = {
                    ...monitorDefaults,
                    ping_count: 3,
                    ping_numeric: true,
                    packetSize: 56,
                    ping_per_request_timeout: 2,
                };

                if (this.$root.proxyList && !this.monitor.proxyId) {
                    const proxy = this.$root.proxyList.find((proxy) => proxy.default);

                    if (proxy) {
                        this.monitor.proxyId = proxy.id;
                    }
                }

                for (let i = 0; i < this.$root.notificationList.length; i++) {
                    if (this.$root.notificationList[i].isDefault === true) {
                        this.monitor.notificationIDList[this.$root.notificationList[i].id] = true;
                    }
                }
            } else if (this.isEdit || this.isClone) {
                this.$root.getSocket().emit("getMonitor", this.$route.params.id, (res) => {
                    if (res.ok) {
                        if (this.isClone) {
                            // Reset push token for cloned monitors
                            if (res.monitor.type === "push") {
                                res.monitor.pushToken = undefined;
                            }
                        }

                        this.monitor = res.monitor;

                        if (this.isClone) {
                            /*
                             * Cloning a monitor will include properties that can not be posted to backend
                             * as they are not valid columns in the SQLite table.
                             */
                            this.monitor.id = undefined; // Remove id when cloning as we want a new id
                            this.monitor.includeSensitiveData = undefined;
                            this.monitor.maintenance = undefined;
                            // group monitor fields
                            this.monitor.childrenIDs = undefined;
                            this.monitor.forceInactive = undefined;
                            this.monitor.path = undefined;
                            this.monitor.pathName = undefined;
                            this.monitor.screenshot = undefined;

                            this.monitor.name = this.$t("cloneOf", [this.monitor.name]);
                            this.$refs.tagsManager.newTags = this.monitor.tags.map((monitorTag) => {
                                return {
                                    id: monitorTag.tag_id,
                                    name: monitorTag.name,
                                    color: monitorTag.color,
                                    value: monitorTag.value,
                                    new: true,
                                };
                            });
                            this.monitor.tags = undefined;
                        }

                        if (this.monitor.type === "globalping" && this.monitor.subtype === "http") {
                            if (this.monitor.keyword) {
                                this.monitor.responsecheck = "keyword";
                            } else if (this.monitor.expectedValue) {
                                this.monitor.responsecheck = "json-query";
                            } else {
                                this.monitor.responsecheck = null;
                            }
                        }

                        // Handling for monitors that are created before 1.7.0
                        if (this.monitor.retryInterval === 0) {
                            this.monitor.retryInterval = this.monitor.interval;
                        }
                        // Handling for monitors that are missing/zeroed timeout
                        if (!this.monitor.timeout) {
                            if (this.monitor.type === "ping") {
                                // set to default
                                this.monitor.timeout = 10;
                            } else {
                                this.monitor.timeout = ~~(this.monitor.interval * 8) / 10;
                            }
                        }

                        if (this.monitor.type === "pm2") {
                            this.loadPM2ProcessList();
                        }
                    } else {
                        this.$root.toastError(res.msg);
                    }
                });
            }

            this.draftGroupName = null;
        },

        addKafkaProducerBroker(newBroker) {
            this.monitor.kafkaProducerBrokers.push(newBroker);
        },

        addRabbitmqNode(newNode) {
            this.monitor.rabbitmqNodes.push(newNode);
        },

        /**
         * Validate form input
         * @returns {boolean} Is the form input valid?
         */
        isInputValid() {
            if (this.monitor.body && (!this.monitor.httpBodyEncoding || this.monitor.httpBodyEncoding === "json")) {
                try {
                    JSON.parse(this.monitor.body);
                } catch (err) {
                    toast.error(this.$t("BodyInvalidFormatBecause", { error: err.message }));
                    return false;
                }
            }
            if (this.monitor.headers) {
                try {
                    JSON.parse(this.monitor.headers);
                } catch (err) {
                    toast.error(this.$t("HeadersInvalidFormatBecause", { error: err.message }));
                    return false;
                }
            }
            if (this.monitor.type === "docker") {
                if (this.monitor.docker_host == null) {
                    toast.error(this.$t("DockerHostRequired"));
                    return false;
                }
            }

            if (this.monitor.type === "rabbitmq") {
                if (this.monitor.rabbitmqNodes.length === 0) {
                    toast.error(this.$t("rabbitmqNodesRequired"));
                    return false;
                }
                if (
                    !this.monitor.rabbitmqNodes.every(
                        (node) => node.startsWith("http://") || node.startsWith("https://")
                    )
                ) {
                    toast.error(this.$t("rabbitmqNodesInvalid"));
                    return false;
                }
            }

            // Validate MQTT WebSocket Path pattern if present
            if (this.monitor.type === "mqtt" && this.monitor.mqttWebsocketPath) {
                const pattern = /^\/[A-Za-z0-9-_&()*+]*$/;
                if (!pattern.test(this.monitor.mqttWebsocketPath)) {
                    toast.error(this.$t("mqttWebsocketPathInvalid"));
                    return false;
                }
            }

            // Validate Globalping location if present
            if (this.monitor.type === "globalping" && this.monitor.location) {
                if (this.monitor.location.includes(",")) {
                    toast.error(this.$t("GlobalpingMultipleLocationsError"));
                    return false;
                }
            }

            // Validate hostname field input for various monitors
            if (
                ["dns", "port", "ping", "steam", "gamedig", "radius", "tailscale-ping", "smtp", "snmp", "ntp"].includes(
                    this.monitor.type
                ) &&
                this.monitor.hostname
            ) {
                let hostname = this.monitor.hostname.trim();

                if (this.monitor.type === "dns" && this.monitor.dns_resolve_type !== "PTR" && isIP(hostname)) {
                    toast.error(this.$t("hostnameCannotBeIP"));
                    return false;
                }

                // Root zone "." is valid for DNS but not recognized by isFQDN
                const isRootZone = this.monitor.type === "dns" && hostname === ".";
                if (
                    !isRootZone &&
                    !isFQDN(hostname, {
                        allow_wildcard: this.monitor.type === "dns",
                        require_tld: false,
                        allow_underscores: true,
                        allow_trailing_dot: true,
                    }) &&
                    !isIP(hostname)
                ) {
                    if (this.monitor.type === "dns") {
                        toast.error(this.$t("invalidDNSHostname"));
                    } else {
                        toast.error(this.$t("invalidHostnameOrIP"));
                    }
                    return false;
                }
            }

            // monitor type : url protocol restrictions
            // null is no restriction, as long as it is able to be parsed by new URL()
            const acceptList = {
                http: ["http:", "https:"],
                keyword: ["http:", "https:"],
                "json-query": ["http:", "https:"],
                "websocket-upgrade": ["ws:", "wss:"],
                "real-browser": null,
                mqtt: ["mqtt:", "mqtts:", "ws:", "wss:"],
            };

            if (this.monitor.type in acceptList) {
                const allowedProtocols = acceptList[this.monitor.type];

                try {
                    let url;

                    // Special handling for MQTT, because it was wrongly used hostname field to store the URL.
                    if (this.monitor.type === "mqtt") {
                        url = new URL(this.monitor.hostname);
                    } else {
                        url = new URL(this.monitor.url);
                    }

                    if (allowedProtocols && !allowedProtocols.includes(url.protocol)) {
                        toast.error(this.$t("invalidURL"));
                        return false;
                    }

                    // No empty hostname (mainly for non-http/ws URLs)
                    if (!url.host) {
                        toast.error(this.$t("invalidURL"));
                        return false;
                    }
                } catch (e) {
                    toast.error(this.$t("invalidURL"));
                    return false;
                }
            }

            return true;
        },

        resetToken() {
            this.monitor.pushToken = genSecret(pushTokenLength);
        },

        handleIntervalConfirm() {
            this.lowIntervalConfirmation.confirmed = true;
            this.submit();
        },

        /**
         * Submit the form data for processing
         * @returns {Promise<void>}
         */
        async submit() {
            this.processing = true;

            // Check user has confirmed use of low interval value. Only
            // do this if the interval value has changed since last save.
            if (
                this.lowIntervalConfirmation.editedValue &&
                (this.monitor.interval < 20 || this.monitor.retryInterval < 20) &&
                !this.lowIntervalConfirmation.confirmed
            ) {
                // The dialog will then re-call submit
                this.$refs.confirmLowIntervalValue.show();
                this.processing = false;
                return;
            }

            if (!this.monitor.name) {
                this.monitor.name = this.defaultFriendlyName;
            }

            if (!this.isInputValid()) {
                this.processing = false;
                return;
            }

            this.lowIntervalConfirmation.confirmed = false;
            this.lowIntervalConfirmation.editedValue = false;

            // Beautify the JSON format (only if httpBodyEncoding is not set or === json)
            if (this.monitor.body && (!this.monitor.httpBodyEncoding || this.monitor.httpBodyEncoding === "json")) {
                this.monitor.body = JSON.stringify(JSON.parse(this.monitor.body), null, 4);
            }

            const monitorTypesWithEncodingAllowed = ["http", "keyword", "json-query"];
            if (this.monitor.type && !monitorTypesWithEncodingAllowed.includes(this.monitor.type)) {
                this.monitor.httpBodyEncoding = null;
            }

            if (this.monitor.headers) {
                this.monitor.headers = JSON.stringify(JSON.parse(this.monitor.headers), null, 4);
            }

            if (this.monitor.hostname) {
                this.monitor.hostname = this.monitor.hostname.trim();
            }

            if (this.monitor.url) {
                this.monitor.url = this.monitor.url.trim();
            }

            if (["system-service", "pm2"].includes(this.monitor.type) && this.monitor.system_service_name) {
                this.monitor.system_service_name = this.monitor.system_service_name.trim();
            }

            if (this.monitor.databaseConnectionString) {
                this.monitor.databaseConnectionString = this.monitor.databaseConnectionString.trim();
            }

            if (this.monitor.type === "oracledb") {
                if (this.monitor.basic_auth_user) {
                    this.monitor.basic_auth_user = this.monitor.basic_auth_user.trim();
                }

                if (this.monitor.basic_auth_pass) {
                    this.monitor.basic_auth_pass = this.monitor.basic_auth_pass.trim();
                }
            }

            let createdNewParent = false;

            if (this.draftGroupName && this.monitor.parent === -1) {
                // Create Monitor with name of draft group
                const res = await new Promise((resolve) => {
                    this.$root.add(
                        {
                            ...monitorDefaults,
                            type: "group",
                            name: this.draftGroupName,
                            interval: this.monitor.interval,
                            active: false,
                        },
                        resolve
                    );
                });

                if (res.ok) {
                    createdNewParent = true;
                    this.monitor.parent = res.monitorID;
                } else {
                    this.$root.toastError(res.msg);
                    this.processing = false;
                    return;
                }
            }

            if (this.isAdd || this.isClone) {
                this.$root.add(this.monitor, async (res) => {
                    if (res.ok) {
                        await this.$refs.tagsManager.submit(res.monitorID);

                        // Start the new parent monitor after edit is done
                        if (createdNewParent) {
                            await this.startParentGroupMonitor();
                        }
                        this.processing = false;
                        this.$router.push("/dashboard/" + res.monitorID);
                    } else {
                        this.processing = false;
                    }

                    this.$root.toastRes(res);
                });
            } else {
                await this.$refs.tagsManager.submit(this.monitor.id);

                this.$root.getSocket().emit("editMonitor", this.monitor, (res) => {
                    this.processing = false;
                    this.$root.toastRes(res);
                    this.init();

                    // Start the new parent monitor after edit is done
                    if (createdNewParent) {
                        this.startParentGroupMonitor();
                    }
                });
            }
        },

        async startParentGroupMonitor() {
            await sleep(2000);
            await this.$root.getSocket().emit("resumeMonitor", this.monitor.parent, () => {});
        },

        /**
         * Added a Notification Event
         * Enable it if the notification is added in EditMonitor.vue
         * @param {number} id ID of notification to add
         * @returns {void}
         */
        addedNotification(id) {
            this.monitor.notificationIDList[id] = true;
        },

        /**
         * Added a Proxy Event
         * Enable it if the proxy is added in EditMonitor.vue
         * @param {number} id ID of proxy to add
         * @returns {void}
         */
        addedProxy(id) {
            this.monitor.proxyId = id;
        },

        /**
         * Added a Docker Host Event
         * Enable it if the Docker Host is added in EditMonitor.vue
         * @param {number} id ID of docker host
         * @returns {void}
         */
        addedDockerHost(id) {
            this.monitor.docker_host = id;
        },

        /**
         * Adds a draft group.
         * @param {string} draftGroupName The name of the draft group.
         * @returns {void}
         */
        addedDraftGroup(draftGroupName) {
            this.draftGroupName = draftGroupName;
            this.monitor.parent = -1;
        },

        // Clamp timeout
        clampTimeout(timeout) {
            // limit to 80% of interval, narrowly avoiding epsilon bug
            const maxTimeout = ~~(this.monitor.interval * 8) / 10;
            const clamped = Math.max(0, Math.min(timeout, maxTimeout));

            // 0 will be treated as 80% of interval
            return Number.isFinite(clamped) ? clamped : maxTimeout;
        },

        calculatePingInterval() {
            // If monitor.type is not "ping", simply return the configured interval
            if (this.monitor.type !== "ping") {
                return this.monitor.interval;
            }

            // Calculate the maximum theoretical time needed if every ping request times out
            const theoreticalTotal = this.monitor.ping_count * this.monitor.ping_per_request_timeout;

            // The global timeout (aka deadline) forces ping to terminate, so the effective limit
            // is the smaller value between deadline and theoreticalTotal
            const effectiveLimit = Math.min(this.monitor.timeout, theoreticalTotal);

            // Add a 10% margin to the effective limit to ensure proper handling
            const adjustedLimit = Math.ceil(effectiveLimit * 1.1);

            // If the calculated limit is lower than the minimum allowed interval, use the minimum interval
            if (adjustedLimit < this.minInterval) {
                return this.minInterval;
            }

            return adjustedLimit;
        },

        finishUpdateInterval() {
            if (this.monitor.type === "ping") {
                // Calculate the minimum required interval based on ping configuration
                const calculatedPingInterval = this.calculatePingInterval();

                // If the configured interval is too small, adjust it to the minimum required value
                if (this.monitor.interval < calculatedPingInterval) {
                    this.monitor.interval = calculatedPingInterval;

                    // Notify the user that the interval has been automatically adjusted
                    toast.info(this.$t("pingIntervalAdjustedInfo"));
                }
            } else {
                // Update timeout if it is greater than the clamp timeout
                let clampedValue = this.clampTimeout(this.monitor.interval);
                if (this.monitor.timeout > clampedValue) {
                    this.monitor.timeout = clampedValue;
                }
            }
        },

        // Check Domain
        // Do nothing if not checked
        checkDomain() {
            if (this.checkDomainDebounce != null) {
                clearTimeout(this.checkDomainDebounce);
            }

            if (!this.showDomainExpiryNotification) {
                this.domainExpiryUnsupportedReason = null;
                return;
            }

            this.checkDomainDebounce = setTimeout(() => {
                const { type, url, hostname, grpcUrl } = this.monitor;
                const data = {
                    type,
                    url,
                    hostname,
                    grpcUrl,
                };

                this.$root.getSocket().emit("checkDomain", data, (res) => {
                    if (!res.ok) {
                        this.domainExpiryUnsupportedReason = res.msgi18n ? this.$t(res.msg, res.meta) : res.msg;
                    } else {
                        this.domainExpiryUnsupportedReason = null;
                    }
                });
            }, 500);
        },
    },
};
</script>

<style lang="scss" scoped>

.monitor-editor {
    container-type: inline-size;
    max-width: 1240px;
    overflow-wrap: anywhere;

    /* Fade in without moving the sticky actions or a section jump in progress. */
    &.slide-fade-enter-from { transform: none; }
}

.monitor-editor-title {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    margin: 0 0 1rem;
    font-size: clamp(1.25rem, 3cqi, 1.5rem);

    span {
        line-height: var(--line-name);
        font-size: var(--text-name);
        font-weight: var(--weight-medium);
        color: var(--color-text-muted);
    }
}

.monitor-editor-grid {
    display: grid;
    align-items: start;
    grid-template-columns: minmax(0, 1fr) minmax(20rem, 0.82fr);
    gap: 1rem;
}

.monitor-editor-column {
    min-width: 0;
    padding: 0 1rem 1rem;

    :deep(input),
    :deep(select),
    :deep(textarea) {
        scroll-margin-block: calc(var(--app-header-height) + 1rem) 10rem;
    }

    > :last-child { margin-bottom: 0; }
}

.editor-section-title {
    display: flex;
    align-items: center;
    min-height: 3.25rem;
    margin: 1.25rem -1rem 0.875rem;
    padding: 0.625rem 1rem;
    border-block: 1px solid var(--color-border);
    background: var(--color-surface-subtle);
    scroll-margin-top: calc(var(--app-header-height) + 0.75rem);

    &:focus-visible {
        outline-offset: -2px;
    }
}

.monitor-editor-column > .editor-section-title:first-child {
    margin-top: 0;
    border-top: 0;
    border-radius: var(--radius-md) var(--radius-md) 0 0;
}

.editor-hint {
    margin-bottom: 0.625rem;
    color: var(--color-text-muted);
    font-size: 0.875rem;
}

.monitor-editor-actions {
    position: sticky;
    z-index: 10;
    bottom: var(--app-bottom-height, 0);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    margin-top: 1rem;
    padding: 0.625rem 1rem;

    .section-menu {
        min-width: 0;
    }
}

.monitor-save {
    flex: none;
    min-width: 7rem;
}

@container (max-width: 47rem) {
    .monitor-editor-grid { grid-template-columns: minmax(0, 1fr); }
}

@container (max-width: 32rem) {
    .monitor-editor-column {
        padding-inline: 0.75rem;
    }

    .editor-section-title {
        margin-inline: -0.75rem;
        padding-inline: 0.75rem;
    }

    .monitor-editor-actions {
        padding: 0.5rem;
        gap: 0.5rem;

        :deep(.gizmo-button) { padding-inline: 0.625rem; }
    }

    .monitor-save { min-width: 5.5rem; }
}

textarea {
    min-height: 200px;
}

/*
 * Checkbox help text belongs under its label, not beside it.
 *
 * The shared .gizmo-native-check recipe is a flex row, and most of the toggles
 * on this form put their help text in as a third child. That made every one of
 * them a two-column strip — the label squeezed into a narrow ragged column with
 * the explanation in another beside it, and "Domain Name Expiry Notification"
 * became three columns because it carries two help lines. Wrapping the help
 * onto its own full-width line gives the label the row it needs and lines the
 * explanation up under the words it explains.
 *
 * Only .gizmo-field-help is moved. Anything else a row carries inline — the
 * "default" badge and Edit link on a proxy row — keeps sitting beside the label.
 */
.gizmo-native-check {
    flex-wrap: wrap;
}

.gizmo-native-check > .gizmo-field-help {
    /* Clears the checkbox: 1rem box plus the recipe's 0.625rem gap. */
    flex-basis: 100%;
    margin-left: 1.625rem;
}

/*
 * A few toggles already put their help outside the row rather than inside it.
 * Both spellings should land in the same place, or the section gets two left
 * edges for the same kind of text.
 */
.gizmo-native-check + .gizmo-field-help {
    margin-left: 1.625rem;
}
</style>
