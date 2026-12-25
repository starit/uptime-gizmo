# REST API

The dashboard still uses Socket.IO. **`/api/v1` is a separate HTTP API** for
scripts, CI, controllers, and agents; it does not replace the UI.

The API is still a beta contract. Prefer additive assumptions, read the OpenAPI
document served by the instance you are calling, and expect a documented change
between beta releases rather than assuming every beta has the same fields.

Two references are generated from the running server:

- **User menu → API Documentation** renders the implemented routes in the UI.
- `GET /api/v1/openapi.json` returns OpenAPI 3.1 and requires no key.

Unknown paths below `/api/v1` return a JSON `404`, not the single-page
application's HTML.

## Authentication and permissions

Management endpoints require a valid API key. A web login password cannot
substitute for a key. If authentication is disabled in Settings, API keys
are disabled too and management requests return `401`. Enable authentication
before creating a key. The OpenAPI document stays public. These rules apply
to `/api/v1` only. The metrics endpoint keeps its existing access settings.

Create a key in **Settings → API Keys**. New keys are **read-only** unless you
turn that off. Send the key as the HTTP Basic password; the username is ignored:

```bash
export UPTIME_GIZMO_URL=https://uptime.example.com
export UPTIME_GIZMO_API_KEY=uk1_...

curl -sS -u "api:$UPTIME_GIZMO_API_KEY" \
  "$UPTIME_GIZMO_URL/api/v1/whoami"
```

`whoami` reports the account that owns the key and whether it may write:

```json
{
  "ok": true,
  "data": {
    "userID": 1,
    "readOnly": true
  }
}
```

| Response | Meaning |
| --- | --- |
| `400` | A query or body was rejected; read `error.message` |
| `401` | Missing, expired, inactive, or wrong key, disabled account, or API keys disabled |
| `403` | The key is read-only for a write operation or the instance disallows the integration |
| `404` | The route or an accessible resource does not exist |
| `409` | An integration is still in use or multiple tag values make the request ambiguous |
| `429` | The source or key exceeded its rate limit; honour `Retry-After` when present |

Leave a key read-only unless its holder must change monitoring. A writable key
can create a monitor whose first result sends notifications, alter where alerts
go, and delete resources.

### Response shape

Application routes use an envelope:

```json
{ "ok": true, "data": {} }
```

Management API errors include a code and a message.

```json
{
  "ok": false,
  "error": {
    "code": "invalid_request",
    "message": "What was rejected"
  }
}
```

Read-only denials and per-key rate limits also retain the legacy `msg` field.
Monitor lists add `page` beside `data`, recent changes add `window`, and an
idempotent monitor create returns `200` with `replayed: true` on a match.

### Rate limits

Guessing a key and using a valid one consume separate in-memory limits:

| Limit | Counted against | Spent when | Default |
| --- | --- | --- | --- |
| Failed authentication | Source address | A key is rejected | 20 per minute |
| Authenticated throughput | API key | Any authenticated request; each id in a batch configuration preview, update, pause or resume | 60 per minute |

A valid key does not spend the failed-authentication bucket. One valid key also
cannot spend another key's throughput. Both limits are per server process.

| Variable | Effect |
| --- | --- |
| `UPTIME_GIZMO_API_RATE_LIMIT_PER_MINUTE` | Positive integer request allowance for each key; default 60 |
| `UPTIME_GIZMO_API_RATE_LIMIT_UNLIMITED_KEY_IDS` | Comma-separated key ids exempt from throughput limiting |

The key id is the number in its prefix: `uk2_…` is key `2`. Exempt only a key
belonging to a trusted controller the instance is operated by, not an ordinary
busy client.

## Configuration backup is not a REST API

Beta.5 configuration backup is available only to an administrator in
**Settings → Backup**. It is intentionally **not** part of
`/api/v1`, the OpenAPI document, MCP, or the agent skills.

The browser obtains a short-lived, random, single-use ticket over its
authenticated Socket.IO session after checking the administrator's current
password. It then uses private `/api/internal/configuration-export` or
`/api/internal/configuration-import` transfer endpoints. Those routes are UI
implementation details, not a supported automation contract: an API key cannot
mint their ticket, and clients must not depend on them.

This boundary is deliberate. A configuration archive can contain notification
tokens, monitor passwords, proxy credentials, AI keys, and RPC URLs. It does not
contain user password hashes, 2FA configuration, personal API keys, or history,
but it is still a sensitive file. For scope and the supported workflow, see
[Backup](backup.md).

## Endpoint map

Every route below requires authentication except `GET /api/v1/openapi.json`.
Every `POST`, `PATCH`, and `DELETE` requires a writable key.

### Current state and history

| Method and path | Returns |
| --- | --- |
| `GET /api/v1/whoami` | Calling account id and read-only state |
| `GET /api/v1/overview` | Every monitor's current state, state start, last check, ping, 24-hour uptime, and TLS certificate fields |
| `GET /api/v1/overview?since=<unix-seconds>` | Only the monitors checked since that moment |
| `GET /api/v1/incidents/active` | Active monitors currently down or pending; paused monitors are omitted |
| `GET /api/v1/changes?hours=24&limit=500` | Heartbeats marked important, newest first |
| `GET /api/v1/monitors/{id}/uptime?window=24h` | Rolled-up uptime and latency buckets, oldest first |
| `GET /api/v1/monitors/{id}/heartbeats?limit=100` | Individual checks and their messages, newest first |

`changes` defaults to 24 hours and 500 rows. Lookback is capped at 168 hours,
and the response's `window.capped` and `window.truncated` flags say when the
answer was bounded. On overview rows and active incidents, `since` is the UTC
time of the first retained heartbeat in the current run of identical statuses.
A pending retry can start a new run without appearing in `changes`. A repeated
alert for the same status leaves `since` unchanged. Monitors with no checks have
`since: null` in the overview.

`since` takes a non-negative Unix timestamp in whole seconds, for example
`1788566400`. Milliseconds, fractions, scientific notation, and date strings are
rejected.

Use it for incremental polling:

- Omit `since` to return every monitor.
- Include it to return only monitors checked after that timestamp.
- Do not treat an omitted monitor as deleted. It may simply have had no check in
  the requested period.
- A monitor that has never run is not included in a `since` response.

A monitor that completed a TLS check carries `certValid` and `certExpiresAt`.
The latter is the certificate's own `notAfter`; compute expiry from that
timestamp instead of caching a days-remaining count. Both values are `null`
when no certificate record is available.

Uptime `window` is one of `3h`, `6h`, `24h`, `7d`, `30d`, `1y`. The response
states the chosen `bucket` and `bucketSeconds`. A point with `uptime: null` means
no check ran in that bucket, not that every check failed. The same rule applies
to an empty window's `summary`. A never-checked monitor returns an empty
`points` array rather than a `404`.

Heartbeat `limit` defaults to 100 and must be an integer from 1 through 500.
Each row includes `status`, `time`, `ping`, `message`, `important`, and
`duration`.

### Inventory and safe projections

| Method and path | Notes |
| --- | --- |
| `GET /api/v1/monitors` | Cursor-paginated monitor configuration |
| `GET /api/v1/monitors/{id}` | One monitor |
| `GET /api/v1/tags` | Tags |
| `GET /api/v1/maintenances` | Maintenance windows with status, next timeslots, and links; see [Maintenance windows](#maintenance-windows) |
| `GET /api/v1/status-pages` | Status pages; read-only |
| `GET /api/v1/notifications` | Channel id, name, provider type, enabled state, and default state |
| `GET /api/v1/notification-providers` | Live provider names and, where available, form field definitions |
| `GET /api/v1/monitors/{id}/notifications` | Channels attached to one monitor, including disabled channels |
| `GET /api/v1/proxies` | Safe proxy fields; password omitted |
| `GET /api/v1/docker-hosts` | Safe Docker host fields; daemon connection omitted |
| `GET /api/v1/remote-browsers` | Names only; endpoint omitted |
| `GET /api/v1/web3-networks` | EVM network id, name, chain id, host, and state; RPC URL omitted |
| `GET /api/v1/ai-credentials` | Credential id, name, provider, model, and monitor usability; API key omitted |

Monitor pagination defaults to 100 and is capped at 500. Follow
`page.nextCursor` while `page.hasMore` is true:

```bash
curl -sS -u "api:$UPTIME_GIZMO_API_KEY" \
  "$UPTIME_GIZMO_URL/api/v1/monitors?limit=100&cursor=0"
```

Credential-bearing resources deliberately return only safe projections. A
readable API key cannot recover notification config, proxy passwords, Docker
daemon addresses, browser endpoints, Web3 RPC URLs, or AI keys.

## Managing integrations

For each collection below, use `POST` to create, then `GET`, `PATCH` or
`DELETE` on `/api/v1/{collection}/{id}`. Writes require a writable key.
A referenced integration returns `409` on deletion, including Web3 fallbacks.
Update or detach its monitors first. Use `null` to clear an optional reference.

| Collection | Create fields | Monitor reference |
| --- | --- | --- |
| `proxies` | `protocol`, `host`, `port`, optional `active`, `auth`, `username`, `password` | `proxyId` |
| `docker-hosts` | `name`, `dockerType` (`socket` or `tcp`), `dockerDaemon` | `dockerHostId` |
| `remote-browsers` | `name`, `url` | `remoteBrowserId` |
| `web3-networks` | `name`, `rpcUrl`, optional `active` | `web3NetworkId`, `web3FallbackNetworkIds` |

Authenticated proxies require both username and password. When changing the
proxy target or username, supply the password again or clear it and turn off
authentication. A new RPC URL is probed for its chain ID. To change chains,
create a different network.

## Monitor writes

Writable monitor routes are:

| Method and path | Behaviour |
| --- | --- |
| `POST /api/v1/monitors` | Create and, when active, begin checking |
| `PATCH /api/v1/monitors/{id}` | Partial update. Paused monitors stay paused unless explicitly enabled. |
| `POST /api/v1/monitors/validate` | Validate a new monitor without saving |
| `POST /api/v1/monitors/{id}/validate` | Validate a saved monitor with optional changes |
| `POST /api/v1/monitors/test` | Test connectivity for a new configuration |
| `POST /api/v1/monitors/{id}/test` | Test connectivity for a saved monitor with optional changes |
| `POST /api/v1/monitors/batch` | Preview or apply shared settings to 1–50 monitors |
| `POST /api/v1/monitors/{id}/pause` | Idempotently stop checking |
| `POST /api/v1/monitors/{id}/resume` | Idempotently resume checking |
| `POST /api/v1/monitors/pause` | Idempotently stop checking up to 50 monitors |
| `POST /api/v1/monitors/resume` | Idempotently resume checking up to 50 monitors |
| `DELETE /api/v1/monitors/{id}` | Delete the monitor; group child policy is explicit |

The accepted monitor types are generated into `MonitorInput.type` in the live
OpenAPI document. In addition to HTTP, keyword, ping, port, DNS, groups, Web3
and LLM monitors, the API accepts these types.

| Type | Required configuration | Notes |
| --- | --- | --- |
| `json-query` | `url`, `jsonPath`, `expectedValue` | — |
| `real-browser` | `url` | Optional `remoteBrowserId` and `screenshotDelay` in ms. |
| `websocket-upgrade` | `url` | — |
| `tailscale-ping` | `hostname` | — |
| `sip-options` | `hostname`, `port` | — |
| `smtp` | `hostname`, `port` | — |
| `ntp` | `hostname`, `port` | — |
| `steam` | `hostname`, `port` | — |
| `gamedig` | `hostname`, `game` | — |
| `docker` | `dockerHostId`, `dockerContainer` | Use the ID from `GET /api/v1/docker-hosts`. |
| `push` | `pushToken` | Supply a unique random 32-character URL-safe token. It is never returned. |
| `manual` | — | Set `manualStatus` to 0 (down), 1 (up) or 2 (pending). |
| `pm2` | `systemServiceName` | — |
| `system-service` | `systemServiceName` | — |
| `globalping` | `subtype`, `location` | Use `url` for `http`, `hostname` for `ping` or `dns`. |
| `mqtt` | `hostname`, `port`, `mqttTopic` | Use `mqttSuccessMessage` or set `mqttCheckType` to `json-query` with `jsonPath` and `expectedValue`. |
| `rabbitmq` | `rabbitmqNodes`, `rabbitmqUsername`, `rabbitmqPassword` | Supply nodes as an array of URLs. |
| `kafka-producer` | `kafkaProducerBrokers`, `kafkaProducerTopic`, `kafkaProducerMessage` | Brokers are an array of strings. Supply `kafkaProducerSaslOptions` as a JSON object string. |
| `grpc-keyword` | `grpcUrl`, `grpcProtobuf`, `grpcServiceName`, `grpcMethod`, `grpcBody`, `keyword` | Use a JSON object string for `grpcBody`. |
| `snmp` | `hostname`, `port`, `snmpVersion`, `snmpOid`, `expectedValue` | Use `radiusPassword` for the community or `snmpV3Username` for v3. Use `jsonPath` to select a value if needed. |
| `radius` | `hostname`, `port`, `radiusUsername`, `radiusPassword`, `radiusSecret` | — |
| `mysql` | `databaseConnectionString` | Use `radiusPassword` for the separate password. |
| `postgres` | `databaseConnectionString` | — |
| `sqlserver` | `databaseConnectionString` | — |
| `oracledb` | `databaseConnectionString`, `basicAuthUser`, `basicAuthPass` | — |
| `redis` | `databaseConnectionString` | — |
| `mongodb` | `databaseConnectionString` | `databaseQuery` is a JSON object encoded as a string. |

Use `MonitorInput` for optional settings, including HTTP authentication,
TLS, ping, SMTP, conditions and response capture. Send `headers` as a JSON
object string and `body` as text matching `httpBodyEncoding`. Passwords,
tokens, headers, request bodies, TLS material, database connection strings
and queries are write-only. Omit these on ordinary patches. When changing
the destination, clear or resubmit the relevant private fields. Monitor
URLs and hostnames are generally readable. Keep secrets out of them.
Monitor responses return `url: null` for embedded login credentials, Push
targets and common credential parameters such as `token`, `api_key` and
`signature`. Custom URL paths and parameter names can still reveal secrets.
Omit `url` on PATCH to keep the stored target.

Use a least-privilege database account. Checks execute the supplied query.
Create monitors with `active: false` to review settings before running checks.

```bash
curl -sS -u "api:$UPTIME_GIZMO_API_KEY" \
  -X POST -H 'Content-Type: application/json' \
  -d '{
    "name": "Checkout API",
    "type": "http",
    "url": "https://checkout.example.com/health",
    "interval": 60,
    "externalRef": "terraform:checkout-api"
  }' \
  "$UPTIME_GIZMO_URL/api/v1/monitors"
```

`name` and `type` are required on create. Defaults supply 60-second check and
retry intervals when omitted. DNS monitors require a hostname and
`dnsResolveServer`. The record type defaults to A and the port to 53.
A new HTTP monitor needs a valid HTTP or HTTPS URL. A keyword monitor
also needs a keyword. The complete writable field list, type-specific
enums, and request schema are in `MonitorInput`; use that schema instead of
copying a field list into a client.

Web3 monitors may set `web3FallbackNetworkIds` to an ordered array of up to 10
unique active network IDs returned by `GET /api/v1/web3-networks`. Each must
differ from `web3NetworkId`, belong to the caller, and have the same chain ID.
Send `[]` in a `PATCH` to clear the pool. RPC failures try each network in order
within one timeout budget; valid threshold failures are not retried.
The legacy `web3FallbackNetworkId` remains supported: writing it replaces the
pool with one entry, and `null` clears it. If both fields are supplied, the array
takes precedence. Responses include the array and its first entry in the legacy field.

### Idempotent provisioning with `externalRef`

`externalRef` is an optional caller-owned correlation key. It is unique inside
the instance, immutable after create, 1–128 characters, starts with an
ASCII letter or digit, and otherwise accepts letters, digits, `:`, `.`, `_`,
and `-`.

- The first `POST` returns `201` and creates a monitor.
- Repeating the same `POST` with the same `externalRef` returns the existing
  monitor with `200` and `replayed: true`, including when two creates race.
- `GET /api/v1/monitors?externalRef=terraform:checkout-api` returns zero or one
  matching monitor.
- `PATCH` cannot change or clear the reference.

This makes a retry safe, but it does not reconcile fields automatically. If a
replayed monitor needs to match a changed desired state, follow with `PATCH`.

### Public-only deployments

With `UPTIME_GIZMO_CLOUD_PUBLIC_TARGETS=true`, outbound monitor writes,
resumes and tests are limited to direct public HTTP GET or HEAD targets
on allowed ports. Proxies and OAuth client-credential flows are excluded.
HTTP tests check resolved addresses when opening the connection. In this
mode, proxy, Docker host, remote browser and Web3 network configurations
can be listed and removed but cannot be created or edited through v1.
Existing self-hosted installations without this flag retain private targets.

### Validate and test before saving

All five preview, test and batch operations require a writable key. For a new
monitor, send a create body. For an existing monitor, send a partial update
or `{}` to use the stored settings. Validation checks the merged configuration,
including target fields and integration references. These operations reject
unknown fields. A successful validation returns `data.valid` and a redacted
preview. It does not check target availability or reserve an `externalRef`.

The OpenAPI document uses `Monitor` for stored monitors and `MonitorDraft` for
new previews, where `id` is null. Unused transport fields can be null in either
response. Use the request schema to check which fields accept null on write.

An ordinary `PATCH` checks the fields you send. It rejects blank names, negative
timeouts or retry counts, and reversed status ranges such as `500-200`. A change
to the target also checks the transport settings. You can still rename a legacy
monitor with incomplete target settings.

```bash
curl -sS -u "api:$UPTIME_GIZMO_API_KEY" -H 'Content-Type: application/json' \
  -d '{"name":"Checkout","type":"http","url":"https://checkout.example.com/health"}' \
  "$UPTIME_GIZMO_URL/api/v1/monitors/validate"
```

Connection tests contact the target with a five-second deadline. They do not
save a monitor, record heartbeats or send alerts. Check `data.connected` even
when the API returns HTTP 200. A failed connection includes a short `reason`.

| Types | What the test verifies |
| --- | --- |
| `http`, `keyword`, `json-query` | HEAD through the configured proxy if present. Any HTTP response counts as reachable. Inspect `data.status`. No redirects, application authentication, custom headers, body or content assertions. |
| `port`, `smtp`, `mqtt`, `websocket-upgrade`, `grpc-keyword` | TCP handshake with the configured target. Use `host:port` or `dns:///host:port` for gRPC. |
| `mysql`, `postgres`, `mongodb`, `redis` | TCP to a single host in a connection URL. Supported schemes are `mysql`, `postgres`, `postgresql`, `mongodb`, `redis` and `rediss`. |
| `sqlserver`, `oracledb` | TCP to a SQL Server string beginning with `Server=host,port` or `Data Source=host,port`, or Oracle `host:port/service`. Named instances and aliases are unsupported. |
| `rabbitmq`, `kafka-producer` | TCP to the first configured management URL or broker only. |
| `llm` | TCP to the model endpoint. No API key, prompt or inference request is sent. |
| `real-browser` | TCP to the remote browser service when configured, otherwise to the page host. No browser launch or page navigation. |
| `docker` | TCP to the daemon of an owned TCP host. No socket files or container API calls. |
| `dns` | One read-only lookup through the first configured resolver, which must be an explicit IP. The answer is neither stored nor returned. |
| `web3-balance`, `web3-rpc`, `web3-contract` | The primary endpoint answers `eth_chainId` with the expected chain. No contract call or failover. |
| Other types or unsupported endpoint formats | HTTP 422 with `unsupported_test`. Use validation to check the configuration. |

The 23 supported types use `data.method` to identify the probe. Where present,
`data.scope` names the component tested. TCP probes send zero application bytes.
They cannot verify TLS, authentication, queries, cluster health or delivery.
Multi-host database URLs, SRV discovery and socket overrides are unsupported.
HTTP and Web3 probes decline known `/api/push/{token}` paths because even a
HEAD request can record a heartbeat. Any network probe can appear in access
logs. Use `/validate` when you need to avoid network traffic.

These types remain validation-only for connection tests.

- `group`, `manual` and `push` have no outbound check to perform.
- `pm2`, `system-service`, `ping` and `tailscale-ping` rely on local services,
  command execution or special network privileges.
- `globalping` submits a measurement to an external service.
- `ntp`, `snmp`, `radius`, `sip-options`, `steam` and `gamedig` require protocol
  traffic or external lookups. Opening a UDP socket alone cannot prove reachability.

### Shared settings

```bash
curl -sS -u "api:$UPTIME_GIZMO_API_KEY" -H 'Content-Type: application/json' \
  -d '{"ids":[12,15],"patch":{"interval":120,"maxretries":2},"dryRun":true}' \
  "$UPTIME_GIZMO_URL/api/v1/monitors/batch"
```

Review `data.results` in request order. Repeat with `dryRun: false` to apply
the changes. Omitting `dryRun` also applies them. The live `MonitorBatchPatch`
schema lists allowed settings, including schedules, retries, group, proxy,
HTTP status ranges and response capture. Use individual updates for secrets,
targets and type changes, and pause/resume for execution state.

Every ID must be distinct and owned. An ownership, allowance or validation
failure leaves the entire batch untouched. After validation, each monitor is
saved independently. Only changed active monitors restart. Check
`data.summary.failed` and per-item errors. A `restart_failed` item has already
been saved, while a `save_failed` item has not. Earlier successes remain in place.

### Groups, pause, and delete

`parent` must identify a group visible to the caller and cannot create a cycle.
For operational state, prefer the idempotent `/pause` and `/resume` actions to a
generic patch.

To act on several monitors in one request, send their ids to the batch routes:

```bash
curl -sS -u "api:$UPTIME_GIZMO_API_KEY" \
  -X POST -H 'Content-Type: application/json' \
  -d '{"ids": [12, 15, 37]}' \
  "$UPTIME_GIZMO_URL/api/v1/monitors/pause"
```

- `ids` holds 1–50 distinct ids of monitors you own.
- The batch is checked before anything changes. If any id is not one of your
  monitors, the answer is `404` with those ids in `error.ids`, and nothing is
  paused.
- Each id counts as one request against the key's throughput allowance. A batch
  the remaining allowance cannot cover is a `429` that changes nothing; a batch
  larger than a whole minute's allowance is a `400`.
- Otherwise every monitor is handled and reported in `data.results`, in the
  order sent. `changed: false` means it was already in that state, and
  `ok: false` with an `error` means that one monitor failed while the rest
  went ahead. `data.summary` counts `changed`, `unchanged` and `failed`.
- Pausing a group does not pause its children; include their ids too.

For a deployment, a [maintenance window](#maintenance-windows) is usually the
better tool: its monitors keep checking and recording, and it ends in one step.

Deleting a group accepts `?children=unlink` (the default, children survive
without a parent) or `?children=delete` (remove the subtree). The response lists
the ids removed. Deleting any monitor silently stops watching that target, so
controllers should require an explicit destructive policy.

## Tags

| Method and path | Behaviour |
| --- | --- |
| `POST /api/v1/tags` | Create a tag |
| `PATCH /api/v1/tags/{id}` | Partial update |
| `DELETE /api/v1/tags/{id}` | Delete and detach from every monitor |
| `POST /api/v1/monitors/{monitorId}/tags` | Attach `{ "tagID": 3, "value": "prod" }` or update a single existing value |
| `DELETE /api/v1/monitors/{monitorId}/tags/{tagId}` | Detach without deleting the tag. Use `?value=prod` to select a specific value |

Send `"append": true` to keep existing values when attaching a different one.
Concurrent requests for the same value create a single link. Detaching removes
all copies of the selected value, including any duplicates from older versions.
If a tag already has multiple distinct values,
adding a new one without `append` or detaching without `value` returns `409`.
Use `?value=` to select the empty value.

Tags are instance-wide in the current schema. Deleting one reports how many
monitor links were removed.

## Notification channels

Beta.5 can create, update, delete, attach, detach, disable, and re-enable
notification channels over the API.

| Method and path | Behaviour |
| --- | --- |
| `GET /api/v1/notification-providers` | Discover valid `type` names and known fields |
| `POST /api/v1/notifications` | Create a channel |
| `PATCH /api/v1/notifications/{id}` | Merge a partial change over stored config |
| `DELETE /api/v1/notifications/{id}` | Delete and detach from all monitors |
| `POST /api/v1/monitors/{monitorId}/notifications` | Attach `{ "notificationID": 4 }`; idempotent |
| `DELETE /api/v1/monitors/{monitorId}/notifications/{notificationId}` | Detach only this monitor |

Create takes `name`, `type`, optional booleans `active` and `isDefault`, and a
provider-specific `config` object. Put channel controls only at the top level.
Use the monitor attachment endpoints for links. `config.applyExisting` is
rejected. Provider names come from the running server, so
avoid hard-coding a copied list. When `notification-providers` includes `fields`,
each field has enough metadata for a client to render the known form.

For example, discover the webhook fields first, then create it:

```bash
curl -sS -u "api:$UPTIME_GIZMO_API_KEY" \
  "$UPTIME_GIZMO_URL/api/v1/notification-providers"

curl -sS -u "api:$UPTIME_GIZMO_API_KEY" \
  -X POST -H 'Content-Type: application/json' \
  -d '{
    "name": "Operations webhook",
    "type": "webhook",
    "active": true,
    "config": {
      "webhookURL": "https://hooks.example.com/uptime",
      "httpMethod": "post",
      "webhookContentType": "json"
    }
  }' \
  "$UPTIME_GIZMO_URL/api/v1/notifications"
```

`config` travels **into** Uptime Gizmo but is never returned; for most providers
it contains a webhook URL, token, or password. `PATCH` merges over the stored
config, so renaming or disabling a channel does not require resending a secret
the API correctly refuses to reveal.

`active: false` stops status, certificate-expiry, and domain-expiry delivery for
the channel without removing any monitor links. Disabled channels remain in
list and attachment responses so they can be found and enabled again.

There is no REST endpoint to send a test notification in beta.5; use the normal
notification dialog when validating provider credentials.

## Maintenance windows

A maintenance window marks its monitors as intentionally quiet: checks record
status `3` instead of alerting, and linked status pages announce the window.

| Method and path | Behaviour |
| --- | --- |
| `GET /api/v1/maintenances` | Every window you own, ordered by title |
| `GET /api/v1/maintenances/{id}` | One window |
| `POST /api/v1/maintenances` | Create; an active window is scheduled at once |
| `PATCH /api/v1/maintenances/{id}` | Partial update, checked as a whole after merging |
| `DELETE /api/v1/maintenances/{id}` | Stop the schedule and remove the window and its links |
| `POST /api/v1/maintenances/{id}/pause` | Set `active: false`; idempotent |
| `POST /api/v1/maintenances/{id}/resume` | Set `active: true`; idempotent |

The window and its monitor and status page links are saved or deleted in one
transaction. If a database write fails, the previous schedule stays in effect.

`strategy` decides which schedule fields are required. Sending a field the
strategy does not use is refused rather than ignored:

| `strategy` | Required | Optional |
| --- | --- | --- |
| `manual` | — | — |
| `single` | `startDate`, `endDate` | — |
| `recurring-interval` | `startTime`, `endTime`, `intervalDay` | `startDate`, `endDate` |
| `recurring-weekday` | `startTime`, `endTime`, `weekdays` | `startDate`, `endDate` |
| `recurring-day-of-month` | `startTime`, `endTime`, `daysOfMonth` | `startDate`, `endDate` |
| `cron` | `cron`, `durationMinutes` | `startDate`, `endDate` |

- `startDate` and `endDate` are wall-clock times in the window's timezone, written
  `YYYY-MM-DDTHH:mm`. A value with seconds, `Z`, or an offset is refused instead
  of being converted, because converting it could move the window.
- `timezone` is an IANA name such as `Europe/Berlin`, or `SAME_AS_SERVER` (the
  default) to follow the instance setting. Responses also give
  `effectiveTimezone`, with `SAME_AS_SERVER` resolved.
- `startTime` and `endTime` are `HH:mm`. An end earlier than the start means the
  next day, so `23:30`–`01:00` lasts 90 minutes.
- `weekdays` uses `0` for Sunday through `6` for Saturday. `daysOfMonth` takes
  `1`–`31` and `"lastDay1"` for the last day of the month.
- `monitorIds` and `statusPageIds` replace the existing links when sent and leave
  them alone when omitted. Every monitor must be yours.

A manual window puts its monitors under maintenance as soon as it is active.
Create one at the start of a deployment and delete or pause it when you finish:

```bash
curl -sS -u "api:$UPTIME_GIZMO_API_KEY" -H "Content-Type: application/json" \
  -d '{
    "title": "Deploy api v2.4",
    "strategy": "manual",
    "monitorIds": [12, 13]
  }' \
  "$UPTIME_GIZMO_URL/api/v1/maintenances"
```

A one-off window scheduled ahead of time:

```bash
curl -sS -u "api:$UPTIME_GIZMO_API_KEY" -H "Content-Type: application/json" \
  -d '{
    "title": "Database upgrade",
    "strategy": "single",
    "timezone": "Europe/Berlin",
    "startDate": "2026-12-12T02:00",
    "endDate": "2026-12-12T04:00",
    "monitorIds": [12],
    "statusPageIds": [1]
  }' \
  "$UPTIME_GIZMO_URL/api/v1/maintenances"
```

`status` is `inactive`, `scheduled`, `under-maintenance`, or `ended`.
`timeslots` lists the running and next occurrence as ISO 8601 instants. Windows
created here appear in **Maintenance** in the interface and can be edited there,
and the reverse is also true. Edits are last-write-wins.

## High-count load check

`extra/stress-create-monitors.mjs` creates a group and a batch of mixed supported
monitor types (default 100, paused). It spaces writes to stay within the default
per-key throughput limit.

```bash
export UPTIME_GIZMO_URL=http://127.0.0.1:3001
export UPTIME_GIZMO_API_KEY=uk1_...   # writable key
pnpm run stress-create-monitors
pnpm run stress-create-monitors -- --active --interval 300
pnpm run stress-create-monitors -- --delete --yes
```

Run with `--help` for all options.

## Not in `/api/v1` yet

- Creating or editing status pages and their incidents.
- Writing shared AI credentials. Manage them in Settings → AI.
- Managing users or API keys.
- Importing or exporting configuration; use the administrator UI described
  above.
- Sending a notification-channel test.
- Bulk creation, bulk deletion and destructive history cleanup.

Those operations remain in the UI. See the [Roadmap](../../ROADMAP.md) for
planned work; a plan is not an implemented endpoint.
