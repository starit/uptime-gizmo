<template>
    <main class="access-page">
        <div class="access-content" :class="{ 'access-content--wide': wide }">
            <header class="access-brand">
                <router-link v-if="homeLink" class="gizmo-focus-ring" to="/dashboard">
                    <BrandLogo />
                </router-link>
                <BrandLogo v-else />
                <select
                    id="language"
                    v-model="$root.language"
                    class="gizmo-native-control gizmo-native-select"
                    :aria-label="$t('Language')"
                >
                    <option v-for="lang in $i18n.availableLocales" :key="lang" :value="lang" :lang="lang">
                        {{ $i18n.messages[lang].languageName }}
                    </option>
                </select>
            </header>
            <section class="access-panel" aria-labelledby="access-title">
                <h1 id="access-title">{{ title }}</h1>
                <slot />
            </section>
        </div>
    </main>
</template>

<script setup>
import BrandLogo from "./BrandLogo.vue";

defineProps({
    title: { type: String, required: true },
    wide: Boolean,
    homeLink: Boolean,
});
</script>

<style lang="scss" scoped>
.access-page {
    display: flex;
    min-height: 100dvh;
    padding: clamp(0.75rem, 4vh, 3rem) min(1rem, 4vw) clamp(1rem, 10vh, 6rem);
    background: var(--color-surface-subtle);
    color: var(--color-text);
    overflow-wrap: anywhere;
}

:global(body.dark .access-page) { background: var(--color-bg); }

.access-content {
    container: access / inline-size;
    width: min(100%, 27rem);
    min-width: 0;
    margin: auto;

    &--wide {
        width: min(100%, 36rem);
        margin-block-start: min(5vh, 3rem);
    }
}

.access-brand {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.375rem;
    margin-bottom: 0.875rem;

    a { max-width: 100%; }

    :deep(img) {
        width: min(13.25rem, 52vw);
        height: auto;
        margin-inline-start: max(-1.125rem, -4vw);
    }

    select {
        width: min(9.5rem, 40vw);
        padding-inline-start: 0.5rem;
        background-color: var(--color-surface);
    }
}

.access-panel {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 1.25rem;
    padding: clamp(1rem, 5vw, 2rem);
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);

    h1 {
        margin: 0;
        font-size: var(--text-page-title);
        line-height: 1.3;
        text-wrap: balance;
    }
}

@container access (width < 17rem) {
    .access-brand select { width: 100%; }
    .access-panel { padding: 0.5rem; }
}

@media (max-height: 32rem) {
    .access-page { padding-block: 0.5rem; }
    .access-brand { margin-bottom: 0.375rem; }
    .access-brand :deep(img) { max-width: 10rem; }
    .access-panel { padding-block: 1rem; }
}
</style>
