<script setup lang="ts">
import type { ImportBatch } from '#shared/types'
import { onMounted, ref, watch } from 'vue'
import { useSpearmintApi } from '../composables/useSpearmintApi'
import { useToast } from '../composables/useToast'

const props = defineProps<{ refreshCount: number }>()
const api = useSpearmintApi()
const toast = useToast()
const batches = ref<ImportBatch[]>([])
const failed = ref(false)
const loading = ref(true)
const confirming = ref<number | null>(null)
const undoing = ref(false)
let loadVersion = 0

async function load() {
  const version = ++loadVersion
  loading.value = true
  failed.value = false
  try {
    const result = await api.transactions.importBatches()
    if (version === loadVersion) batches.value = result
  } catch {
    if (version === loadVersion) failed.value = true
  } finally {
    if (version === loadVersion) loading.value = false
  }
}

async function undo(id: number) {
  if (undoing.value) return
  undoing.value = true
  try {
    await api.transactions.undoImport(id)
    confirming.value = null
    toast.show('Import undone.')
    await load()
  } catch (error) {
    toast.show(error instanceof Error ? error.message : 'Unable to undo the import.', 'error')
  } finally {
    undoing.value = false
  }
}

onMounted(load)
watch(() => props.refreshCount, load)
</script>

<template>
  <section class="card import-history" aria-labelledby="import-history-heading">
    <div class="card-header"><h2 id="import-history-heading">Import history</h2></div>
    <LoadingState v-if="loading" label="Loading import history…" />
    <StatePanel v-else-if="failed" tone="error" title="Import history could not be loaded">
      <button class="button button-secondary button-small" type="button" @click="load">Try again</button>
    </StatePanel>
    <p v-else-if="!batches.length" class="card-body">No import batches recorded yet.</p>
    <div v-else class="table-wrap">
      <table>
        <thead>
          <tr>
            <th scope="col">File and account</th>
            <th scope="col">Imported at</th>
            <th scope="col">Rows</th>
            <th scope="col">Status</th>
            <th scope="col"><span class="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="batch in batches" :key="batch.id">
            <td><strong>{{ batch.filename }}</strong><br>{{ batch.accountName }}</td>
            <td><time :datetime="batch.createdAt">{{ new Date(batch.createdAt).toLocaleString() }}</time></td>
            <td>
              {{ batch.sourceRows }} source · {{ batch.acceptedRows }} accepted<br>
              {{ batch.duplicateRows }} duplicates skipped · {{ batch.failedRows }} failed
            </td>
            <td>{{ batch.status === 'completed' ? 'Complete' : batch.status === 'failed' ? 'Failed' : 'Undone' }}</td>
            <td>
              <template v-if="confirming === batch.id">
                <p>This removes the remaining transactions from this batch, including edits and splits.</p>
                <button class="button button-secondary button-small" type="button" :disabled="undoing" @click="undo(batch.id)">Confirm undo</button>
                <button class="button button-secondary button-small" type="button" :disabled="undoing" @click="confirming = null">Cancel</button>
              </template>
              <button
                v-else-if="batch.status === 'completed' && batch.acceptedRows"
                class="button button-secondary button-small"
                type="button"
                :disabled="undoing"
                @click="confirming = batch.id"
              >Undo import</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<style scoped>
.import-history { max-width: 68rem; margin-top: 1.25rem; overflow: hidden; }
.import-history td p { margin: 0 0 .5rem; }
.import-history td button + button { margin-left: .35rem; }
</style>
