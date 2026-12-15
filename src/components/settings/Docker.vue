<template>
    <div>
        <SettingsList
            v-slot="{ item }"
            :items="$root.dockerHostList"
            :add-label="$t('Setup Docker Host')"
            :empty-label="$t('settingsNoDocker')"
            @add="$refs.dockerHostDialog.show()"
            @edit="$refs.dockerHostDialog.show($event)"
        >
            {{ item.name }}
        </SettingsList>

        <DockerHostDialog ref="dockerHostDialog" />
    </div>
</template>

<script setup>
import DockerHostDialog from "../DockerHostDialog.vue";
import SettingsList from "./SettingsList.vue";
</script>
