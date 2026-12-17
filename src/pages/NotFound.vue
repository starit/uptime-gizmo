<template>
    <main class="not-found">
        <router-link :to="$root.isMobile ? '/dashboard' : '/'" class="brand gizmo-focus-ring">
            <BrandLogo class="brand-logo" />
        </router-link>
        <div class="message">
            <h1><span>404</span>{{ $t("Page Not Found") }}</h1>
            <p>{{ $t("The resource is no longer available.") }}</p>
            <p>{{ $t("There might be a typing error in the address.") }}</p>
            <div class="actions">
                <GizmoButton v-if="canGoBack" variant="secondary" @click="$router.back()">
                    {{ $t("Go back to the previous page.") }}
                </GizmoButton>
                <a href="/" class="gizmo-native-button gizmo-native-button--primary">{{ $t("Go back to home page.") }}</a>
            </div>
        </div>
    </main>
</template>

<script setup>
import BrandLogo from "../components/BrandLogo.vue";
import GizmoButton from "../components/gizmo/GizmoButton.vue";

const canGoBack = window.history.length > 1;
</script>

<style scoped lang="scss">
.not-found {
    display: grid;
    justify-items: center;
    align-content: start;
    gap: clamp(2.5rem, 10vh, 6rem);
    min-height: 100dvh;
    padding: clamp(1.25rem, 6vh, 4rem) 1.25rem;
    color: var(--color-text);
    background: var(--color-bg);
    overflow-wrap: anywhere;
    text-align: center;
}

.brand {
    width: min(13rem, 100%);

    .brand-logo {
        width: 100%;
        height: auto;
    }
}

.message {
    max-width: 28rem;
    text-wrap: balance;
}

h1 {
    margin: 0 0 0.75rem;
    font-size: var(--text-page-title);

    span {
        display: block;
        margin-bottom: 0.5rem;
        font-size: 3rem;
        line-height: 1;
        font-variant-numeric: tabular-nums;
        color: var(--color-text-muted);
    }
}

p {
    margin: 0;
    color: var(--color-text-muted);
    font-size: var(--text-name);
    line-height: var(--line-name);
}

.actions {
    display: flex;
    justify-content: center;
    flex-wrap: wrap;
    gap: 0.75rem;
    margin-top: 1.5rem;
}
</style>
