<script setup lang="ts">
import { ACCOUNT_TYPES, type Account, type AccountType, type Category } from '#shared/types'

useHead({ title: 'Administration' })

const api = useSpearmintApi()
const toast = useToast()
const accounts = ref<Account[]>([])
const categories = ref<Category[]>([])
const loading = ref(true)
const accountName = ref('')
const accountType = ref<AccountType | ''>('')
const categoryName = ref('')
const categoryExcludedFromCashFlow = ref(false)
const editingAccountId = ref<number | null>(null)
const editingCategoryId = ref<number | null>(null)
const updatingCategoryId = ref<number | null>(null)
const categoryForm = ref<HTMLFormElement | null>(null)
const categoryNameInput = ref<HTMLInputElement | null>(null)
const busy = ref(false)

async function load() {
  loading.value = true
  try {
    [accounts.value, categories.value] = await Promise.all([
      api.accounts.all(),
      api.categories.all()
    ])
  } catch (error) {
    toast.show(error instanceof Error ? error.message : 'Unable to load administration data.', 'error')
  } finally {
    loading.value = false
  }
}

function resetAccountForm() {
  accountName.value = ''
  accountType.value = ''
  editingAccountId.value = null
}

async function submitAccount() {
  if (!accountName.value.trim() || !accountType.value) return
  busy.value = true
  try {
    const body = { name: accountName.value.trim(), type: accountType.value }
    if (editingAccountId.value) {
      await api.accounts.update(editingAccountId.value, body)
      toast.show('Account updated.')
    } else {
      await api.accounts.create(body)
      toast.show('Account created.')
    }
    resetAccountForm()
    await load()
  } catch (error) {
    toast.show(error instanceof Error ? error.message : 'Unable to save the account.', 'error')
  } finally {
    busy.value = false
  }
}

function editAccount(account: Account) {
  accountName.value = account.name
  accountType.value = account.type
  editingAccountId.value = account.id
}

async function removeAccount(account: Account) {
  if (!confirm(`Delete “${account.name}” and all of its transactions? This cannot be undone.`)) return
  try {
    await api.accounts.remove(account.id)
    toast.show('Account and its transactions deleted.')
    await load()
  } catch (error) {
    toast.show(error instanceof Error ? error.message : 'Unable to delete the account.', 'error')
  }
}

function resetCategoryForm() {
  categoryName.value = ''
  categoryExcludedFromCashFlow.value = false
  editingCategoryId.value = null
}

async function submitCategory() {
  if (!categoryName.value.trim()) return
  busy.value = true
  try {
    if (editingCategoryId.value) {
      await api.categories.update(editingCategoryId.value, {
        name: categoryName.value.trim(),
        excludeFromCashFlow: categoryExcludedFromCashFlow.value
      })
      toast.show('Category updated.')
    } else {
      await api.categories.create({
        name: categoryName.value.trim(),
        excludeFromCashFlow: categoryExcludedFromCashFlow.value
      })
      toast.show('Category created.')
    }
    resetCategoryForm()
    await load()
  } catch (error) {
    toast.show(error instanceof Error ? error.message : 'Unable to save the category.', 'error')
  } finally {
    busy.value = false
  }
}

async function editCategory(category: Category) {
  categoryName.value = category.name
  categoryExcludedFromCashFlow.value = category.excludeFromCashFlow
  editingCategoryId.value = category.id
  await nextTick()
  categoryForm.value?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  categoryNameInput.value?.focus()
  categoryNameInput.value?.select()
}

async function toggleCategoryCashFlow(category: Category) {
  updatingCategoryId.value = category.id
  try {
    const updated = await api.categories.update(category.id, {
      name: category.name,
      excludeFromCashFlow: !category.excludeFromCashFlow
    })
    const index = categories.value.findIndex(item => item.id === category.id)
    if (index !== -1) categories.value[index] = updated
    if (editingCategoryId.value === category.id) {
      categoryExcludedFromCashFlow.value = updated.excludeFromCashFlow
    }
    toast.show(updated.excludeFromCashFlow
      ? `${updated.name} excluded from cash-flow totals.`
      : `${updated.name} included in cash-flow totals.`)
  } catch (error) {
    toast.show(error instanceof Error ? error.message : 'Unable to update the category.', 'error')
  } finally {
    updatingCategoryId.value = null
  }
}

async function removeCategory(category: Category) {
  if (!confirm(`Delete the “${category.name}” category?`)) return
  try {
    await api.categories.remove(category.id)
    toast.show('Category deleted.')
    await load()
  } catch (error) {
    toast.show(error instanceof Error ? error.message : 'This category could not be deleted.', 'error')
  }
}

onMounted(load)
</script>

<template>
  <div>
    <PageHeader
      eyebrow="Workspace settings"
      title="Keep your financial structure tidy."
      description="Manage the accounts and categories that organize Spearmint, and keep a portable backup of your data."
    />

    <LoadingState v-if="loading" label="Loading workspace settings…" />
    <div v-else class="panel-grid admin-grid">
      <section class="card span-6" aria-labelledby="accounts-heading">
        <div class="card-header">
          <div>
            <h2 id="accounts-heading">Accounts</h2>
            <p>{{ accounts.length }} configured</p>
          </div>
          <span class="admin-icon" aria-hidden="true">$</span>
        </div>
        <form class="card-body admin-form" @submit.prevent="submitAccount">
          <label class="field">
            <span>Account name</span>
            <input v-model="accountName" class="input" maxlength="255" placeholder="Everyday checking" required>
          </label>
          <label class="field">
            <span>Account type</span>
            <select v-model="accountType" class="select" required>
              <option value="" disabled>Select a type…</option>
              <option v-for="type in ACCOUNT_TYPES" :key="type" :value="type">{{ type }}</option>
            </select>
          </label>
          <div class="form-actions">
            <button class="button button-primary" type="submit" :disabled="busy">
              {{ editingAccountId ? 'Save account' : 'Add account' }}
            </button>
            <button v-if="editingAccountId" class="button button-secondary" type="button" @click="resetAccountForm">Cancel</button>
          </div>
        </form>
        <div class="admin-list">
          <StatePanel v-if="!accounts.length" title="No accounts yet" message="Add one above to begin importing transactions." />
          <article v-for="account in accounts" :key="account.id" class="admin-item">
            <span><strong>{{ account.name }}</strong><small>{{ account.type }} · ID {{ account.id }}</small></span>
            <span class="item-actions">
              <button class="button button-secondary button-small" type="button" @click="editAccount(account)">Edit</button>
              <button class="button button-danger button-small" type="button" @click="removeAccount(account)">Delete</button>
            </span>
          </article>
        </div>
      </section>

      <section class="card span-6" aria-labelledby="categories-heading">
        <div class="card-header">
          <div>
            <h2 id="categories-heading">Categories</h2>
            <p>{{ categories.length }} configured</p>
          </div>
          <span class="admin-icon" aria-hidden="true">#</span>
        </div>
        <form
          ref="categoryForm"
          :class="['card-body', 'admin-form', 'category-form', { 'is-editing': editingCategoryId }]"
          @submit.prevent="submitCategory"
        >
          <div v-if="editingCategoryId" class="editing-notice" role="status">
            Editing <strong>{{ categoryName }}</strong>. Change the name or reporting setting, then save.
          </div>
          <label class="field">
            <span>Category name</span>
            <input ref="categoryNameInput" v-model="categoryName" class="input" maxlength="255" placeholder="Home projects" required>
          </label>
          <label class="checkbox-field">
            <input v-model="categoryExcludedFromCashFlow" type="checkbox">
            <span>
              <strong>Exclude from cash-flow totals</strong>
              <small>Transactions stay visible, but do not count toward headline income, expenses, or net cash flow.</small>
            </span>
          </label>
          <div class="form-actions">
            <button class="button button-primary" type="submit" :disabled="busy">
              {{ editingCategoryId ? 'Save category' : 'Add category' }}
            </button>
            <button v-if="editingCategoryId" class="button button-secondary" type="button" @click="resetCategoryForm">Cancel</button>
          </div>
        </form>
        <div class="admin-list">
          <StatePanel v-if="!categories.length" title="No categories yet" message="Create Uncategorized first, then add the categories you need." />
          <article v-for="category in categories" :key="category.id" class="admin-item">
            <span>
              <strong>{{ category.name }}</strong>
              <small>Category ID {{ category.id }}<template v-if="category.excludeFromCashFlow"> · Excluded from cash-flow totals</template></small>
            </span>
            <span class="item-actions">
              <label class="category-toggle">
                <input
                  type="checkbox"
                  :checked="category.excludeFromCashFlow"
                  :disabled="updatingCategoryId === category.id"
                  @change="toggleCategoryCashFlow(category)"
                >
                <span>Exclude from totals</span>
              </label>
              <button class="button button-secondary button-small" type="button" @click="editCategory(category)">Edit</button>
              <button
                class="button button-danger button-small"
                type="button"
                :disabled="category.name.toLowerCase() === 'uncategorized'"
                @click="removeCategory(category)"
              >Delete</button>
            </span>
          </article>
        </div>
      </section>

      <DatabaseQueryCard class="span-12" />
      <DatabaseBackupCard class="span-12" />
    </div>
  </div>
</template>

<style scoped>
.admin-grid { align-items: start; }
.card { overflow: hidden; }
.card-header p { margin: .2rem 0 0; color: var(--muted); font-size: .76rem; }
.admin-icon { display: grid; width: 2.3rem; aspect-ratio: 1; place-items: center; border-radius: .7rem; background: var(--mint-50); color: var(--mint-700); font-weight: 900; }
.admin-form { display: grid; grid-template-columns: 1fr 11rem; align-items: end; gap: .75rem; background: #fbfdfc; border-bottom: 1px solid var(--line); }
.admin-form .form-actions { margin: 0; grid-column: 1 / -1; }
.category-form { grid-template-columns: 1fr; }
.category-form.is-editing { box-shadow: inset 4px 0 var(--mint-500); background: var(--mint-50); }
.editing-notice { padding: .7rem .8rem; border-radius: .65rem; background: white; color: var(--mint-800); font-size: .8rem; }
.checkbox-field { display: flex; align-items: flex-start; gap: .65rem; padding: .8rem; border: 1px solid var(--line); border-radius: .75rem; background: white; }
.checkbox-field input { margin-top: .2rem; accent-color: var(--mint-700); }
.checkbox-field span { display: grid; gap: .15rem; }
.checkbox-field small { color: var(--muted); line-height: 1.4; }
.admin-list { display: grid; }
.admin-item { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: 1rem 1.25rem; border-bottom: 1px solid var(--line); }
.admin-item:last-child { border-bottom: 0; }
.admin-item > span:first-child { display: grid; gap: .12rem; }
.admin-item small { color: var(--muted); font-size: .72rem; }
.item-actions { display: flex; gap: .5rem; }
.category-toggle { display: inline-flex; align-items: center; gap: .4rem; padding: .4rem .55rem; border: 1px solid var(--line); border-radius: .55rem; background: #fbfdfc; color: var(--muted); font-size: .7rem; font-weight: 700; white-space: nowrap; cursor: pointer; }
.category-toggle:has(input:checked) { border-color: var(--mint-300); background: var(--mint-50); color: var(--mint-800); }
.category-toggle:has(input:disabled) { opacity: .6; cursor: wait; }
.category-toggle input { accent-color: var(--mint-700); }
@media (max-width: 560px) {
  .admin-form { grid-template-columns: 1fr; }
  .admin-item { align-items: flex-start; flex-direction: column; }
  .item-actions { width: 100%; flex-wrap: wrap; }
  .category-toggle { width: 100%; }
  .item-actions .button { width: auto; flex: 1; }
}
</style>
