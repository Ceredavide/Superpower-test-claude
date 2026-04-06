// Rates: 1 EUR = X units of currency
// To convert A → B: (amount / RATES[A]) * RATES[B]
export const RATES: Record<string, number> = {
  EUR: 1,
  USD: 1.08,
  CHF: 0.95,
}

export const SUPPORTED_CURRENCIES = Object.keys(RATES)

export function convert(amount: number, from: string, to: string): number {
  if (from === to) return amount
  const inEur = amount / (RATES[from] ?? 1)
  return Math.round(inEur * (RATES[to] ?? 1) * 100) / 100
}
