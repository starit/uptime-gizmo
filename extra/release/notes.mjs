import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";
import semver from "semver";

const repo = "https://github.com/starit/uptime-gizmo";
const folder = "docs/releases";

function readNotes(root) {
    const directory = path.join(root, folder);
    const entries = fs
        .readdirSync(directory)
        .filter((name) => name.endsWith(".md") && name !== "README.md")
        .map((name) => {
            const version = name.slice(0, -3);
            const file = path.join(directory, name);
            const body = fs.readFileSync(file, "utf8").replaceAll("\r\n", "\n");
            const [title, stamp, summary, ...sections] = body.trim().split(/\n\n+/);
            const draft = stamp === "_Draft_";
            if (
                semver.valid(version) !== version ||
                title !== "# " + version ||
                (!draft && !/^_\d{4}-\d{2}-\d{2} UTC_$/.test(stamp)) ||
                !summary ||
                summary.startsWith("#") ||
                !sections.some((s) => s.startsWith("## "))
            ) {
                throw new Error("Invalid release notes in " + name);
            }
            return { file, version, body, draft, date: stamp.slice(1, -1), summary };
        });
    if (!entries.length) {
        throw new Error("No release notes found");
    }
    return entries.sort((a, b) => semver.rcompare(a.version, b.version));
}

function indexes(entries) {
    const rows = entries.map(({ version, date }) => `| [${version}](./${version}.md) | ${date} |`);
    const summaries = entries.map(
        ({ version, date, summary }) => `## [${version}](${folder}/${version}.md) — ${date}\n\n${summary}`
    );
    return {
        [folder + "/README.md"]: `# Release notes

Select a version for changes, upgrade guidance and links to the source.
Drafts describe work awaiting release. Dates for beta.1 through beta.9 use
the UTC day of the tagged commit, cross-checked against the corresponding
[Docker image](https://hub.docker.com/r/starit/uptime-gizmo/tags).
Later dates record when the release workflow prepared the release.

| Version | Date or status |
| --- | --- |
${rows.join("\n")}

See the [changelog](../../CHANGELOG.md) for summaries and the
[contributor guide](../../CONTRIBUTING.md#release-notes) for the workflow.
`,
        "CHANGELOG.md": `# Changelog

See [Release notes](docs/releases/README.md) for the version index and date conventions.

${summaries.join("\n\n")}
`,
    };
}

export function syncIndexes(root = ".", check = false) {
    for (const [name, content] of Object.entries(indexes(readNotes(root)))) {
        const file = path.join(root, name);
        if (check) {
            if (fs.readFileSync(file, "utf8").replaceAll("\r\n", "\n") !== content) {
                throw new Error("Run pnpm run release-notes to refresh " + name);
            }
        } else {
            fs.writeFileSync(file, content);
        }
    }
}

function comparison(previous, version) {
    return `## Full changelog\n\n[Compare ${previous} with ${version}](${repo}/compare/${previous}...${version})`;
}

// Preview and release use the same rendering. Only the release branch writes it.
export function prepareNotes(version, previous, { root = ".", write = false, now = new Date() } = {}) {
    const entries = readNotes(root);
    const entry = entries.find((note) => note.version === version);
    const latest = entries.find((note) => !note.draft);
    if (!entry?.draft || !latest || !semver.gt(version, latest.version)) {
        throw new Error("Expected a new release draft for " + version);
    }
    if (entry.body.includes("## Full changelog")) {
        throw new Error("Remove the generated comparison from the draft");
    }
    const base = latest.version;
    const revision = previous?.replace(/^v/, "");
    if (revision !== base) {
        // Older invocations may supply the commit for the previous tag.
        const git = (ref) =>
            execFileSync("git", ["rev-parse", "--verify", "--end-of-options", ref + "^{commit}"], {
                cwd: root,
                encoding: "utf8",
            }).trim();
        if (!/^[0-9a-f]{7,40}$/i.test(previous ?? "") || git(previous) !== git("refs/tags/" + base)) {
            throw new Error("Expected previous version " + base);
        }
    }
    const date = now.toISOString().slice(0, 10);
    const body = entry.body.trimEnd().replace("_Draft_", `_${date} UTC_`) + "\n\n" + comparison(base, version) + "\n";
    if (write) {
        fs.writeFileSync(entry.file, body);
        syncIndexes(root);
    }
    return body;
}

export function releaseBody(version, root = ".") {
    const entries = readNotes(root);
    const entry = entries.find((note) => note.version === version);
    if (!entry || entry.draft) {
        throw new Error("Missing finalized notes for " + version);
    }
    return entry.body;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const [action, version, previous, channel] = process.argv.slice(2);
    if (action === "--preview") {
        const preview = prepareNotes(version, previous);
        const expected = semver.prerelease(version) === null ? "final" : "beta";
        if (channel && (channel !== expected || (channel === "beta" && !/-beta\.\d+$/.test(version)))) {
            throw new Error("Wrong release channel for " + version);
        }
        const base = readNotes(".").find((note) => !note.draft).version;
        const tag = "refs/tags/" + base;
        execFileSync("git", ["merge-base", "--is-ancestor", tag, "HEAD"]);
        console.error("Review commits since " + base);
        execFileSync("git", ["log", "--oneline", tag + "..HEAD"], { stdio: ["ignore", 2, 2] });
        process.stdout.write(preview);
    } else if (!action || action === "--check") {
        syncIndexes(".", action === "--check");
    } else {
        throw new Error("Use --check or --preview <version> <previous-version>");
    }
}
