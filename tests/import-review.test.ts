// @vitest-environment happy-dom

import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h, ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import ImportBatchHistory from '../app/components/ImportBatchHistory.vue'
import ImportReviewRows from '../app/components/ImportReviewRows.vue'
import ImportPage from '../app/pages/import.vue'

const { importBatches, undoImport, previewImport, commitImport } = vi.hoisted(() => ({
  importBatches: vi.fn(), undoImport: vi.fn(), previewImport: vi.fn(), commitImport: vi.fn()
}))
vi.mock('../app/composables/useSpearmintApi', () => ({
  useSpearmintApi: () => ({
    accounts: { all: async () => [{ id: 1, name: 'Checking', type: 'Checking' }] },
    categories: { all: async () => [{ id: 1, name: 'Uncategorized' }] },
    transactions: { importBatches, undoImport, previewImport, import: commitImport }
  })
}))
vi.mock('../app/composables/useToast', () => ({ useToast: () => ({ show: vi.fn() }) }))
vi.mock('../app/composables/useFormatters', () => ({
  useFormatters: () => ({ formatDate: String, formatCurrency: String })
}))

describe('duplicate review', () => {
  it('displays unknown categories and lets users select individual duplicate rows', async () => {
    const included = ref<number[]>([])
    const transaction = { date: '2026-02-28', description: 'Coffee', amount: -5.25 }
    const rows = [
      { line: 3, errors: [], duplicate: true, transaction, unknownCategoryName: 'Drinks', categoryName: 'Uncategorized' },
      { line: 16, errors: [], duplicate: true, transaction, unknownCategoryName: '', categoryName: 'Dining' },
      { line: 24, errors: ['Enter a valid date in the selected format.'], duplicate: false, transaction: null, unknownCategoryName: '', categoryName: '' }
    ]
    const wrapper = mount(defineComponent({
      setup: () => () => h(ImportReviewRows, {
        rows,
        included: included.value,
        'onUpdate:included': (next: number[]) => { included.value = next },
        importing: false,
        formatDate: value => value,
        formatCurrency: value => String(value)
      })
    }))

    expect(wrapper.text()).toContain('Unknown category “Drinks”')
    expect(wrapper.text()).toContain('Uncategorized')
    expect(wrapper.text()).toContain('Include line 16')
    expect(wrapper.text()).toContain('Line 24. Enter a valid date in the selected format.')
    const [first, second] = wrapper.findAll('input[type=checkbox]')
    expect(first!.element).toHaveProperty('checked', false)
    expect(second!.element).toHaveProperty('checked', false)
    await second!.setValue(true)
    expect(included.value).toEqual([16])
    expect(first!.element).toHaveProperty('checked', false)
    await second!.setValue(false)
    expect(included.value).toEqual([])
  })
})

describe('import history', () => {
  it('confirms the selected batch before undoing and shows the updated status', async () => {
    const batch = {
      id: 4, filename: 'checking.csv', accountName: 'Checking', createdAt: '2026-02-28T12:00:00Z',
      sourceRows: 4, acceptedRows: 2, duplicateRows: 1, failedRows: 1, status: 'completed'
    }
    importBatches.mockResolvedValueOnce([batch]).mockResolvedValueOnce([{ ...batch, status: 'undone' }])
    undoImport.mockResolvedValueOnce({ ...batch, status: 'undone' })
    const wrapper = mount(ImportBatchHistory, {
      props: { refreshCount: 0 },
      global: { stubs: { LoadingState: true, StatePanel: true } }
    })

    await flushPromises()
    await wrapper.get('button').trigger('click')
    expect(undoImport).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('including edits and splits')
    await wrapper.findAll('button').find(button => button.text() === 'Confirm undo')!.trigger('click')
    await flushPromises()
    expect(undoImport).toHaveBeenCalledExactlyOnceWith(4)
    expect(wrapper.text()).toContain('Undone')
    expect(wrapper.findAll('button')).toHaveLength(0)
  })
})

describe('CSV validation in the import page', () => {
  it('shows errors by source line and prevents even a partial import', async () => {
    vi.stubGlobal('useHead', vi.fn())
    const wrapper = mount(ImportPage, {
      global: { stubs: { PageHeader: true, ImportBatchHistory: true, NuxtLink: true }, components: { ImportReviewRows } }
    })
    try {
      const content = 'Date,Description,Amount\n02/28/2026,"Coffee\nShop",-5.25\n02/30/2026,Invalid,"12,34"'
      const file = new File([content], 'statement.csv')
      await wrapper.get('.drop-zone').trigger('drop', { dataTransfer: { files: [file] } })
      await flushPromises()
      await wrapper.findAll('button').find(button => button.text().includes('Map columns'))!.trigger('click')
      await flushPromises()
      await wrapper.findAll('select')[0]!.setValue(1)
      const dateFormat = wrapper.findAll('label').find(label => label.text().startsWith('Date format'))!.get('select')
      expect((dateFormat.element as HTMLSelectElement).value).toBe('')
      await dateFormat.setValue('mdy')
      await wrapper.findAll('button').find(button => button.text().includes('Review import'))!.trigger('click')

      expect(wrapper.text()).toContain('Line 4. Enter a valid date in the selected format.')
      expect(wrapper.text()).toContain('Enter a nonzero amount with valid grouping')
      expect(wrapper.get('.button-success').element).toHaveProperty('disabled', true)
      expect(previewImport).not.toHaveBeenCalled()
      expect(commitImport).not.toHaveBeenCalled()
    } finally {
      wrapper.unmount()
      vi.unstubAllGlobals()
    }
  })
})
