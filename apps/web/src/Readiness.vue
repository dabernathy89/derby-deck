<script setup lang="ts">
import { computed } from 'vue'
import type { Grant } from './permissions'
import { shellReady, shellProblem, storageAvailable } from './device'

const props = defineProps<{ role?: Grant['role'] }>()
const ready = computed(() => shellReady.value && storageAvailable.value === true)
const message = computed(() => {
  if (ready.value) return props.role === 'operator' ? 'Ready to race offline' : 'Ready to view offline'
  if (import.meta.env.DEV) return 'This preview can’t reopen offline.'
  if (shellProblem.value) return 'Reconnect and reopen Derby Deck before going offline.'
  return 'Preparing for offline use…'
})
</script>

<template>
  <p v-if="role && storageAvailable !== false" class="offline-status" data-testid="readiness" role="status">
    <span class="dot" :class="{ good: ready }" aria-hidden="true"></span>{{ message }}
  </p>
</template>
