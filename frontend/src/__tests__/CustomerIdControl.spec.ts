import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import CustomerIdControl from '../components/CustomerIdControl.vue'
import { CUSTOMER_ID_STORAGE_KEY, resetCustomerIdState, useCustomerId } from '../composables/useCustomerId'

describe('CustomerIdControl', () => {
  beforeEach(() => {
    localStorage.clear()
    resetCustomerIdState()
  })

  it('affiche le client actif et marque le préréglage correspondant', () => {
    const wrapper = mount(CustomerIdControl)
    expect((wrapper.get('#customer-id').element as HTMLInputElement).value).toBe('alice')
    const pressed = wrapper.findAll('button.chip').map((b) => [b.text(), b.attributes('aria-pressed')])
    expect(pressed).toEqual([
      ['alice', 'true'],
      ['bob', 'false'],
      ['charlie', 'false'],
    ])
  })

  it('change de client via un bouton préréglé et le persiste', async () => {
    const wrapper = mount(CustomerIdControl)
    await wrapper.findAll('button.chip')[1]!.trigger('click')

    expect(useCustomerId().customerId.value).toBe('bob')
    expect(localStorage.getItem(CUSTOMER_ID_STORAGE_KEY)).toBe('bob')
    expect(wrapper.get('[role="status"]').text()).toBe('Client actif : bob')
    expect((wrapper.get('#customer-id').element as HTMLInputElement).value).toBe('bob')
  })

  it('applique une saisie valide (espaces retirés) à la soumission', async () => {
    const wrapper = mount(CustomerIdControl)
    await wrapper.get('#customer-id').setValue('  dave_1  ')
    await wrapper.get('form').trigger('submit')
    expect(useCustomerId().customerId.value).toBe('dave_1')
  })

  it('applique une saisie valide à la perte de focus', async () => {
    const wrapper = mount(CustomerIdControl)
    await wrapper.get('#customer-id').setValue('eve')
    await wrapper.get('#customer-id').trigger('blur')
    expect(useCustomerId().customerId.value).toBe('eve')
  })

  it('signale une saisie invalide et bloque sa validation', async () => {
    const wrapper = mount(CustomerIdControl)
    const input = wrapper.get('#customer-id')
    await input.setValue('Bob!')

    expect(input.attributes('aria-invalid')).toBe('true')
    expect(wrapper.get('#customer-id-error').text()).toContain('Identifiant invalide')
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeDefined()

    await input.trigger('blur')
    await wrapper.get('form').trigger('submit')
    expect(useCustomerId().customerId.value).toBe('alice')
    expect(wrapper.get('[role="status"]').text()).toBe('')
  })

  it('se synchronise si le client actif change ailleurs', async () => {
    const wrapper = mount(CustomerIdControl)
    useCustomerId().setCustomerId('charlie')
    await nextTick()
    expect((wrapper.get('#customer-id').element as HTMLInputElement).value).toBe('charlie')
  })
})
