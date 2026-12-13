<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { normalizeEmail, validEmail, type AccessRole, type VolunteerGrant } from '@derby-deck/domain'
import { listVolunteers, removeVolunteer, roleNames, saveVolunteer } from '../volunteers'
import { messageFor } from '../roster'

const props = defineProps<{ storeId: string }>()
const volunteers = ref<VolunteerGrant[]>([])
const signInOpen = ref(true)
const loading = ref(true)
const online = ref(true)
const busy = ref(false)
const adding = ref(false)
const email = ref('')
const role = ref<AccessRole>('operator')
const error = ref('')
const notice = ref('')

function apply(list: { volunteers: VolunteerGrant[]; signInOpen: boolean }) {
  volunteers.value = list.volunteers
  signInOpen.value = list.signInOpen
  online.value = true
}
async function refresh() {
  try { apply(await listVolunteers(props.storeId)) }
  catch { online.value = false }
  finally { loading.value = false }
}
onMounted(refresh)
function start() { adding.value = true; email.value = ''; role.value = 'operator'; error.value = ''; notice.value = '' }
async function run(action: () => Promise<{ volunteers: VolunteerGrant[]; signInOpen: boolean }>, done: string) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    apply(await action())
    notice.value = done
    adding.value = false
  } catch (cause) {
    error.value = messageFor(cause)
  } finally { busy.value = false }
}
function add() {
  const address = normalizeEmail(email.value)
  if (!validEmail(address)) { error.value = 'Enter the volunteer’s full email address.'; return }
  void run(() => saveVolunteer(props.storeId, address, role.value), address + ' can now open this event.')
}
function change(volunteer: VolunteerGrant, next: AccessRole) {
  if (next === volunteer.role) return
  void run(() => saveVolunteer(props.storeId, volunteer.email, next), volunteer.email + ' · ' + roleNames[next] + '.')
}
function remove(volunteer: VolunteerGrant) {
  if (!window.confirm('Remove ' + volunteer.email + ' from this event? Their devices disconnect right away.')) return
  void run(() => removeVolunteer(props.storeId, volunteer.email), volunteer.email + ' was removed.')
}
</script>

<template>
  <section class="card volunteers-card" data-testid="volunteers">
    <div class="section-heading"><h2>Volunteers</h2><button v-if="!adding && online" class="secondary" @click="start">Add volunteer</button></div>
    <p class="muted">People you add here can open this event from its link after they sign in. Only you can change this list.</p>
    <p v-if="!signInOpen && !loading && online" class="notice" role="status">This copy of Derby Deck only lets listed emails sign in. A new volunteer also needs to be added to the sign-in list when the app is next deployed.</p>
    <p v-if="error" class="notice" role="alert">{{ error }}</p><p v-if="notice" role="status">{{ notice }}</p>
    <p v-if="!online" class="notice" role="status">The volunteer list is unavailable offline. <button class="text-button" @click="refresh">Retry</button></p>
    <form v-if="adding" @submit.prevent="add">
      <label for="volunteer-email">Email address</label><input id="volunteer-email" v-model="email" type="email" autocomplete="off" required maxlength="254" autofocus>
      <fieldset><legend>Access</legend><div class="row-choices">
        <label class="inline-check"><input v-model="role" type="radio" value="operator">Runs races and changes records</label>
        <label class="inline-check"><input v-model="role" type="radio" value="viewer">Views only</label>
      </div></fieldset>
      <div class="actions"><button type="submit" class="primary" :disabled="busy">Add volunteer</button><button type="button" class="secondary" @click="adding=false;error=''">Cancel</button></div>
    </form>
    <p v-else-if="loading" role="status">Loading volunteers…</p>
    <p v-else-if="online && !volunteers.length" class="muted">No volunteers added in the app.</p>
    <div v-for="v in volunteers" :key="v.email" class="setup-row">
      <strong>{{ v.email }}</strong>
      <div class="actions">
        <label class="sr-only" :for="'role-'+v.email">Access for {{ v.email }}</label>
        <select :id="'role-'+v.email" :value="v.role" :disabled="busy" @change="change(v, ($event.target as HTMLSelectElement).value as AccessRole)">
          <option value="operator">{{ roleNames.operator }}</option><option value="viewer">{{ roleNames.viewer }}</option>
        </select>
        <button class="text-button" :disabled="busy" :aria-label="'Remove '+v.email" @click="remove(v)">Remove</button>
      </div>
    </div>
  </section>
</template>
