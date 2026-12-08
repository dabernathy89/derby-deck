<script setup lang="ts">
import { ref, useId } from 'vue'
import { prepareCarPhoto } from '../roster-files'
import { messageFor } from '../roster'
import CarPhoto from './CarPhoto.vue'

const photo = defineModel<string | null>({ required: true })
defineProps<{ name: string }>()
const emit = defineEmits<{ busy: [boolean] }>()
const id = useId()
const busy = ref(false)
const error = ref('')
const captured = ref('')
const camera = ref<HTMLInputElement>()
function finishCapture(use: boolean) {
  if (use) photo.value = captured.value
  captured.value = ''
  emit('busy', false)
}
async function select(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file || busy.value) return
  error.value = ''
  busy.value = true
  emit('busy', true)
  try {
    const prepared = await prepareCarPhoto(file)
    if (input === camera.value) captured.value = prepared
    else photo.value = prepared
  }
  catch (cause) { error.value = messageFor(cause) }
  finally { input.value = ''; busy.value = false; emit('busy', Boolean(captured.value)) }
}
</script>

<template>
  <fieldset class="photo-field">
    <legend>Car photo</legend>
    <div v-show="!captured" class="photo-options">
      <CarPhoto :photo="photo" :name="name || 'Registered'" />
      <label class="file-action secondary" :for="id + '-file'">Upload photo
        <input :id="id + '-file'" class="file-select" type="file" accept="image/jpeg,image/png,image/webp" :disabled="busy" @change="select" />
      </label>
      <label class="file-action secondary" :for="id + '-camera'">Take photo
        <input :id="id + '-camera'" class="file-select" type="file" accept="image/jpeg,image/png,image/webp" ref="camera" capture="environment" :disabled="busy" @change="select" />
      </label>
    </div>
    <div v-if="captured" class="capture-review">
      <img :src="captured" :alt="(name || 'Car') + ' photo preview'" />
      <div class="actions"><button type="button" class="primary" :disabled="busy" @click="finishCapture(true)">Use photo</button>
        <button type="button" class="secondary" :disabled="busy" @click="camera?.click()">Retake</button>
        <button type="button" class="text-button" :disabled="busy" @click="finishCapture(false)">Cancel photo</button></div>
    </div>
    <p v-if="busy" role="status">Preparing photo…</p>
    <p v-if="error" role="alert" class="notice">{{ error }}</p>
  </fieldset>
</template>

<style scoped>
.capture-review img { display: block; max-width: 100%; max-height: 320px; object-fit: contain; margin-top: 8px; }
</style>
