<script setup lang="ts">
import { onMounted } from 'vue'
import { prepareShell } from './device'
onMounted(prepareShell)
</script>

<template>
  <header v-if="!$route.params.storeId && !$route.meta.spectator" class="appbar">
    <div class="bar-inner">
      <RouterLink to="/" class="brand" aria-label="Derby Deck events"><span class="flag" aria-hidden="true"></span>Derby Deck</RouterLink>
      <RouterLink to="/" class="events-link">Events</RouterLink>
    </div>
  </header>
  <main :class="{ 'event-main': $route.params.storeId || $route.meta.spectator }"><RouterView :key="String($route.params.storeId || $route.path)" /></main>
</template>
