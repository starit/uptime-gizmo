# Uptime Gizmo MCP server

An [MCP](https://modelcontextprotocol.io) server that lets an AI agent read the
state of an Uptime Gizmo instance, and — if you choose — create and update
monitors.

It runs as its own process and reaches Uptime Gizmo only through the REST API at
`/api/v1`. The monitoring server does not host this protocol: its job is to
notice when production breaks, and nothing that could crash it or block its event
loop belongs in it. A useful consequence is that anything this server can do, a
script holding the same key could do, so authorization lives in one place.

## Install

Published separately from the main application, and installed separately:

```bash
cd mcp-server
pnpm install
```

## Configure

```bash
export UPTIME_GIZMO_URL=https://uptime.example.com   # defaults to http://localhost:3001
export UPTIME_GIZMO_API_KEY=uk1_...
```

Create the key in **Settings → API Keys**. **Leave it read-only** unless this
agent genuinely needs to change your monitoring. New keys default to read-only.

With a read-only key the server offers fifteen read tools and does not advertise
the writing ones. That is a convenience, not the control: the API refuses a
mutating request from a read-only key regardless of what this server offers.

### Claude Code, Claude Desktop, or any MCP client

```json
{
    "mcpServers": {
        "uptime-gizmo": {
            "command": "node",
            "args": [ "/path/to/mcp-server/index.mjs" ],
            "env": {
                "UPTIME_GIZMO_URL": "https://uptime.example.com",
                "UPTIME_GIZMO_API_KEY": "uk1_..."
            }
        }
    }
}
```

## Tools

Always available:

| Tool | What it answers |
| --- | --- |
| `whoami` | Which credential is in use, and whether it may write |
| `get_overview` | State of every monitor, since when, 24-hour uptime |
| `get_active_incidents` | Only what is down or degraded now |
| `get_recent_changes` | State transitions in a window |
| `list_monitors` | Monitor configuration, paginated |
| `get_monitor` | One monitor by id |
| `list_tags` | Tags |
| `list_maintenances` | Maintenance windows, their status, and the monitors each one silences |
| `get_maintenance` | One maintenance window by id |
| `list_notification_channels` | Which channels exist and are active — whether an alert has anywhere to go |
| `list_proxies` | Proxies by protocol, host, port and username |
| `list_docker_hosts` | Docker hosts by name and connection type |
| `list_remote_browsers` | Remote browsers by name |
| `list_ai_credentials` | Saved AI credentials by id, name, provider and model — where `llmCredentialId` comes from |
| `list_web3_networks` | Configured EVM chains by id, name and chain id — where `web3NetworkId` comes from |

None of them return the credential a record carries: a notification config, a
proxy password, a daemon address, a browser endpoint, an AI key, an RPC URL.

Offered only when the key may write:

| Tool | Side effects |
| --- | --- |
| `create_monitor` | Begins checking a target; its first result may notify |
| `update_monitor` | Changes settings and restarts an active monitor |
| `validate_monitor` | Checks a new monitor or a proposed patch without saving or contacting the target |
| `test_monitor_connection` | Tests reachability using TCP, HEAD, DNS or Web3 chain ID verification. Inspect `connected`, `method` and `scope`. |
| `update_monitors` | Applies shared settings to 1–50 IDs. Set `dryRun: true` to preview. Check each result for failures. |
| `pause_monitors` | Stops checking 1–50 monitors; an outage while paused goes unreported |
| `resume_monitors` | Checks 1–50 monitors again at once; one that is down starts alerting |
| `create_maintenance` | Silences its monitors while active; a `manual` window does so at once |
| `update_maintenance` | Restarts the schedule; may silence more or fewer monitors |
| `pause_maintenance` | Its monitors alert normally again; the window is kept |
| `resume_maintenance` | Silences its monitors again whenever the window applies |
| `delete_maintenance` | Its monitors alert normally again; the schedule is lost |

With a writable key, the server discovers monitor fields and types from
`/api/v1/openapi.json` at startup. This includes all 37 types on a current
instance. If discovery is unavailable it falls back to the original ten types
and omits the new operations. Restart after upgrading an instance.

For validation and connection tests, supply a new configuration or an `id`
with optional changes. Use `list_proxies`, `list_docker_hosts`,
`list_remote_browsers` and `list_web3_networks` to obtain IDs.
Keep secrets out of prompts and logs. Prefer references to saved integrations.
See the [REST guide](../docs/wiki/rest-api.md#validate-and-test-before-saving)
for the supported connection tests and their limits.

`web3-contract` reads one value out of a contract and compares it against a
threshold. **The calldata is sent verbatim** — nothing here encodes it from an
ABI, so an agent supplying it owns the correctness of the encoding. Thresholds are
decimal **strings**, not numbers: they are compared as integers, because a uint256
at 18 decimals is past what a double represents exactly.

Every tool description states its side effects, so a model can weigh
consequences before calling.

For a deployment, create a `manual` window over the affected `monitorIds` before
starting, and pause or delete it when finished. The maintenance tools take the
same body as `POST /api/v1/maintenances`: which schedule fields are required
depends on `strategy`, and dates are local wall-clock times without an offset.

**Deleting monitors is deliberately absent.** An agent that can delete a monitor
can silently stop monitoring production, and the failure is invisible precisely
because monitoring is what stopped. Creating and updating are recoverable.
Deleting a maintenance window is offered because it fails the other way: it can
only make monitors louder. The quiet risk is creating or resuming a window, and
those tools say so.

## Bounds

`get_recent_changes` is bounded by the server: 24 hours by default, 168 at most,
500 transitions per response. When a request exceeds the cap, the response says
so rather than quietly returning less. `list_monitors` is paginated — a caller
that ignores `page.nextCursor` is seeing a partial list.

## Design

See [the MCP and agent-facing API plan](../docs/plans/mcp-and-agent-api.md) for
the reasoning, including why the read surface is split between public and
credentialed access, and what is intentionally not exposed.
