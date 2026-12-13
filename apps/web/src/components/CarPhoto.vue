<script setup lang="ts">
defineProps<{ photo?: string | null; name: string }>()
</script>

<template>
  <img v-if="photo" class="car-photo" :src="photo" :alt="name + ' car photo'" loading="lazy" />
  <span v-else class="car-photo photo-missing" role="img" aria-label="No car photo">
    No photo
  </span>
</template>

<style scoped>
.car-photo { display: inline-block; width: var(--car-photo-width, 64px); aspect-ratio: 4 / 3; object-fit: cover; background: var(--car-photo-background, #edf0f0); border-radius: 4px; flex: none; vertical-align: middle; }
.photo-missing { display: inline-grid; place-items: center; color: #718488; }
.photo-missing { font-size: .75rem; color: #4f6066; }
</style>
