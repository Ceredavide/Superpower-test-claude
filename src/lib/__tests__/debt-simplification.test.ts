import { simplifyDebts, Transaction } from '../debt-simplification'

describe('simplifyDebts', () => {
  it('returns empty array when all balances are zero', () => {
    const balances = new Map([['alice', 0], ['bob', 0]])
    expect(simplifyDebts(balances)).toHaveLength(0)
  })

  it('simple case: one debtor, one creditor', () => {
    const balances = new Map([['alice', -10], ['bob', 10]])
    const txs = simplifyDebts(balances)
    expect(txs).toHaveLength(1)
    expect(txs[0]).toEqual({ fromUserId: 'alice', toUserId: 'bob', amount: 10 })
  })

  it('chain debt: Alice owes Bob €10, Bob owes Carol €10 → Alice pays Carol €10', () => {
    const balances = new Map([
      ['alice', -10],
      ['bob', 0],
      ['carol', 10],
    ])
    const txs = simplifyDebts(balances)
    expect(txs).toHaveLength(1)
    expect(txs[0]).toEqual({ fromUserId: 'alice', toUserId: 'carol', amount: 10 })
  })

  it('three-way: produces minimum transactions', () => {
    // alice: -30, bob: +10, carol: +20
    const balances = new Map([
      ['alice', -30],
      ['bob', 10],
      ['carol', 20],
    ])
    const txs = simplifyDebts(balances)
    expect(txs).toHaveLength(2)
    const totalPaid = txs.reduce((s, t) => s + t.amount, 0)
    expect(totalPaid).toBeCloseTo(30)
  })

  it('filters out near-zero balances (< 0.01)', () => {
    const balances = new Map([['alice', -0.001], ['bob', 0.001]])
    expect(simplifyDebts(balances)).toHaveLength(0)
  })
})
