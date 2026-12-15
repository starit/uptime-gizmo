<template>
    <div>
        <SettingsList
            v-slot="{ item }"
            :items="$root.remoteBrowserList"
            :add-label="$t('Add Remote Browser')"
            :empty-label="$t('settingsNoBrowsers')"
            @add="$refs.remoteBrowserDialog.show()"
            @edit="$refs.remoteBrowserDialog.show($event)"
        >
            {{ item.name }}
        </SettingsList>

        <div class="tw-mt-5">
            <h2 class="settings-heading">{{ $t("What is a Remote Browser?") }}</h2>
            <p class="gizmo-field-help">
                {{ $t("remoteBrowsersDescription") }}
                <a href="https://hub.docker.com/r/browserless/chrome">{{ $t("self-hosted container") }}</a>
            </p>
        </div>

        <RemoteBrowserDialog ref="remoteBrowserDialog" />
    </div>
</template>

<script setup>
import RemoteBrowserDialog from "../RemoteBrowserDialog.vue";
import SettingsList from "./SettingsList.vue";
</script>
