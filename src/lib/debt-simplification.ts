export type Transaction = {
  fromUserId: string
  toUserId: string
  amount: number
}

export function simplifyDebts(balances: Map<string, number>): Transaction[] {
  const transactions: Transaction[] = []

  // Clone, filtering out near-zero balances
  const bs = new Map(
    Array.from(balances.entries()).filter(([, v]) => Math.abs(v) > 0.01)
  )

  while (bs.size > 0) {
    // Find the biggest creditor and biggest debtor
    let maxCreditorId = ''
    let maxCreditorAmt = -Infinity
    let maxDebtorId = ''
    let maxDebtorAmt = Infinity

    for (const [userId, amount] of bs) {
      if (amount > maxCreditorAmt) { maxCreditorAmt = amount; maxCreditorId = userId }
      if (amount < maxDebtorAmt) { maxDebtorAmt = amount; maxDebtorId = userId }
    }

    // Transaction: debtor pays creditor the smaller of the two amounts
    const txAmount = Math.round(Math.min(maxCreditorAmt, Math.abs(maxDebtorAmt)) * 100) / 100
    transactions.push({ fromUserId: maxDebtorId, toUserId: maxCreditorId, amount: txAmount })

    // Update balances
    const newCreditorAmt = Math.round((maxCreditorAmt - txAmount) * 100) / 100
    const newDebtorAmt = Math.round((maxDebtorAmt + txAmount) * 100) / 100

    if (Math.abs(newCreditorAmt) < 0.01) bs.delete(maxCreditorId)
    else bs.set(maxCreditorId, newCreditorAmt)

    if (Math.abs(newDebtorAmt) < 0.01) bs.delete(maxDebtorId)
    else bs.set(maxDebtorId, newDebtorAmt)
  }

  return transactions
}
