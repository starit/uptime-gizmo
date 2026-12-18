<template>
    <StatusPage v-if="statusPageSlug" :override-slug="statusPageSlug" />
    <AccessPanel v-else-if="failed" :title="$t('loadingError')">
        <GizmoButton @click="load">{{ $t("accessRetry") }}</GizmoButton>
    </AccessPanel>
    <p v-else class="entry-progress" role="status">{{ $t("accessLoading") }}</p>
</template>

<script>
import axios from "axios";
import AccessPanel from "../components/AccessPanel.vue";
import GizmoButton from "../components/gizmo/GizmoButton.vue";
import { REQUEST_TIMEOUT_MS } from "../socket-requests.ts";
import StatusPage from "./StatusPage.vue";

export default {
    components: {
        AccessPanel,
        GizmoButton,
        StatusPage,
    },
    data() {
        return {
            statusPageSlug: null,
            failed: false,
        };
    },
    mounted() {
        this.load();
    },
    methods: {
        async load() {
            this.failed = false;
            // There are only 3 cases that could come in here.
            // 1. Matched status Page domain name
            // 2. Vue Frontend Dev
            // 3. Vue Frontend Dev (not setup database yet)
            let res;
            try {
                res = (await axios.get("/api/entry-page", { timeout: REQUEST_TIMEOUT_MS })).data;

                if (res.type === "statusPageMatchedDomain") {
                    this.statusPageSlug = res.statusPageSlug;
                    this.$root.forceStatusPageTheme = true;
                } else if (res.type === "entryPage") {
                    // Dev only. For production, the logic is in the server side
                    const entryPage = res.entryPage;
                    if (entryPage?.startsWith("statusPage-")) {
                        this.$router.push("/status/" + entryPage.replace("statusPage-", ""));
                    } else {
                        // should the old setting style still exist here?
                        this.$router.push("/dashboard");
                    }
                } else if (res.type === "setup-database") {
                    this.$router.push("/setup-database");
                } else {
                    this.$router.push("/dashboard");
                }
            } catch {
                this.failed = true;
            }
        },
    },
};
</script>

<style scoped>
.entry-progress {
    display: grid;
    min-height: 100dvh;
    place-items: center;
    color: var(--color-text-muted);
}
</style>
