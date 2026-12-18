const https = require("https");
const tar = require("tar");
const fs = require("fs");
const path = require("path");
const { version } = require("../package.json");

if (require.main === module) {
    download(`https://github.com/starit/uptime-gizmo/releases/download/${version}/dist.tar.gz`);
}

/**
 * Extract beside the current build so an incomplete download cannot replace it.
 * @param {import("stream").Readable} input Downloaded archive
 * @param {string} root Installation directory
 * @returns {Promise<void>}
 */
async function installDist(input, root) {
    const staging = fs.mkdtempSync(path.join(root, "dist-download-"));
    const incoming = path.join(staging, "dist");
    const current = path.join(root, "dist");
    const backup = path.join(root, "dist-backup");
    try {
        await tar.extract({ input, cwd: staging });
        if (!fs.lstatSync(incoming).isDirectory()) {
            throw new Error("Missing dist directory");
        }

        const replacing = fs.existsSync(current);
        if (replacing) {
            fs.rmSync(backup, { recursive: true, force: true });
            fs.renameSync(current, backup);
        }
        try {
            fs.renameSync(incoming, current);
        } catch (error) {
            if (replacing) {
                fs.renameSync(backup, current);
            }
            throw error;
        }
        if (replacing) {
            fs.rmSync(backup, { recursive: true, force: true });
        }
    } finally {
        fs.rmSync(staging, { recursive: true, force: true });
    }
}

/**
 * Download the frontend bundle for the installed version.
 * @param {string} url Release asset URL
 * @returns {void}
 */
function download(url) {
    console.log("Downloading dist");
    https.get(url, (response) => {
        if (response.statusCode === 200) {
            installDist(response, process.cwd()).then(() => console.log("Done")).catch(downloadFailed);
        } else {
            response.resume();
            if (response.statusCode === 302 && response.headers.location) {
                download(response.headers.location);
            } else {
                downloadFailed(new Error("dist not found"));
            }
        }
    }).on("error", downloadFailed);
}

/**
 * @param {Error} error Download or installation failure
 * @returns {void}
 */
function downloadFailed(error) {
    console.error("Could not install dist:", error.message);
    process.exitCode = 1;
}

module.exports = { installDist };
