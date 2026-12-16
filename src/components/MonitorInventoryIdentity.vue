<template>
    <div class="inventory-identity" :class="{ 'has-status': $slots.default }">
        <router-link v-if="linked" :to="href" class="monitor-name-link monitor-name-link--linked" :title="monitor.name">
            {{ monitor.name }}
        </router-link>
        <span v-else class="monitor-name-link" :title="monitor.name">{{ monitor.name }}</span>
        <slot />
        <div v-if="hasMeta" class="monitor-meta">
            <span class="meta-text">
                <span class="type-id" :title="typeLabel">{{ typeLabel }}</span>
                <span v-if="target" class="target-label" :title="target">{{ target }}</span>
            </span>
            <span v-if="groupLabel || shownTags.length" class="monitor-context">
                <span v-if="groupLabel" class="group-path" :title="groupLabel">
                    <font-awesome-icon icon="folder-open" aria-hidden="true" />
                    {{ groupLabel }}
                </span>
                <span v-if="shownTags.length" class="monitor-tags">
                    <Tag v-for="tag in shownTags" :key="tag.tag_id" :item="tag" size="sm" />
                    <span v-if="hiddenTagCount > 0" class="tag-overflow" :title="hiddenTagNames">
                        +{{ hiddenTagCount }}
                    </span>
                </span>
            </span>
        </div>
    </div>
</template>

<script>
import Tag from "./Tag.vue";

export default {
    components: {
        Tag,
    },
    props: {
        monitor: {
            type: Object,
            required: true,
        },
        href: {
            type: String,
            required: true,
        },
        typeLabel: {
            type: String,
            required: true,
        },
        target: {
            type: String,
            default: "",
        },
        groupLabel: {
            type: String,
            default: "",
        },
        /** Maximum number of visible tags. Zero shows all tags. */
        maxTags: {
            type: Number,
            default: 0,
        },
        linked: {
            type: Boolean,
            default: true,
        },
    },
    computed: {
        shownTags() {
            const tags = this.monitor.tags || [];
            return this.maxTags > 0 ? tags.slice(0, this.maxTags) : tags;
        },
        hiddenTagCount() {
            return (this.monitor.tags || []).length - this.shownTags.length;
        },
        hiddenTagNames() {
            return (this.monitor.tags || [])
                .slice(this.shownTags.length)
                .map(tag => tag.name)
                .join(", ");
        },
        hasMeta() {
            return Boolean(this.typeLabel || this.target || this.groupLabel) || (this.monitor.tags || []).length > 0;
        },
    },
};
</script>

<style lang="scss" scoped>
.inventory-identity {
    min-width: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-items: start;
    gap: 0.2rem 0.5rem;

    &.has-status { grid-template-columns: minmax(0, 1fr) auto; }
}

.monitor-name-link {
    font-size: var(--text-name);
    line-height: var(--line-name);
    color: var(--color-text);
    font-weight: var(--weight-medium);
    text-decoration: none;
}

.monitor-name-link--linked {
    &:hover {
        color: var(--color-interactive);
        text-decoration: underline;
    }

    &:focus-visible {
        outline: 2px solid var(--color-focus-ring);
        outline-offset: 2px;
    }
}

.monitor-meta,
.monitor-context {
    grid-column: 1 / -1;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.125rem 0.625rem;
    min-width: 0;
    color: var(--color-text-muted);
    font-size: var(--text-meta);
    line-height: var(--line-meta);
}

.monitor-name-link,
.meta-text,
.group-path {
    /* stylelint-disable-next-line value-no-vendor-prefix */
    display: -webkit-box;
    /* stylelint-disable-next-line value-no-vendor-prefix */
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    overflow: hidden;
    overflow-wrap: anywhere;
}

.type-id {
    font-family: "IBM Plex Mono", "Noto Sans Mono", monospace;
}

.target-label::before {
    content: "·";
    margin-inline: 0.375rem;
}

.group-path {
    -webkit-line-clamp: 2;

    svg { margin-inline-end: 0.125rem; }
}

/* In a narrow card, put type and status together above two full-width lines
   of information. Keep the names and endpoints free of side columns. */
@container (max-width: 18rem) {
    .has-status {
        .monitor-meta,
        .meta-text { display: contents; }

        .type-id {
            grid-row: 1;
            align-self: center;
            overflow-wrap: anywhere;
        }

        .monitor-name-link {
            grid-column: 1 / -1;
            grid-row: 2;
        }

        .target-label {
            grid-column: 1 / -1;
            /* stylelint-disable-next-line value-no-vendor-prefix */
            display: -webkit-box;
            /* stylelint-disable-next-line value-no-vendor-prefix */
            -webkit-box-orient: vertical;
            -webkit-line-clamp: 4;
            overflow: hidden;
            overflow-wrap: anywhere;
        }

        .target-label::before { content: none; }
    }
}

/*
 * Kept together and out of the text flow, so tags wrap as a block instead of
 * threading between the words.
 */
.monitor-tags {
    display: flex;
    flex: 0 0 auto;
    flex-wrap: nowrap;
    align-items: center;
    gap: 0.25rem;
    max-width: 100%;

    > :deep(.gizmo-tag) {
        /* A long tag value should leave room for its shorter neighbours. */
        min-width: min(3.5rem, 24%);
    }
}

.tag-overflow {
    flex: 0 0 auto;
    color: var(--color-text-muted);
    font-size: 0.75rem;
    font-variant-numeric: tabular-nums;
}
</style>
