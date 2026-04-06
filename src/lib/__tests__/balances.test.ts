import { deriveBalances } from '../balances'

const noConvert = (amount: number, _from: string, _to: string) => amount

describe('deriveBalances', () => {
  it('Alice pays €30 in group of 3: Alice +20, Bob -10, Carol -10', () => {
    const expenses = [
      {
        id: 'e1',
        amount: 30,
        currency: 'EUR',
        paidById: 'alice',
        splits: [
          { userId: 'alice', amount: 10 },
          { userId: 'bob', amount: 10 },
          { userId: 'carol', amount: 10 },
        ],
      },
    ]
    const balances = deriveBalances(expenses as any, [], noConvert, 'EUR')
    expect(balances.get('alice')).toBeCloseTo(20)
    expect(balances.get('bob')).toBeCloseTo(-10)
    expect(balances.get('carol')).toBeCloseTo(-10)
  })

  it('multiple expenses accumulate correctly', () => {
    const expenses = [
      {
        id: 'e1',
        amount: 30,
        currency: 'EUR',
        paidById: 'alice',
        splits: [
          { userId: 'alice', amount: 10 },
          { userId: 'bob', amount: 10 },
          { userId: 'carol', amount: 10 },
        ],
      },
      {
        id: 'e2',
        amount: 60,
        currency: 'EUR',
        paidById: 'bob',
        splits: [
          { userId: 'alice', amount: 20 },
          { userId: 'bob', amount: 20 },
          { userId: 'carol', amount: 20 },
        ],
      },
    ]
    const balances = deriveBalances(expenses as any, [], noConvert, 'EUR')
    // alice: +30 -10 -20 = 0
    // bob: -10 +60 -20 = +30
    // carol: -10 -20 = -30
    expect(balances.get('alice')).toBeCloseTo(0)
    expect(balances.get('bob')).toBeCloseTo(30)
    expect(balances.get('carol')).toBeCloseTo(-30)
  })

  it('settlement reduces balances correctly', () => {
    const expenses = [
      {
        id: 'e1',
        amount: 30,
        currency: 'EUR',
        paidById: 'alice',
        splits: [
          { userId: 'alice', amount: 10 },
          { userId: 'bob', amount: 10 },
          { userId: 'carol', amount: 10 },
        ],
      },
    ]
    const settlements = [
      { id: 's1', payerId: 'bob', receiverId: 'alice', amount: 10, currency: 'EUR' },
    ]
    const balances = deriveBalances(expenses as any, settlements as any, noConvert, 'EUR')
    expect(balances.get('alice')).toBeCloseTo(10)
    expect(balances.get('bob')).toBeCloseTo(0)
    expect(balances.get('carol')).toBeCloseTo(-10)
  })

  it('returns empty map for no expenses or settlements', () => {
    const balances = deriveBalances([], [], noConvert, 'EUR')
    expect(balances.size).toBe(0)
  })
})
