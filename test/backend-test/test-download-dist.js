const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { Readable } = require("node:stream");
const tar = require("tar");
const { installDist } = require("../../extra/download-dist");

test("installDist replaces the frontend only after a complete release download", async (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "gizmo-dist-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const build = path.join(root, "build");
    fs.mkdirSync(path.join(build, "dist"), { recursive: true });
    fs.writeFileSync(path.join(build, "dist", "index.html"), "new");
    const file = path.join(build, "dist.tar.gz");
    await tar.create({ cwd: build, gzip: true, file }, [ "dist" ]);

    const current = path.join(root, "dist");
    fs.mkdirSync(current);
    fs.writeFileSync(path.join(current, "old.js"), "old");
    await assert.rejects(installDist(Readable.from([ Buffer.from("invalid") ]), root));
    assert.equal(fs.readFileSync(path.join(current, "old.js"), "utf8"), "old");

    await installDist(fs.createReadStream(file), root);
    assert.deepEqual(fs.readdirSync(current), [ "index.html" ]);
    assert.equal(fs.readFileSync(path.join(current, "index.html"), "utf8"), "new");
    assert.deepEqual(fs.readdirSync(root).sort(), [ "build", "dist" ]);
});
