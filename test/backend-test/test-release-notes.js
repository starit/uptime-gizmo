const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { spawnSync } = require("node:child_process");

const repo = path.resolve(__dirname, "../..");
const notes = import("../../extra/release/notes.mjs");
const previous = "3.0.0-beta.9";
const now = new Date("2026-10-01T23:15:00-07:00");

/**
 * Create only the files the release scripts need, outside the working tree.
 * @param {import("node:test").TestContext} t test context
 * @param {string} version draft version
 * @returns {string} isolated repository root
 */
function fixture(t, version) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "gizmo-notes-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const dir = path.join(root, "docs/releases");
    fs.mkdirSync(dir, { recursive: true });
    fs.copyFileSync(path.join(repo, "docs/releases", previous + ".md"), path.join(dir, previous + ".md"));
    fs.writeFileSync(path.join(dir, version + ".md"),
        `# ${version}\n\n_Draft_\n\nReviewed summary.\n\n## Highlights\n\n- 中文 and **Markdown**.\n`);
    return root;
}

test("release indexes match the checked-in Markdown", async () => {
    (await notes).syncIndexes(repo, true);
});

test("preview is read-only and invalid inputs cannot finalize a draft", async (t) => {
    const { prepareNotes, releaseBody, syncIndexes } = await notes;
    const version = "3.0.0-beta.10";
    const root = fixture(t, version);
    const draft = path.join(root, "docs/releases", version + ".md");
    const source = fs.readFileSync(draft, "utf8");
    const preview = prepareNotes(version, previous, { root, now });
    assert.match(preview, /_2026-10-02 UTC_/);
    assert.match(preview, /compare\/3\.0\.0-beta\.9\.\.\.3\.0\.0-beta\.10/);
    assert.throws(() => releaseBody(version, root), /finalized/);
    assert.throws(() => prepareNotes(version, "3.0.0-beta.8", { root, write: true }), /previous version/);
    assert.throws(() => prepareNotes("../missing", previous, { root, write: true }), /new release draft/);
    assert.equal(fs.readFileSync(draft, "utf8"), source);
    assert.equal(fs.existsSync(path.join(root, "CHANGELOG.md")), false);

    syncIndexes(root);
    const index = fs.readFileSync(path.join(root, "CHANGELOG.md"), "utf8");
    assert.ok(index.indexOf(version) < index.indexOf(previous));
    assert.match(index, /Draft/);
    fs.writeFileSync(draft, source.replace("Reviewed summary.", "Edited summary."));
    assert.throws(() => syncIndexes(root, true), /refresh/);
    fs.writeFileSync(draft, source.replace(version, "0.0.1"));
    assert.throws(() => prepareNotes(version, previous, { root }), /Invalid release notes/);
});

for (const version of [ "3.0.0-beta.10", "3.0.0" ]) {
    test(`release ${version} sends the reviewed file verbatim to a simulated GitHub draft`, async (t) => {
        const { prepareNotes, releaseBody, syncIndexes } = await notes;
        const root = fixture(t, version);
        const preview = prepareNotes(version, previous, { root, now });
        prepareNotes(version, previous, { root, now, write: true });
        assert.equal(releaseBody(version, root), preview);
        assert.throws(() => prepareNotes(version, previous, { root, write: true }), /new release draft/);
        syncIndexes(root, true);
        assert.doesNotMatch(fs.readFileSync(path.join(root, "CHANGELOG.md"), "utf8"), /Draft/);

        fs.mkdirSync(path.join(root, "tmp"));
        fs.writeFileSync(path.join(root, "tmp/pr-number.txt"), "123");
        fs.writeFileSync(path.join(root, "tmp/dist.tar.gz"), "fixture");
        // Replace subprocess calls before importing the entry point. Never run gh.
        const script = `
            const cp = require("node:child_process");
            const calls = [];
            cp.spawnSync = (...args) => {
                calls.push(args.slice(0, 2));
                return { status: 0 };
            };
            cp.execSync = cmd => calls.push(cmd);
            require("node:module").syncBuiltinESMExports();
            import(require("node:url").pathToFileURL(process.argv[1]).href)
                .then(() => require("node:fs").writeFileSync("calls.json", JSON.stringify(calls)));
        `;
        const beta = version.includes("-beta.");
        for (const dry of [ true, false ]) {
            const run = spawnSync(process.execPath, [ "-e", script, path.join(repo, "extra/release/finish.mjs") ], {
                cwd: root,
                encoding: "utf8",
                env: {
                    ...process.env,
                    RELEASE_PREVIOUS_VERSION: previous,
                    RELEASE_VERSION: beta ? "" : version,
                    RELEASE_BETA_VERSION: beta ? version : "",
                    DRY_RUN: String(dry),
                },
            });
            assert.equal(run.status, 0, run.stderr);
            const calls = JSON.parse(fs.readFileSync(path.join(root, "calls.json"), "utf8"));
            if (dry) {
                assert.deepEqual(calls, []);
                continue;
            }
            const [ command, args ] = calls.at(-1);
            assert.equal(command, "gh");
            assert.deepEqual(args.slice(0, 4), [ "release", "create", version, "./tmp/dist.tar.gz" ]);
            assert.ok(args.includes("--draft"));
            assert.equal(args.includes("--prerelease"), beta);
            assert.equal(args[args.indexOf("--notes") + 1], preview);
        }
    });
}
