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
`mcp-server/`. The root lockfile returned 21 moderate and two low findings,
with no high or critical findings. The MCP lockfile returned none. The 21
moderate findings cover 19 distinct advisory IDs because two advisories
affect multiple installed versions. Counts can change as the registry updates.

| Package | Moderate findings | Exposure and recommended follow-up |
| --- | ---: | --- |
| fast-xml-parser 5.8.0 | 1 | GameDig validates XML received from a configured Farming Simulator server. Prioritize [the validator fix](https://github.com/advisories/GHSA-7cfw-w2rf-f3jc) in 5.12.1 or newer. Test normal and malformed feeds locally. |
| mysql2 3.22.6 | 1 | [Decompression risk](https://github.com/advisories/GHSA-rgwj-5xj2-c3m3) requires protocol compression. The application database does not enable it by default. [MySQL monitors](../../server/monitor-types/mysql.js) accept URI options. Keep compression off for untrusted endpoints and test 3.23.1 or newer against both MySQL and MariaDB. |
| ip-address 10.5.0 | 5 | Used by SOCKS and installer dependencies. The SOCKS path converts IP addresses. No reliance on the affected subnet classifiers was found in application policy checks. Update to 10.7.4 or newer and test IPv4 and IPv6 proxies, including invalid inputs. |
| qs 6.14.3 | 4 | [Aliyun SMS](../../server/notification-providers/aliyun-sms.js) serializes a provider parameter object with default options. Express and body-parser resolve 6.16.2 separately. Upgrade the direct dependency to 6.16.1 or newer and compare encoded request bodies without sending messages. |
| semver 6.3.1 and 7.5.4 | 2 | Startup checks use project-defined version ranges. The other major is in the native installer path. Update within each major to at least 6.3.2 and 7.8.6 and retest installation and version checks. |
| glob 7.2.3 and 10.5.0, minimatch 9.0.9 | 5 | Installer and RedBean dependencies. No API path supplying glob patterns or cancellation rules was identified. Prefer compatible parent upgrades. Test installation and model discovery before changing major versions. |
| css-what 6.2.2 | 3 | [Status-page rendering](../../server/model/status_page.js) uses predefined Cheerio selectors. Page descriptions and titles are values. Upgrade through a compatible Cheerio stack and check rendered metadata. |

Prioritize the two protocol parsers because configured services supply their
input. The other findings remain open for dependency maintenance. These are
code-path assessments, not proof that a dependency cannot be affected.
Keep the existing release-age policy and rerun the audits after lockfile changes.
