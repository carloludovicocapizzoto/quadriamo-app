import { expect, it } from 'vitest'
import { guessCurrency } from './names'

it('propone la valuta della prima regione, anche se la seconda lingua è inglese', () => {
  expect(guessCurrency(['it-IT', 'en-US'])).toBe('EUR')
  expect(guessCurrency(['en-IE', 'en-GB'])).toBe('EUR')
  expect(guessCurrency(['fr', 'fr-CH'])).toBe('CHF')
  expect(guessCurrency(['en-Latn-GB', 'en-US'])).toBe('GBP')
  expect(guessCurrency(['en-US', 'it-IT'])).toBe('USD')
  expect(guessCurrency([])).toBe('EUR')
})
