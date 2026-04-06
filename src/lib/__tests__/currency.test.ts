import { convert, SUPPORTED_CURRENCIES } from '../currency'

describe('convert', () => {
  it('same currency returns same amount', () => {
    expect(convert(100, 'EUR', 'EUR')).toBe(100)
    expect(convert(50, 'USD', 'USD')).toBe(50)
  })

  it('EUR to USD', () => {
    expect(convert(100, 'EUR', 'USD')).toBeCloseTo(108)
  })

  it('USD to EUR', () => {
    expect(convert(108, 'USD', 'EUR')).toBeCloseTo(100)
  })

  it('USD to CHF (cross-rate)', () => {
    // 108 USD → 100 EUR → 95 CHF
    expect(convert(108, 'USD', 'CHF')).toBeCloseTo(95)
  })

  it('round-trip conversion is identity', () => {
    const original = 42.5
    const roundTrip = convert(convert(original, 'EUR', 'USD'), 'USD', 'EUR')
    expect(roundTrip).toBeCloseTo(original)
  })

  it('SUPPORTED_CURRENCIES includes EUR, USD, CHF', () => {
    expect(SUPPORTED_CURRENCIES).toContain('EUR')
    expect(SUPPORTED_CURRENCIES).toContain('USD')
    expect(SUPPORTED_CURRENCIES).toContain('CHF')
  })
})
