<template>
    <teleport to="body">
        <div
            v-if="content"
            ref="tooltip"
            class="tooltip-wrapper"
            :style="tooltipStyle"
            :class="{ 'tooltip-above': position === 'above' }"
        >
            <div class="tooltip-content">
                <slot :content="content">
                    <!-- Default content if no slot provided -->
                    <div class="tooltip-status" :class="statusClass">
                        {{ statusText }}
                    </div>
                    <div class="tooltip-time">{{ timeText }}</div>
                    <div v-if="content?.msg" class="tooltip-message">{{ content.msg }}</div>
                </slot>
            </div>
            <div class="tooltip-arrow" :class="{ 'arrow-above': position === 'above' }"></div>
        </div>
    </teleport>
</template>

<script>
import { DOWN, UP, PENDING, MAINTENANCE } from "../util.ts";

export default {
    name: "Tooltip",
    props: {
        /** Whether tooltip is visible */
        visible: {
            type: Boolean,
            default: false,
        },
        /** Content object to display */
        content: {
            type: Object,
            default: null,
        },
        /** X position (viewport coordinates) */
        x: {
            type: Number,
            default: 0,
        },
        /** Y position (viewport coordinates) */
        y: {
            type: Number,
            default: 0,
        },
        /** Position relative to target element */
        position: {
            type: String,
            default: "below",
            validator: (value) => ["above", "below"].includes(value),
        },
    },
    computed: {
        tooltipStyle() {
            return {
                "--anchor-x": this.x + "px",
                top: this.y + "px",
            };
        },

        statusText() {
            if (!this.content || this.content === 0) {
                return this.$t("Unknown");
            }

            switch (this.content.status) {
                case DOWN:
                    return this.$t("Down");
                case UP:
                    return this.$t("Up");
                case PENDING:
                    return this.$t("Pending");
                case MAINTENANCE:
                    return this.$t("Maintenance");
                default:
                    return this.$t("Unknown");
            }
        },

        statusClass() {
            if (!this.content || this.content === 0) {
                return "status-empty";
            }

            switch (this.content.status) {
                case DOWN:
                    return "status-down";
                case UP:
                    return "status-up";
                case PENDING:
                    return "status-pending";
                case MAINTENANCE:
                    return "status-maintenance";
                default:
                    return "status-unknown";
            }
        },

        timeText() {
            if (!this.content || this.content === 0) {
                return "";
            }
            return this.$root.datetime(this.content.time);
        },
    },
};
</script>

<style lang="scss" scoped>
@import "../assets/vars.scss";

.tooltip-wrapper {
    --half-width: min(7rem, 50vw - 0.75rem);
    --edge: calc(var(--half-width) + 0.75rem);
    --center: clamp(var(--edge), var(--anchor-x), 100vw - var(--edge));
    --arrow-x: clamp(0.75rem, 50% + var(--anchor-x) - var(--center), 100% - 0.75rem);

    position: fixed;
    left: var(--center);
    width: calc(2 * var(--half-width));
    z-index: 9999;
    pointer-events: none;
    transform: translate(-50%, var(--offset-y, 0%));

    .tooltip-content {
        background: var(--color-surface);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-sm);
        padding: 8px 12px;
        box-shadow: var(--shadow-float);
        min-width: 120px;
        text-align: center;
        position: relative;

        &::before {
            content: "";
            position: absolute;
            left: var(--arrow-x);
            transform: translateX(-50%);
            width: 14px;
            height: 2px;
            background: var(--color-surface);
            top: -1px;
        }

        .tooltip-status {
            font-size: 1rem;
            font-weight: var(--weight-semibold);
            margin-bottom: 0.25rem;
            text-transform: uppercase;
            letter-spacing: 0.03em;

            &.status-up {
                color: var(--status-up-fg);
            }

            &.status-down {
                color: var(--status-down-fg);
            }

            &.status-pending {
                color: var(--status-degraded-fg);
            }

            &.status-maintenance {
                color: var(--status-maintenance-fg);
            }

            &.status-empty {
                color: var(--status-unknown-fg);
            }
        }

        .tooltip-time {
            color: var(--color-text-muted);
            font-size: 0.8125rem;
            margin-bottom: 0.125rem;
        }

        .tooltip-message {
            /* stylelint-disable-next-line value-no-vendor-prefix */
            display: -webkit-box;
            /* stylelint-disable-next-line value-no-vendor-prefix */
            -webkit-box-orient: vertical;
            -webkit-line-clamp: 4;
            overflow: hidden;
            overflow-wrap: anywhere;
            color: var(--color-text);
            font-size: 0.75rem;
            margin-top: 0.25rem;
            padding-top: 0.25rem;
            border-top: 1px solid var(--color-border);
        }
    }

    .tooltip-arrow {
        position: absolute;
        left: var(--arrow-x);
        transform: translateX(-50%);
        width: 12px;
        height: 6px;
        overflow: hidden;
        top: -6px;

        &::before {
            content: "";
            position: absolute;
            left: 50%;
            top: 100%;
            transform: translateX(-50%) translateY(-50%) rotate(45deg);
            width: 8px;
            height: 8px;
            background: var(--color-surface);
            border: 1px solid var(--color-border);
            border-bottom: none;
            border-right: none;
        }

        &.arrow-above {
            top: auto;
            bottom: -6px;

            &::before {
                top: 0%;
                transform: translateX(-50%) translateY(-50%) rotate(225deg);
                border: 1px solid var(--color-border);
                border-bottom: none;
                border-right: none;
            }
        }
    }

    // Smooth entrance animation
    animation: tooltip-fade-in 0.2s $easing-out;

    &.tooltip-above {
        --offset-y: -100%;

        .tooltip-content::before {
            top: auto;
            bottom: -1px;
        }
    }
}


@keyframes tooltip-fade-in {
    from {
        opacity: 0;
        transform: translate(-50%, calc(var(--offset-y, 0%) + 4px));
    }

    to {
        opacity: 1;
        transform: translate(-50%, var(--offset-y, 0%));
    }
}

// Accessibility improvements

@media (prefers-reduced-motion: reduce) {
    .tooltip-wrapper {
        animation: none !important;
    }
}
</style>
