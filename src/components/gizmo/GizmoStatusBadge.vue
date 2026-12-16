<template>
    <span
        class="gizmo-status gizmo-compact-data"
        :class="[`gizmo-status--${tone}`, { 'gizmo-status--plain': variant !== 'badge' }]"
        :title="text"
    >
        <font-awesome-icon class="gizmo-status__icon" :icon="icon || statusIcon" aria-hidden="true" />
        <span class="gizmo-status__label" :class="{ 'tw-sr-only': variant === 'icon' }"><slot>{{ text }}</slot></span>
    </span>
</template>

<script>
const icons = {
    up: "check-circle",
    degraded: "undo",
    down: "times-circle",
    maintenance: "wrench",
    unknown: "question-circle",
};

export default {
    props: {
        variant: {
            type: String,
            default: "badge",
            validator: (value) => ["badge", "inline", "icon"].includes(value),
        },
        tone: {
            type: String,
            required: true,
            validator: (value) => Object.hasOwn(icons, value),
        },
        icon: {
            type: String,
            default: "",
        },
        text: {
            type: String,
            default: "",
        },
    },
    computed: {
        statusIcon() {
            return icons[this.tone];
        },
    },
};
</script>
