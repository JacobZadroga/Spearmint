<script setup lang="ts">
import type { Tag, Transaction } from '#shared/types'
const props = defineProps<{ parts: Transaction[], disabled: boolean }>()
const tags = ref<Tag[]>([])
const selected = ref<number[]>([])
const newName = ref('')
const activeId = ref<number | null>(null)
const busy = ref(false)
const loaded = ref(false)
const errorMessage = ref('')
const toast = useToast()
const { formatCurrency } = useFormatters()
const savedById = ref<Record<number, number[]>>({})

watch(() => props.parts, parts => {
  savedById.value = Object.fromEntries(parts.map(part => [part.id, (part.tags ?? []).map(tag => tag.id)]))
  if (!parts.some(part => part.id === activeId.value)) activeId.value = parts[0]?.id ?? null
  selected.value = [...(activeId.value === null ? [] : savedById.value[activeId.value] ?? [])]
}, { immediate: true })
watch(activeId, id => { selected.value = [...(id === null ? [] : savedById.value[id] ?? [])] })

async function load() {
  busy.value = true
  errorMessage.value = ''
  try {
    tags.value = await $fetch<Tag[]>('/api/tags')
    loaded.value = true
  } catch (error) { errorMessage.value = error instanceof Error ? error.message : 'Unable to load tags.' }
  finally { busy.value = false }
}
async function create() {
  if (!newName.value.trim() || activeId.value === null) return
  busy.value = true
  errorMessage.value = ''
  try {
    const tag = await $fetch<Tag>('/api/tags', { method: 'POST', body: { name: newName.value } })
    tags.value = [...tags.value.filter(item => item.id !== tag.id), tag].sort((a, b) => a.name.localeCompare(b.name))
    selected.value = [...new Set([...selected.value, tag.id])]
    newName.value = ''
  } catch (error) { errorMessage.value = error instanceof Error ? error.message : 'Unable to create tag.' }
  finally { busy.value = false }
}
async function save() {
  if (activeId.value === null) return
  const id = activeId.value
  busy.value = true
  errorMessage.value = ''
  try {
    const saved = await $fetch<Tag[]>(`/api/transactions/${id}/tags`, { method: 'PUT', body: { tagIds: selected.value } })
    savedById.value[id] = saved.map(tag => tag.id)
    selected.value = [...savedById.value[id]!]
    toast.show('Tags saved.')
  } catch (error) { errorMessage.value = error instanceof Error ? error.message : 'Unable to save tags.' }
  finally { busy.value = false }
}
onMounted(load)
</script>
<template>
  <section class="card span-12" aria-labelledby="transaction-tags-heading">
    <div class="card-header"><h2 id="transaction-tags-heading">Tags</h2></div>
    <div class="card-body">
      <p>Tag each saved allocation independently. Save new splits before assigning tags.</p>
      <p v-if="errorMessage" role="alert">{{ errorMessage }}</p>
      <button v-if="!loaded" class="button button-secondary" type="button" :disabled="busy" @click="load">Load tags</button>
      <template v-else>
        <label class="field"><span>Allocation (save tags before switching)</span>
          <select v-model="activeId" class="select" :disabled="busy || disabled">
            <option v-for="part in parts" :key="part.id" :value="part.id">{{ part.description || part.category }} · {{ formatCurrency(part.amount) }} (#{{ part.id }})</option>
          </select>
        </label>
        <fieldset v-if="activeId !== null" :disabled="busy || disabled">
          <legend>Choose tags</legend>
          <p v-if="!tags.length">No tags yet. Create one below.</p>
          <div class="tag-options"><label v-for="tag in tags" :key="tag.id"><input v-model="selected" type="checkbox" :value="tag.id"> {{ tag.name }}</label></div>
          <form class="form-actions" @submit.prevent="create">
            <label class="field"><span>New tag</span><input v-model="newName" class="input" maxlength="100" placeholder="Rental Property 1" required></label>
            <button class="button button-secondary" type="submit">Create and select</button>
          </form>
          <button class="button button-primary" type="button" @click="save">Save tags for this allocation</button>
        </fieldset>
      </template>
    </div>
  </section>
</template>
<style scoped>
.tag-options { display: flex; flex-wrap: wrap; gap: .75rem 1.25rem; margin-block: .75rem; }
fieldset { border: 0; padding: 0; margin-block: 1rem; min-width: 0; }
</style>
