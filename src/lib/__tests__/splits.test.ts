import { computeSplits, SplitInput } from '../splits'

describe('computeSplits — EQUAL', () => {
  it('splits evenly and payer absorbs rounding remainder', () => {
    // 10 / 3 = 3.333... payer should get 3.34 to absorb remainder
    const splits = computeSplits(10, 'alice', 'EQUAL', [
      { userId: 'alice' },
      { userId: 'bob' },
      { userId: 'carol' },
    ])
    const total = splits.reduce((s, r) => s + r.amount, 0)
    expect(total).toBeCloseTo(10)
    // Others get 3.33
    expect(splits.find(s => s.userId === 'bob')!.amount).toBeCloseTo(3.33)
    expect(splits.find(s => s.userId === 'carol')!.amount).toBeCloseTo(3.33)
    // Payer absorbs remainder
    expect(splits.find(s => s.userId === 'alice')!.amount).toBeCloseTo(3.34)
  })

  it('exact division produces equal shares', () => {
    const splits = computeSplits(30, 'alice', 'EQUAL', [
      { userId: 'alice' },
      { userId: 'bob' },
      { userId: 'carol' },
    ])
    splits.forEach(s => expect(s.amount).toBeCloseTo(10))
    expect(splits.reduce((s, r) => s + r.amount, 0)).toBeCloseTo(30)
  })
})

describe('computeSplits — PERCENTAGE', () => {
  it('assigns shares by percentage', () => {
    const splits = computeSplits(100, 'alice', 'PERCENTAGE', [
      { userId: 'alice', percentage: 50 },
      { userId: 'bob', percentage: 30 },
      { userId: 'carol', percentage: 20 },
    ])
    expect(splits.find(s => s.userId === 'alice')!.amount).toBeCloseTo(50)
    expect(splits.find(s => s.userId === 'bob')!.amount).toBeCloseTo(30)
    expect(splits.find(s => s.userId === 'carol')!.amount).toBeCloseTo(20)
  })

  it('throws if percentages do not sum to 100', () => {
    expect(() =>
      computeSplits(100, 'alice', 'PERCENTAGE', [
        { userId: 'alice', percentage: 50 },
        { userId: 'bob', percentage: 30 },
      ])
    ).toThrow('Percentages must sum to 100')
  })

  it('payer absorbs rounding remainder', () => {
    // 1/3 each = 33.33...%
    const splits = computeSplits(100, 'alice', 'PERCENTAGE', [
      { userId: 'alice', percentage: 33.34 },
      { userId: 'bob', percentage: 33.33 },
      { userId: 'carol', percentage: 33.33 },
    ])
    expect(splits.reduce((s, r) => s + r.amount, 0)).toBeCloseTo(100)
  })
})

describe('computeSplits — EXACT', () => {
  it('assigns exact amounts', () => {
    const splits = computeSplits(100, 'alice', 'EXACT', [
      { userId: 'alice', exactAmount: 50 },
      { userId: 'bob', exactAmount: 30 },
      { userId: 'carol', exactAmount: 20 },
    ])
    expect(splits.find(s => s.userId === 'alice')!.amount).toBeCloseTo(50)
    expect(splits.find(s => s.userId === 'bob')!.amount).toBeCloseTo(30)
    expect(splits.find(s => s.userId === 'carol')!.amount).toBeCloseTo(20)
  })

  it('throws if amounts do not sum to total', () => {
    expect(() =>
      computeSplits(100, 'alice', 'EXACT', [
        { userId: 'alice', exactAmount: 60 },
        { userId: 'bob', exactAmount: 30 },
      ])
    ).toThrow('Amounts must sum to 100')
  })
})

describe('computeSplits — EXCLUDE', () => {
  it('splits equally over included members only', () => {
    const splits = computeSplits(30, 'alice', 'EXCLUDE', [
      { userId: 'alice', included: true },
      { userId: 'bob', included: true },
      { userId: 'carol', included: false },
    ])
    // carol excluded — only alice and bob
    expect(splits).toHaveLength(2)
    expect(splits.find(s => s.userId === 'carol')).toBeUndefined()
    expect(splits.reduce((s, r) => s + r.amount, 0)).toBeCloseTo(30)
  })

  it('throws if all members are excluded', () => {
    expect(() =>
      computeSplits(30, 'alice', 'EXCLUDE', [
        { userId: 'alice', included: false },
        { userId: 'bob', included: false },
      ])
    ).toThrow('At least one member must be included')
  })
})
