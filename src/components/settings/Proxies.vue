<template>
    <div>
        <SettingsList
            v-slot="{ item }"
            :items="$root.proxyList"
            :add-label="$t('Setup Proxy')"
            :empty-label="$t('settingsNoProxies')"
            :description="$t('proxyDescription')"
            can-clone
            @add="$refs.proxyDialog.show()"
            @edit="$refs.proxyDialog.show($event)"
            @clone="$refs.proxyDialog.showClone($event)"
        >
            <bdi>{{ item.host }}:{{ item.port }}</bdi> ({{ item.protocol }})
            <span v-if="item.default === true" class="gizmo-inline-badge tw-ms-2">{{ $t("Default") }}</span>
            <span v-if="item.active === false" class="gizmo-inline-badge tw-ms-2">{{ $t("Disabled") }}</span>
        </SettingsList>

        <ProxyDialog ref="proxyDialog" />
    </div>
</template>

<script setup>
import ProxyDialog from "../ProxyDialog.vue";
import SettingsList from "./SettingsList.vue";
</script>
