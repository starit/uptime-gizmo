<template>
    <div>
        <SettingsList
            v-slot="{ item }"
            :items="$root.web3NetworkList"
            :add-label="$t('Setup Web3 Network')"
            :empty-label="$t('settingsNoNetworks')"
            :description="$t('web3NetworksHelp')"
            @add="$refs.dialog.show()"
            @edit="$refs.dialog.show($event)"
        >
            <strong>{{ item.name }}</strong>
            <span v-if="!item.active" class="gizmo-inline-badge tw-ms-2">{{ $t("Disabled") }}</span>
            <div class="gizmo-field-help tw-font-normal">
                <bdi v-if="item.rpcHost">{{ item.rpcHost }}</bdi>
                <span v-if="item.chainId" class="tw-ms-2">{{ $t("Chain ID") }} {{ item.chainId }}</span>
            </div>
        </SettingsList>

        <details class="tw-mt-4">
            <summary class="tw-py-2 tw-cursor-pointer">{{ $t("settingsSupportedNetworks") }}</summary>
            <p class="gizmo-field-help">{{ $t("web3NetworksSupported") }}</p>
            <p class="gizmo-field-help">{{ $t("web3NetworksIntro") }}</p>
        </details>

        <Web3NetworkDialog ref="dialog" />
    </div>
</template>

<script setup>
import Web3NetworkDialog from "../Web3NetworkDialog.vue";
import SettingsList from "./SettingsList.vue";
</script>
