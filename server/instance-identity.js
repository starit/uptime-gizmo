/*
 * The instance label and guide tell people which instance they are looking at
 * (production, staging, a team's own) and what they are expected to do there.
 * Both are plain text: the guide is rendered with white-space preserved, never
 * as HTML or Markdown, so nothing an operator types can run in a browser.
 */

const INSTANCE_LABEL_MAX = 40;
const INSTANCE_GUIDE_MAX = 2000;

// Brand and interaction tones only. Status colours mean up, down and
// maintenance, so an instance badge does not borrow them (see DESIGN.md).
const INSTANCE_LABEL_TONES = [ "neutral", "brand", "info" ];

/**
 * Normalise the instance identity fields of a general settings payload, in place.
 * Only the keys present are touched, so a caller that does not send them keeps
 * what is stored.
 * @param {object} data General settings payload
 * @returns {object} The same payload
 */
function normalizeInstanceIdentity(data) {
    if (Object.prototype.hasOwnProperty.call(data, "instanceLabel")) {
        data.instanceLabel = typeof data.instanceLabel === "string"
            ? data.instanceLabel.replace(/\s+/g, " ").trim().slice(0, INSTANCE_LABEL_MAX)
            : "";
    }

    if (Object.prototype.hasOwnProperty.call(data, "instanceLabelTone")) {
        if (!INSTANCE_LABEL_TONES.includes(data.instanceLabelTone)) {
            data.instanceLabelTone = "neutral";
        }
    }

    if (Object.prototype.hasOwnProperty.call(data, "instanceGuide")) {
        data.instanceGuide = typeof data.instanceGuide === "string"
            ? data.instanceGuide.replace(/\r\n?/g, "\n").trim().slice(0, INSTANCE_GUIDE_MAX)
            : "";
    }

    return data;
}

module.exports = {
    INSTANCE_LABEL_MAX,
    INSTANCE_GUIDE_MAX,
    INSTANCE_LABEL_TONES,
    normalizeInstanceIdentity,
};
