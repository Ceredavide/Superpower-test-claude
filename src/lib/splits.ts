export type SplitInput = {
  userId: string
  percentage?: number
  exactAmount?: number
  included?: boolean
}

export type SplitResult = {
  userId: string
  amount: number
}

export function computeSplits(
  total: number,
  paidById: string,
  mode: 'EQUAL' | 'PERCENTAGE' | 'EXACT' | 'EXCLUDE',
  inputs: SplitInput[]
): SplitResult[] {
  switch (mode) {
    case 'EQUAL':
      return computeEqual(total, paidById, inputs.map(i => i.userId))
    case 'PERCENTAGE':
      return computePercentage(total, paidById, inputs)
    case 'EXACT':
      return computeExact(total, inputs)
    case 'EXCLUDE':
      return computeExclude(total, paidById, inputs)
  }
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

function computeEqual(total: number, paidById: string, userIds: string[]): SplitResult[] {
  const share = round2(total / userIds.length)
  const results: SplitResult[] = userIds.map(userId => ({ userId, amount: share }))
  // Payer absorbs floating-point remainder
  const othersSum = results
    .filter(r => r.userId !== paidById)
    .reduce((s, r) => s + r.amount, 0)
  const payer = results.find(r => r.userId === paidById)
  if (payer) payer.amount = round2(total - othersSum)
  return results
}

function computePercentage(total: number, paidById: string, inputs: SplitInput[]): SplitResult[] {
  const totalPct = inputs.reduce((s, i) => s + (i.percentage ?? 0), 0)
  if (Math.abs(totalPct - 100) > 0.01) {
    throw new Error(`Percentages must sum to 100, got ${round2(totalPct)}`)
  }
  const results: SplitResult[] = inputs.map(i => ({
    userId: i.userId,
    amount: round2((i.percentage! / 100) * total),
  }))
  // Payer absorbs floating-point remainder
  const othersSum = results
    .filter(r => r.userId !== paidById)
    .reduce((s, r) => s + r.amount, 0)
  const payer = results.find(r => r.userId === paidById)
  if (payer) payer.amount = round2(total - othersSum)
  return results
}

function computeExact(total: number, inputs: SplitInput[]): SplitResult[] {
  const inputTotal = inputs.reduce((s, i) => s + (i.exactAmount ?? 0), 0)
  if (Math.abs(inputTotal - total) > 0.01) {
    throw new Error(`Amounts must sum to ${total}, got ${round2(inputTotal)}`)
  }
  return inputs.map(i => ({ userId: i.userId, amount: i.exactAmount! }))
}

function computeExclude(total: number, paidById: string, inputs: SplitInput[]): SplitResult[] {
  const included = inputs.filter(i => i.included !== false)
  if (included.length === 0) {
    throw new Error('At least one member must be included')
  }
  return computeEqual(total, paidById, included.map(i => i.userId))
}
