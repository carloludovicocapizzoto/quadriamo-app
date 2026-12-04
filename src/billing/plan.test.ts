import { describe, expect, it } from 'vitest'
import { hasProEntitlementBadge } from './plan'

describe('badge Pro nel Profilo', () => {
  it('lo mostra per un entitlement effettivo, non per beta o preview Free', () => {
    expect(hasProEntitlementBadge({ pro: true, beta: false })).toBe(true) // Pro pagato
    expect(hasProEntitlementBadge({ pro: true, beta: true })).toBe(false) // accesso beta condiviso
    expect(hasProEntitlementBadge({ pro: false, beta: false })).toBe(false) // Free o preview Free
  })
})
