const { R } = require("redbean-node");
const { llmCredentialSummaries } = require("../utils/llm-credentials");

// The keys are engine names. Values are API fields required on the merged monitor.
const requirements = {
    "json-query": [ "url", "jsonPath", "expectedValue" ],
    "real-browser": [ "url" ],
    "websocket-upgrade": [ "url" ],
    "tailscale-ping": [ "hostname" ],
    "sip-options": [ "hostname", "port" ],
    smtp: [ "hostname", "port" ],
    ntp: [ "hostname", "port" ],
    steam: [ "hostname", "port" ],
    gamedig: [ "hostname", "game" ],
    docker: [ "dockerHostId", "dockerContainer" ],
    push: [ "pushToken" ],
    manual: [],
    pm2: [ "systemServiceName" ],
    "system-service": [ "systemServiceName" ],
    globalping: [ "subtype", "location" ],
    mqtt: [ "hostname", "port", "mqttTopic" ],
    rabbitmq: [ "rabbitmqNodes", "rabbitmqUsername", "rabbitmqPassword" ],
    "kafka-producer": [ "kafkaProducerBrokers", "kafkaProducerTopic", "kafkaProducerMessage" ],
    "grpc-keyword": [ "grpcUrl", "grpcProtobuf", "grpcServiceName", "grpcMethod", "grpcBody", "keyword" ],
    snmp: [ "hostname", "port", "snmpVersion", "snmpOid", "expectedValue" ],
    radius: [ "hostname", "port", "radiusUsername", "radiusPassword", "radiusSecret" ],
    mysql: [ "databaseConnectionString" ],
    postgres: [ "databaseConnectionString" ],
    sqlserver: [ "databaseConnectionString" ],
    oracledb: [ "databaseConnectionString", "basicAuthUser", "basicAuthPass" ],
    redis: [ "databaseConnectionString" ],
    mongodb: [ "databaseConnectionString" ],
};

const text = (column, options = {}) => ({ column, type: "string", writable: true, ...options });
const secret = (column) => text(column, { secret: true });
const flag = (column) => ({ column, type: "bool", writable: true });
const integer = (column) => ({ column, type: "int", writable: true });
const reference = (column) => ({ ...integer(column), nullable: true });
const fields = {
    proxyId: reference("proxy_id"),
    dockerHostId: reference("docker_host"),
    dockerContainer: text("docker_container"),
    remoteBrowserId: reference("remote_browser"),
    screenshotDelay: integer("screenshot_delay"),
    pushToken: secret("push_token"),
    manualStatus: { ...integer("manual_status"), enum: [ 0, 1, 2 ] },
    systemServiceName: text("system_service_name"),
    subtype: text("subtype", { enum: [ "http", "ping", "dns" ] }),
    location: text("location"),
    protocol: text("protocol"),
    headers: secret("headers"),
    body: secret("body"),
    httpBodyEncoding: text("http_body_encoding", { enum: [ "json", "form", "xml" ] }),
    authMethod: text("auth_method", { enum: [ null, "basic", "bearer", "mtls", "ntlm", "oauth2-cc" ] }),
    basicAuthUser: secret("basic_auth_user"),
    basicAuthPass: secret("basic_auth_pass"),
    bearerToken: secret("bearer_token"),
    authDomain: secret("auth_domain"),
    authWorkstation: secret("auth_workstation"),
    oauthClientId: secret("oauth_client_id"),
    oauthClientSecret: secret("oauth_client_secret"),
    oauthTokenUrl: secret("oauth_token_url"),
    oauthScopes: secret("oauth_scopes"),
    oauthAudience: secret("oauth_audience"),
    oauthAuthMethod: text("oauth_auth_method", { enum: [ "client_secret_basic", "client_secret_post" ] }),
    tlsCa: secret("tls_ca"),
    tlsCert: secret("tls_cert"),
    tlsKey: secret("tls_key"),
    cacheBust: flag("cache_bust"),
    expiryNotification: flag("expiry_notification"),
    domainExpiryNotification: flag("domain_expiry_notification"),
    retryOnlyOnStatusCodeFailure: flag("retry_only_on_status_code_failure"),
    saveResponse: flag("save_response"),
    saveErrorResponse: flag("save_error_response"),
    responseMaxLength: integer("response_max_length"),
    ipFamily: text("ip_family"),
    packetSize: integer("packet_size"),
    pingNumeric: flag("ping_numeric"),
    pingCount: integer("ping_count"),
    pingPerRequestTimeout: integer("ping_per_request_timeout"),
    expectedTlsAlert: text("expected_tls_alert"),
    smtpSecurity: text("smtp_security", { enum: [ "secure", "starttls", "nostarttls" ] }),
    wsSubprotocol: secret("ws_subprotocol"),
    wsIgnoreSecWebsocketAcceptHeader: flag("ws_ignore_sec_websocket_accept_header"),
    jsonPath: text("json_path"),
    jsonPathOperator: text("json_path_operator", { enum: [ "==", "!=", ">", ">=", "<", "<=", "contains" ] }),
    expectedValue: text("expected_value"),
    conditions: { column: "conditions", type: "jsonArray", items: { type: "object" }, writable: true },
    mqttTopic: text("mqtt_topic"),
    mqttUsername: secret("mqtt_username"),
    mqttPassword: secret("mqtt_password"),
    mqttSuccessMessage: text("mqtt_success_message"),
    mqttCheckType: text("mqtt_check_type", { enum: [ "keyword", "json-query" ] }),
    mqttWebsocketPath: secret("mqtt_websocket_path"),
    databaseConnectionString: secret("database_connection_string"),
    databaseQuery: secret("database_query"),
    grpcUrl: secret("grpc_url"),
    grpcProtobuf: secret("grpc_protobuf"),
    grpcServiceName: text("grpc_service_name"),
    grpcMethod: text("grpc_method"),
    grpcBody: secret("grpc_body"),
    grpcEnableTls: flag("grpc_enable_tls"),
    radiusUsername: secret("radius_username"),
    radiusPassword: secret("radius_password"),
    radiusSecret: secret("radius_secret"),
    radiusCalledStationId: text("radius_called_station_id"),
    radiusCallingStationId: text("radius_calling_station_id"),
    snmpVersion: text("snmp_version", { enum: [ "1", "2c", "3" ] }),
    snmpOid: text("snmp_oid"),
    snmpV3Username: secret("snmp_v3_username"),
    rabbitmqNodes: { ...secret("rabbitmq_nodes"), type: "jsonArray" },
    rabbitmqUsername: secret("rabbitmq_username"),
    rabbitmqPassword: secret("rabbitmq_password"),
    kafkaProducerTopic: text("kafka_producer_topic"),
    kafkaProducerBrokers: { ...secret("kafka_producer_brokers"), type: "jsonArray" },
    kafkaProducerMessage: secret("kafka_producer_message"),
    kafkaProducerSaslOptions: secret("kafka_producer_sasl_options"),
    kafkaProducerSsl: flag("kafka_producer_ssl"),
    kafkaProducerAllowAutoTopicCreation: flag("kafka_producer_allow_auto_topic_creation"),
    game: text("game"),
    gamedigToken: secret("gamedig_token"),
    gamedigGivenPortOnly: flag("gamedig_given_port_only"),
    ntpStratumThreshold: integer("ntp_stratum_threshold"),
    ntpTimeOffsetThreshold: integer("ntp_time_offset_threshold"),
    ntpRootDispersionThreshold: integer("ntp_root_dispersion_threshold"),
};
for (const field of Object.values(fields)) {
    field.strict = true;
}

/**
 * Prevent a PATCH redirecting saved credentials to a new destination.
 * @param {object} bean original row
 * @param {object} changes proposed columns
 * @throws {Error} when existing credentials would be redirected
 * @returns {void}
 */
function checkDestination(bean, changes) {
    const targets = [ "type", "url", "hostname", "port", "oauth_token_url", "database_connection_string",
        "grpc_url", "rabbitmq_nodes", "kafka_producer_brokers", "proxy_id" ];
    if (!targets.some((key) => key in changes && changes[key] !== bean[key])) {
        return;
    }
    const credentials = [ "headers", "body", "basic_auth_pass", "bearer_token", "oauth_client_secret", "tls_key",
        "mqtt_password", "radius_password", "radius_secret", "rabbitmq_password", "kafka_producer_sasl_options",
        "grpc_body", "gamedig_token", "ws_subprotocol", "llm_api_key" ];
    const retained = credentials.filter((column) => bean[column] && !(column in changes));
    if (retained.some((column) => {
        // The UI stores this placeholder even on non-Kafka monitors.
        if (column === "kafka_producer_sasl_options") {
            try {
                return JSON.parse(bean[column])?.mechanism !== "None";
            } catch {
                return true;
            }
        }
        return true;
    })) {
        throw new Error("Clear or resubmit credentials and private payloads before changing destination");
    }
}

/**
 * Validate JSON without including parser excerpts from credentials in errors.
 * @param {string} value encoded value
 * @param {string} name field name
 * @throws {Error} for malformed JSON or a non-object value
 * @returns {void}
 */
function checkObject(value, name) {
    let parsed;
    try {
        parsed = JSON.parse(value);
    } catch {
        parsed = null;
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error(name + " must be a JSON object string");
    }
}

/**
 * Validate after merging PATCH fields, before storing or scheduling a check.
 * @param {object} bean monitor
 * @param {object} changes storage columns
 * @param {object} definitions API field table
 * @param {boolean} full validate all stored references for previews
 * @returns {Promise<void>}
 */
async function validateConfig(bean, changes, definitions, full = false) {
    for (const [ column, table ] of [ [ "proxy_id", "proxy" ], [ "docker_host", "docker_host" ], [ "remote_browser", "remote_browser" ] ]) {
        if (bean[column] != null && (full || column in changes || "type" in changes)) {
            const owned = await R.findOne(table, "id = ? AND user_id = ?", [ bean[column], bean.user_id ]);
            if (!owned) {
                throw new Error("No such " + table);
            }
        }
    }
    if ((full || "llm_credential_id" in changes) && bean.llm_credential_id && !(await llmCredentialSummaries()).some((item) => item.id === bean.llm_credential_id && item.monitorUsable)) {
        throw new Error("No usable AI credential with this ID");
    }
    // Existing UI monitors can use older defaults. A metadata-only PATCH
    // must not require re-entering their transport settings.
    if (!full && Object.keys(changes).every((key) => [ "name", "description", "active", "parent", "interval", "retry_interval", "maxretries", "resend_interval" ].includes(key))) {
        return;
    }
    if (changes.type && requirements[bean.type] && !bean.timeout) {
        bean.timeout = bean.type === "snmp" ? 5 : bean.type === "kafka-producer" ? 1 : Math.max(1, Math.floor(bean.interval * 0.8));
    }
    if ([ "snmp", "json-query" ].includes(bean.type) && !bean.json_path_operator) {
        bean.json_path_operator = "==";
    }
    if (bean.type === "mqtt" && bean.mqtt_success_message == null) {
        bean.mqtt_success_message = "";
    }
    const required = [ ...(requirements[bean.type] || []) ];
    const auth = {
        basic: [ "basicAuthUser", "basicAuthPass" ],
        bearer: [ "bearerToken" ],
        mtls: [ "tlsCert", "tlsKey" ],
        ntlm: [ "basicAuthUser", "basicAuthPass" ],
        "oauth2-cc": [ "oauthTokenUrl", "oauthClientId", "oauthClientSecret" ],
    };
    const credentials = auth[bean.auth_method] || [];
    if (full || changes.type || changes.auth_method || credentials.some((name) => fields[name].column in changes)) {
        required.push(...credentials);
    }
    if (bean.auth_method === "oauth2-cc" && !bean.oauth_auth_method) {
        bean.oauth_auth_method = "client_secret_basic";
    }
    if (bean.type === "globalping") {
        required.push(bean.subtype === "http" ? "url" : "hostname");
        if (bean.location?.includes(",")) {
            throw new Error("Specify a single Globalping location");
        }
    }
    if (bean.type === "snmp") {
        required.push(bean.snmp_version === "3" ? "snmpV3Username" : "radiusPassword");
    }
    if (bean.type === "mqtt" && bean.mqtt_check_type === "json-query") {
        required.push("jsonPath", "expectedValue");
    }
    for (const name of required) {
        const value = bean[definitions[name].column];
        if (name === "port" && !(value >= 1 && value <= 65535)) {
            throw new Error("Invalid port");
        }
        if (value == null || !String(value).trim()) {
            throw new Error(name + " is required for " + bean.type);
        }
    }
    if (required.includes("url")) {
        const protocols = bean.type === "websocket-upgrade" ? [ "ws:", "wss:", "http:", "https:" ] : [ "http:", "https:" ];
        if (!URL.canParse(bean.url) || !protocols.includes(new URL(bean.url).protocol)) {
            throw new Error("Invalid monitor URL");
        }
    }
    if (changes.rabbitmq_nodes) {
        for (const node of JSON.parse(changes.rabbitmq_nodes)) {
            if (!URL.canParse(node) || ![ "http:", "https:" ].includes(new URL(node).protocol)) {
                throw new Error("Invalid RabbitMQ node URL");
            }
        }
    }
    if (changes.push_token != null && bean.type !== "push") {
        throw new Error("pushToken is only valid for push monitors");
    }
    if (changes.type && bean.type !== "push") {
        bean.push_token = null;
    }
    if (changes.push_token != null) {
        if (!/^[a-zA-Z0-9_-]{32}$/.test(changes.push_token)) {
            throw new Error("pushToken must be 32 URL-safe characters");
        }
        if (await R.findOne("monitor", "push_token = ? AND id <> ?", [ changes.push_token, bean.id || 0 ])) {
            throw new Error("pushToken is unavailable");
        }
    }
    for (const name of [ "headers", "kafkaProducerSaslOptions", "grpcBody" ]) {
        const value = changes[fields[name].column];
        if (value) {
            checkObject(value, name);
        }
    }
    if (changes.body && (!bean.http_body_encoding || bean.http_body_encoding === "json")) {
        try {
            JSON.parse(changes.body);
        } catch {
            throw new Error("body must contain valid JSON");
        }
    }
    if (bean.type === "mongodb" && bean.database_query) {
        checkObject(bean.database_query, "databaseQuery");
    }
    if (bean.type === "kafka-producer" && !bean.kafka_producer_sasl_options) {
        bean.kafka_producer_sasl_options = JSON.stringify({ mechanism: "None" });
    }
    if (bean.type === "docker" && !/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(bean.docker_container)) {
        throw new Error("Invalid dockerContainer");
    }
}

module.exports = { fields, requirements, validateConfig, checkDestination };
