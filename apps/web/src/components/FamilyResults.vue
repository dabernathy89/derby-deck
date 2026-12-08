<script setup lang="ts">
import type { FamilyPage } from '@derby-deck/domain'
defineProps<{ page: FamilyPage }>()
function ordinal(value: number | null | undefined) {
  if (!value) return '—'
  const tens = value % 100
  const suffix = tens >= 11 && tens <= 13 ? 'th' : ({1:'st',2:'nd',3:'rd'} as Record<number,string>)[value % 10] || 'th'
  return value + suffix
}
</script>

<template>
  <article class="family-results">
    <header>{{ page.eventName }}</header>
    <div class="family-body"><h1>{{ page.raceName }} results</h1>
      <p v-if="!page.rows.length">No results available.</p>
      <ul v-else><li v-for="(row,index) in page.rows" :key="index">
        <strong v-if="page.fields.place" class="place">{{ ordinal(row.place) }}</strong>
        <img v-if="page.fields.photo && row.photo" :src="row.photo" alt="Car photo" loading="lazy" />
        <span v-if="page.fields.number" class="family-number">#{{ row.number }}</span>
        <span v-if="page.fields.name !== 'none' || page.fields.den" class="family-person"><b v-if="row.name">{{ row.name }}</b><small v-if="row.den">{{ row.den }}</small></span>
        <strong v-if="page.fields.score && row.score" class="family-score">{{ row.score }}</strong>
      </li></ul>
    </div>
  </article>
</template>
<style scoped>
.family-results { container-type:inline-size; font-family:'Atkinson Hyperlegible Next',system-ui,sans-serif; color:var(--color-ink); background:var(--color-surface); overflow-wrap:anywhere; }
.family-results header { padding:16px 18px; background:var(--color-appbar); color:white; font-size:18px; font-weight:700; }
.family-body { padding:20px 16px; }
.family-results h1 { font-size:26px; line-height:1.15; margin-bottom:18px; }
.family-results ul { list-style:none; margin:0; padding:0; }
.family-results li { display:flex; flex-wrap:wrap; align-items:center; gap:8px; min-height:56px; padding:8px 0; border-bottom:1px solid var(--color-border); }
.family-results img { flex:none; width:45px; height:40px; border-radius:4px; object-fit:cover; }
.family-number,.family-score,.place { flex:none; white-space:nowrap; font-family:'Atkinson Hyperlegible Mono',monospace; font-variant-numeric:tabular-nums; font-size:.92rem; }
.family-person { flex:1 1 104px; min-width:0; display:grid; gap:1px; }
.family-person small { color:var(--color-ink-muted); }
.family-score { margin-left:auto; }
@container (max-width: 420px) {
  .family-results li:has(.family-person):has(.family-score) { display:grid; grid-template-columns:auto auto minmax(0,1fr) auto; }
  .family-results .place { grid-row:1; grid-column:1; }
  .family-results .family-number { grid-row:1; grid-column:2; }
  .family-results .family-score { grid-row:1; grid-column:4; }
  .family-results img { grid-row:2; grid-column:1; }
  .family-results .family-person { grid-row:2; grid-column:1 / -1; }
  .family-results li:has(img) .family-person { grid-column:2 / -1; }
}
</style>
