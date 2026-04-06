type SplitLike = { userId: string; amount: number }
type ExpenseLike = { id: string; amount: number; currency: string; paidById: string; splits: SplitLike[] }
type SettlementLike = { id: string; payerId: string; receiverId: string; amount: number; currency: string }

export function deriveBalances(
  expenses: ExpenseLike[],
  settlements: SettlementLike[],
  convertFn: (amount: number, from: string, to: string) => number,
  baseCurrency: string
): Map<string, number> {
  const balances = new Map<string, number>()

  const add = (userId: string, delta: number) => {
    balances.set(userId, (balances.get(userId) ?? 0) + delta)
  }

  for (const expense of expenses) {
    // Payer gets back the full amount they paid (in base currency)
    add(expense.paidById, convertFn(expense.amount, expense.currency, baseCurrency))
    // Each participant owes their share
    for (const split of expense.splits) {
      add(split.userId, -convertFn(split.amount, expense.currency, baseCurrency))
    }
  }

  for (const settlement of settlements) {
    // Person who paid reduces their debt
    add(settlement.payerId, convertFn(settlement.amount, settlement.currency, baseCurrency))
    // Person who received is less owed
    add(settlement.receiverId, -convertFn(settlement.amount, settlement.currency, baseCurrency))
  }

  return balances
}
