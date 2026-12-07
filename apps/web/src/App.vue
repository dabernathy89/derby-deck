<script setup lang="ts">
import { onMounted } from 'vue'
import { prepareShell } from './device'
onMounted(prepareShell)
</script>

<template>
  <header class="appbar">
    <div class="bar-inner">
      <RouterLink to="/" class="brand" aria-label="Derby Deck events"><span class="flag" aria-hidden="true"></span>Derby Deck</RouterLink>
      <RouterLink to="/" class="events-link">Events</RouterLink>
    </div>
  </header>
  <main><RouterView :key="$route.path" /></main>
</template>
