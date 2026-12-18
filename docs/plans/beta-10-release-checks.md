# Beta 10 upgrade and dependency review

Candidate runtime `c3a45a04` still identifies itself as `3.0.0-beta.9`.
This review covers local verification before the release version is assigned.

## Upgrade coverage

- Built the Linux arm64 slim rootless target from the committed files and a
  production frontend build. Started isolated SQLite instances using the
  published beta.5 and beta.9 builds, then started the candidate twice on each
  data volume. All starts served the UI and passed the image health check.
- Beta.5 advanced from 66 to 68 Knex migrations. Beta.9 stayed at 68. The
  original account, paused monitor, external reference and heartbeat survived.
  SQLite integrity and foreign key checks passed after each start.
- The [cross-database regression](../../test/backend-test/test-configuration-backup-cross-database.js)
  applies migrations through beta.5, inserts an account and a paused monitor,
  then upgrades SQLite, MariaDB 12 and MySQL 8.0. It compares every original
  monitor column, checks both new fallback fields and repeats migration before
  exercising configuration transfer. The server databases use schema fixtures,
  not historical production dumps.
- The [fresh database tests](../../test/backend-test/test-migration.js) remain
  separate. Run both files with Docker available and without a platform skip.
  Back up the full data directory and database before a real upgrade. A
  [configuration export](../backup-and-restore.md) alone omits history.

The full Linux arm64 image also passed a fresh SQLite startup, HTTP health
check and database driver load check. Other architectures and live deployments
are outside this check.

## Docker integration tests

All 74 tests passed with no skips in the following selection (Bash or Zsh).
It exercises SQL Server, Oracle, PostgreSQL, MariaDB, MySQL, MQTT, RabbitMQ,
SNMP, archive handling and migrations. RabbitMQ multi-node cases use mocks.
Local SNMP tests bind UDP to IPv4 loopback and wait for a successful system
OID read before running the monitor.

```sh
TEST_BACKEND=1 HEADLESS_TEST=1 node --test --test-concurrency=3 \
  test/backend-test/monitors/test-{mqtt,mssql,mysql,oracledb,postgres,rabbitmq}.js \
  test/backend-test/test-{snmp,migration,configuration-backup-cross-database,beta4-upgrade,configuration-backup,mssql-driver,download-dist}.js
```

## Production dependency review

Run `pnpm audit --prod --json` separately at the repository root and in
`mcp-server/`. The follow-up root audit dropped from 21 moderate and two low
findings to eight moderate and one low, with no high or critical findings.
The unchanged MCP lockfile had no findings at the initial review. Counts
can change as the registry updates.

### Verified dependency updates

| Dependency | Locked version | Compatibility checks |
| --- | --- | --- |
| fast-xml-parser | 5.12.1 | [GameDig monitor](../../test/backend-test/monitors/test-gamedig.js) reads a local Farming Simulator XML feed with escaped text and rejects an invalid response. Remove the scoped override when GameDig stops pinning 5.8.0. |
| mysql2 | 3.23.4 | [MariaDB monitor](../../test/backend-test/monitors/test-mysql.js) verifies session compression. MariaDB 12 and MySQL 8.0 passed migration and configuration transfer tests. |
| ip-address | 10.7.7 | Offline SOCKS frame round trips covered IPv4 and IPv6. Invalid addresses were checked separately. |
| qs | 6.16.2 | [Aliyun SMS](../../test/backend-test/notification-providers/test-aliyun-sms.js) uses a mock transport to check signed Unicode and escaped form values. |
| semver | 6.3.2 and 7.8.6 | Version checks and a clean Node 20 production install including native SQLite passed. |

### Remaining production findings

| Package | Moderate findings | Exposure and recommended follow-up |
| --- | ---: | --- |
| glob 7.2.3 and 10.5.0, minimatch 9.0.9 | 5 | Installer and RedBean dependencies. No API path supplying glob patterns or cancellation rules was identified. Prefer compatible parent upgrades. Test installation and model discovery before changing major versions. |
| css-what 6.2.2 | 3 | [Status-page rendering](../../server/model/status_page.js) uses predefined Cheerio selectors. Page descriptions and titles are values. Upgrade through a compatible Cheerio stack and check rendered metadata. |

The one low finding affects `@tootallnate/once` in the SQLite installer's
HTTP proxy chain. Revisit it with the parent dependency. Keep the existing
release-age policy and rerun the audits after lockfile changes.
