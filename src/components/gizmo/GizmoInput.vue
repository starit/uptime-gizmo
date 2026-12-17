<template>
    <input v-model="model" class="gizmo-control gizmo-focus-ring" />
</template>

<script setup>
const model = defineModel({ type: [String, Number], default: "" });
</script>
