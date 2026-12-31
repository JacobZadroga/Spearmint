<script setup lang="ts">
interface WritableBackupFile {
  write(data: Blob): Promise<void>
  close(): Promise<void>
}

interface BackupFileHandle {
  createWritable(): Promise<WritableBackupFile>
}

interface BackupPickerWindow extends Window {
  showSaveFilePicker?: (options: {
    suggestedName: string
    types: Array<{
      description: string
      accept: Record<string, string[]>
    }>
  }) => Promise<BackupFileHandle>
}

const toast = useToast()
const backingUp = ref(false)
const lastBackup = ref<Date | null>(null)
const pickerSupported = ref(false)

const lastBackupLabel = computed(() => lastBackup.value
  ? new Intl.DateTimeFormat(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short'
    }).format(lastBackup.value)
  : 'No backup created this session')

function suggestedFilename() {
  const timestamp = new Date()
    .toISOString()
    .replace(/\.\d{3}Z$/, 'Z')
    .replaceAll(':', '-')

  return `spearmint-${timestamp}.sqlite`
}

function filenameFromResponse(response: Response, fallback: string) {
  const disposition = response.headers.get('Content-Disposition')
  return disposition?.match(/filename="([^"]+)"/)?.[1] ?? fallback
}

async function responseError(response: Response) {
  try {
    const body = await response.json() as { message?: string, statusMessage?: string }
    return body.message ?? body.statusMessage ?? 'The database backup could not be created.'
  } catch {
    return 'The database backup could not be created.'
  }
}

async function createBackup() {
  if (backingUp.value) return

  const picker = (window as BackupPickerWindow).showSaveFilePicker
  const fallbackName = suggestedFilename()
  let fileHandle: BackupFileHandle | null = null

  try {
    if (picker) {
      fileHandle = await picker({
        suggestedName: fallbackName,
        types: [{
          description: 'SQLite database backup',
          accept: { 'application/vnd.sqlite3': ['.sqlite'] }
        }]
      })
    }

    backingUp.value = true
    const response = await fetch('/api/backups/database', {
      headers: { Accept: 'application/octet-stream' }
    })

    if (!response.ok) throw new Error(await responseError(response))

    const backup = await response.blob()
    const filename = filenameFromResponse(response, fallbackName)

    if (fileHandle) {
      const writable = await fileHandle.createWritable()
      await writable.write(backup)
      await writable.close()
    } else {
      const url = URL.createObjectURL(backup)
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    }

    lastBackup.value = new Date()
    toast.show('Database backup saved.')
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return
    toast.show(error instanceof Error ? error.message : 'The database backup could not be created.', 'error')
  } finally {
    backingUp.value = false
  }
}

onMounted(() => {
  pickerSupported.value = typeof (window as BackupPickerWindow).showSaveFilePicker === 'function'
})
</script>

<template>
  <section class="card backup-card" aria-labelledby="database-backup-heading">
    <div class="backup-visual" aria-hidden="true">
      <span>DB</span>
      <i />
    </div>

    <div class="backup-content">
      <p class="eyebrow">Data protection</p>
      <h2 id="database-backup-heading">Database backup</h2>
      <p class="description">
        Export every account, category, and transaction as a portable SQLite database.
      </p>

      <dl class="backup-details">
        <div>
          <dt>Format</dt>
          <dd>SQLite database</dd>
        </div>
        <div>
          <dt>Destination</dt>
          <dd>{{ pickerSupported ? 'You choose before each backup' : 'Your browser’s download location' }}</dd>
        </div>
        <div>
          <dt>Last backup</dt>
          <dd>{{ lastBackupLabel }}</dd>
        </div>
      </dl>

      <button
        class="button button-primary backup-button"
        type="button"
        :disabled="backingUp"
        @click="createBackup"
      >
        <span aria-hidden="true">{{ backingUp ? '…' : '↓' }}</span>
        {{ backingUp ? 'Creating backup…' : pickerSupported ? 'Choose folder & create backup' : 'Download database backup' }}
      </button>

      <p class="backup-note">
        {{ pickerSupported
          ? 'Your browser will open a Save dialog. Select any accessible folder and confirm the filename.'
          : 'Your browser does not expose folder selection here, so the backup will use its configured download behavior.' }}
      </p>
    </div>

    <aside class="backup-guidance" aria-labelledby="backup-guidance-heading">
      <h3 id="backup-guidance-heading">What’s included</h3>
      <ul>
        <li>The complete database structure and its data</li>
        <li>Accounts, categories, and transactions</li>
        <li>A portable file that can replace the active database when the app is stopped</li>
      </ul>
      <p>Keep at least one recent copy outside this computer.</p>
    </aside>
  </section>
</template>

<style scoped>
.backup-card {
  display: grid;
  grid-template-columns: 10rem minmax(20rem, 1fr) minmax(15rem, .65fr);
  overflow: hidden;
}

.backup-visual {
  position: relative;
  display: grid;
  min-height: 25rem;
  place-items: center;
  overflow: hidden;
  background:
    radial-gradient(circle at 30% 20%, rgb(94 234 212 / 32%), transparent 9rem),
    linear-gradient(155deg, var(--mint-950), var(--mint-700));
}

.backup-visual::before,
.backup-visual::after,
.backup-visual i {
  content: '';
  position: absolute;
  width: 7.5rem;
  height: 3rem;
  border: 1px solid rgb(255 255 255 / 18%);
  border-radius: 50%;
}

.backup-visual::before {
  transform: translateY(-2.4rem);
  background: rgb(255 255 255 / 5%);
}

.backup-visual::after {
  transform: translateY(2.4rem);
}

.backup-visual i {
  box-shadow: 0 2.4rem 0 rgb(255 255 255 / 3%), 0 -2.4rem 0 rgb(255 255 255 / 3%);
}

.backup-visual span {
  position: relative;
  z-index: 1;
  display: grid;
  width: 4.5rem;
  aspect-ratio: 1;
  place-items: center;
  border: 1px solid rgb(255 255 255 / 24%);
  border-radius: 1.2rem;
  background: rgb(6 63 59 / 70%);
  color: var(--mint-300);
  font-size: 1rem;
  font-weight: 900;
  letter-spacing: .12em;
  box-shadow: 0 18px 40px rgb(0 0 0 / 20%);
}

.backup-content,
.backup-guidance {
  padding: clamp(1.35rem, 3vw, 2rem);
}

.backup-content .eyebrow {
  margin: 0 0 .45rem;
  color: var(--mint-700);
  font-size: .7rem;
  font-weight: 800;
  letter-spacing: .14em;
  text-transform: uppercase;
}

.backup-content h2 {
  margin: 0;
  font-size: clamp(1.4rem, 3vw, 2rem);
  letter-spacing: -.04em;
}

.description {
  max-width: 48ch;
  margin: .55rem 0 1.25rem;
  color: var(--muted);
}

.backup-details {
  display: grid;
  margin: 0 0 1.25rem;
  border-block: 1px solid var(--line);
}

.backup-details > div {
  display: grid;
  grid-template-columns: 7.5rem 1fr;
  gap: 1rem;
  padding: .7rem 0;
  border-bottom: 1px solid var(--line);
}

.backup-details > div:last-child {
  border-bottom: 0;
}

.backup-details dt {
  color: var(--muted);
  font-size: .7rem;
  font-weight: 750;
  letter-spacing: .07em;
  text-transform: uppercase;
}

.backup-details dd {
  margin: 0;
  font-size: .84rem;
  font-weight: 650;
}

.backup-button {
  width: 100%;
}

.backup-note {
  margin: .75rem 0 0;
  color: var(--muted);
  font-size: .74rem;
}

.backup-guidance {
  border-left: 1px solid var(--line);
  background: #fbfdfc;
}

.backup-guidance h3 {
  margin: 0 0 1rem;
  font-size: 1rem;
}

.backup-guidance ul {
  display: grid;
  gap: .75rem;
  margin: 0;
  padding-left: 1.2rem;
  color: #3d5551;
  font-size: .82rem;
}

.backup-guidance li::marker {
  color: var(--mint-600);
}

.backup-guidance p {
  margin: 1.2rem 0 0;
  padding: .9rem;
  border-radius: var(--radius-sm);
  background: var(--mint-50);
  color: var(--mint-800);
  font-size: .78rem;
}

@media (max-width: 960px) {
  .backup-card {
    grid-template-columns: 9rem 1fr;
  }

  .backup-guidance {
    grid-column: 1 / -1;
    border-top: 1px solid var(--line);
    border-left: 0;
  }

  .backup-visual {
    min-height: 23rem;
  }
}

@media (max-width: 620px) {
  .backup-card {
    grid-template-columns: 1fr;
  }

  .backup-visual {
    min-height: 9rem;
  }

  .backup-guidance {
    grid-column: auto;
  }

  .backup-details > div {
    grid-template-columns: 1fr;
    gap: .15rem;
  }
}
</style>
