<template>
    <div class="tw-my-3 tw-py-3">
        <h5>
            <button type="button" class="section-toggle" :aria-expanded="isOpen" @click="isOpen = !isOpen">
                <span>{{ heading }}</span>
                <font-awesome-icon icon="chevron-down" aria-hidden="true" :class="{ open: isOpen }" />
            </button>
        </h5>
        <transition name="slide-fade-up">
            <div v-if="isOpen" class="tw-mt-3">
                <slot></slot>
            </div>
        </transition>
    </div>
</template>

<script>
export default {
    props: {
        /** Heading of the section */
        heading: {
            type: String,
            default: "",
        },
        /** Should the section be open by default? */
        defaultOpen: {
            type: Boolean,
            default: false,
        },
    },
    data() {
        return {
            isOpen: this.defaultOpen,
        };
    },
};
</script>

<style lang="scss" scoped>
.section-toggle {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    min-height: var(--control-height);
    padding: 0.5rem 0;
    gap: 0.75rem;
    border-bottom: 1px solid var(--color-border);
    text-align: start;
    overflow-wrap: anywhere;

    &:hover { color: var(--color-interactive-hover); }

    svg {
        flex: none;
        transition: transform var(--control-duration) var(--easing-out);
    }
}

.open {
    transform: rotate(180deg);
}
</style>
