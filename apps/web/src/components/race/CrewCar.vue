<script setup lang="ts">
import type { CrewLane } from '../../race-results'
import CarPhoto from '../CarPhoto.vue'
defineProps<{ car: CrewLane }>()
</script>

<template>
  <span class="crew-car"><CarPhoto :photo="car.photo" :name="car.carName" />
    <span><strong class="crew-number">#{{ car.number }}</strong> <b>{{ car.racer }}</b><small>{{ car.group }} · {{ car.carName }}</small></span>
  </span>
</template>

<style scoped>
.crew-car { display: flex; align-items: center; gap: 12px; overflow-wrap: anywhere; }
.crew-number { white-space: nowrap; font-family: 'Atkinson Hyperlegible Mono',monospace; font-weight: 700; }
small { display: block; color: var(--color-ink-muted); }
@media(max-width:640px) { .crew-car { gap: 6px; --car-photo-width: 42px; } }
</style>
