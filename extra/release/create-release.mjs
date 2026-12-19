import { createRelease } from "./lib.mjs";
import { releaseBody } from "./notes.mjs";

const version = process.env.RELEASE_VERSION || process.env.RELEASE_BETA_VERSION;

if (!version) {
    console.error("RELEASE_VERSION is required");
    process.exit(1);
}

const isBeta = !!process.env.RELEASE_BETA_VERSION;
const changelog = releaseBody(version);
await createRelease(version, changelog, isBeta, "");
