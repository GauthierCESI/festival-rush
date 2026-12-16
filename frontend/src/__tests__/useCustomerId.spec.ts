import { beforeEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import {
  CUSTOMER_ID_STORAGE_KEY,
  DEFAULT_CUSTOMER_ID,
  isValidCustomerId,
  resetCustomerIdState,
  useCustomerId,
} from '../composables/useCustomerId'

describe('isValidCustomerId', () => {
  it.each(['alice', 'bob', 'a', '0', 'user_1', 'user-2', 'a'.repeat(64)])('accepte %s', (id) => {
    expect(isValidCustomerId(id)).toBe(true)
  })

  it.each(['', 'Alice', '-alice', '_bob', 'with space', 'é', 'a'.repeat(65), 'alice!'])(
    'refuse %s',
    (id) => {
      expect(isValidCustomerId(id)).toBe(false)
    },
  )
})

describe('useCustomerId', () => {
  beforeEach(() => {
    localStorage.clear()
    resetCustomerIdState()
  })

  it("vaut 'alice' par défaut", () => {
    const { customerId } = useCustomerId()
    expect(customerId.value).toBe(DEFAULT_CUSTOMER_ID)
  })

  it('relit une valeur valide depuis localStorage', () => {
    localStorage.setItem(CUSTOMER_ID_STORAGE_KEY, 'bob')
    expect(useCustomerId().customerId.value).toBe('bob')
  })

  it('ignore une valeur invalide stockée', () => {
    localStorage.setItem(CUSTOMER_ID_STORAGE_KEY, 'NOT VALID')
    expect(useCustomerId().customerId.value).toBe('alice')
  })

  it('persiste une nouvelle valeur valide et la partage entre appels', async () => {
    const { setCustomerId } = useCustomerId()
    expect(setCustomerId('bob')).toBe(true)
    await nextTick()
    expect(localStorage.getItem(CUSTOMER_ID_STORAGE_KEY)).toBe('bob')
    expect(useCustomerId().customerId.value).toBe('bob')
  })

  it('refuse une valeur invalide sans modifier l’état', async () => {
    const { customerId, setCustomerId } = useCustomerId()
    expect(setCustomerId('Bob!')).toBe(false)
    await nextTick()
    expect(customerId.value).toBe('alice')
    expect(localStorage.getItem(CUSTOMER_ID_STORAGE_KEY)).toBeNull()
  })
})
