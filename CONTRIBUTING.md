# Contributing to Uptime Gizmo

Thank you for helping improve Uptime Gizmo. Please read the [Code of Conduct](CODE_OF_CONDUCT.md) and [Security Policy](SECURITY.md) before contributing.

## Before you start

For a bug fix or small improvement, you can open a pull request directly. For a new feature, architecture change, or breaking change, open an issue first so the scope and design can be discussed.

Keep each change focused and reviewable. Avoid unrelated refactors, dependency upgrades, formatting churn, or changes to behavior that are not part of the request.

## Development setup

Requirements:

- Node.js >= 20.19.0
- pnpm >= 10
- Git

```bash
git clone https://github.com/starit/uptime-gizmo.git
cd uptime-gizmo
pnpm install
pnpm run dev
```

The development frontend runs at <http://localhost:3000>. The backend runs at <http://localhost:3001>.

Use the pnpm version pinned in `package.json` and include `patches/` in any
isolated install. The SQLite installers use patches for the `tar` 8 stream API.
The SQL Server driver uses a local fallback for `Promise.withResolvers` on Node 20.
Both `tar` 8 and `tedious` 20 declare Node 22 or newer upstream. Use Node 22+
when enforcing dependency engine checks. When updating these packages, run a
clean install and the `test-download-dist.js` and `test-mssql-driver.js` tests
on the oldest supported Node version.

## Release notes

Create `docs/releases/<version>.md` with the exact version as the title.
Use the first paragraph for the changelog summary. Keep the rest focused on
what changed for users, including upgrade steps and compatibility limits.
Use absolute links so the same Markdown works in a GitHub release.

```markdown
# 3.0.0-beta.10

_Draft_

One short paragraph summarizing this release.

## Highlights

- Describe a change and when it matters.
```

1. Run `pnpm run release-notes` and commit the note, `docs/releases/README.md`
   and `CHANGELOG.md` together. Check for drift with `pnpm run release-notes --check`.
2. Run `pnpm run release-notes --preview 3.0.0-beta.10 3.0.0-beta.9` with
   the previous tag available locally. Compare the printed commit list with
   the preview, including changes made outside pull requests. Preview only
   reads local files and Git history.
3. Optionally run `pnpm run generate-changelog 3.0.0-beta.9 ai` with GitHub CLI
   and OpenCode to suggest a PR summary. Review it before adding anything to
   the draft. The release jobs do not call an AI service.

Beta and final release jobs check the draft before creating a branch.
The release commit sets the UTC date, adds the comparison link and regenerates
both indexes. The GitHub draft uses the same Markdown and includes the build
archive. Publishing remains manual. Workflow dry runs still create a branch
and draft PR. Use the local preview for a read-only check.

## Project structure

- `src/` — Vue frontend
- `server/` — Node.js backend
- `config/` — development and test configuration
- `db/` — database initialization and migrations
- `docker/` — Docker build and development files
- `extra/` — maintenance and utility scripts
- `public/` — frontend assets
- `test/` — backend and end-to-end test support

## Making changes

- Read the surrounding code before editing it.
- Reuse existing components, utilities, styles, and APIs where possible.
- Preserve existing behavior unless the change explicitly requires otherwise.
- Add or update translations in `src/lang/en.json` when adding user-facing text.
- Prefer TypeScript for new modules, build configuration, and Vue component logic. Keep JavaScript and TypeScript interoperable; do not convert an unrelated legacy file only for consistency.
- Do not commit secrets, credentials, local configuration, generated build output, or unrelated assets.
- For UI changes, consider loading, empty, error, mobile, and accessibility states.
- For monitoring and notification changes, include tests and explain how the behavior was verified.

## Verification

Run the checks relevant to your change:

```bash
pnpm run lint
pnpm run tsc
pnpm run build
pnpm test
```

`pnpm test` runs backend and end-to-end tests and may require additional local services or browser dependencies. If a check cannot be run, state the reason in the pull request.

TCP tests use the `openssl` executable to generate a temporary loopback certificate.
The default backend suite checks TLS, domain expiry and translation placeholders
locally. Set `TEST_EXTERNAL=1` to also check public SMTP, RDAP, NTP and upstream
translations. These checks report network failures as test failures.

Before submitting, review the final diff for accidental changes, stale documentation, debug code, and missing tests.

## Pull requests

Pull requests should include:

- A short description of the problem and solution
- The relevant issue or design discussion, when applicable
- Tests or manual verification performed
- Screenshots or recordings for meaningful UI changes
- Notes about configuration, migration, compatibility, or security impact

Keep commits and pull requests understandable. Maintainers may request changes to simplify the implementation or align it with the project's direction.

## Coding style

- Follow `.editorconfig`, ESLint, Stylelint, and the existing code style.
- Use four spaces where the project style requires indentation.
- Use camelCase for JavaScript and TypeScript names.
- Use snake_case for SQLite names.
- Use kebab-case for CSS and SCSS names.
- Use clear names and comments only where they explain non-obvious behavior.

## Security issues

Do not report security vulnerabilities in a public issue or pull request. Follow the [Security Policy](SECURITY.md) instead.
