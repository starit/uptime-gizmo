<template>
    <textarea v-model="model" class="gizmo-control gizmo-control--textarea gizmo-focus-ring"></textarea>
</template>

<script setup>
const model = defineModel({ type: String, default: "" });
</script>
