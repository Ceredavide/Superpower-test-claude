# Expense Tracker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a full 10-level Splitwise-like expense tracker from scratch using Next.js 14, Prisma, PostgreSQL, and NextAuth.

**Architecture:** Feature-slice API routes under `src/app/api/`, pure business logic functions in `src/lib/`, all balances derived on-demand from expenses — never stored. This means edit/delete balance consistency (Level 5) is automatic.

**Tech Stack:** Next.js 14 (App Router, TypeScript), Prisma ORM, PostgreSQL, NextAuth.js (credentials), bcryptjs, Tailwind CSS, Jest + ts-jest

---

## File Map

```
prisma/
  schema.prisma                        # Full schema (all 10 levels baked in from day 1)
src/
  lib/
    db.ts                              # Prisma singleton
    auth.ts                            # NextAuth options (shared between handler + API routes)
    balances.ts                        # PURE: derive Map<userId, number> from expenses + settlements
    splits.ts                          # PURE: compute ExpenseSplit[] for 4 split modes
    debt-simplification.ts             # PURE: greedy minimum-transaction algorithm
    currency.ts                        # PURE: hardcoded rates + convert()
    __tests__/
      balances.test.ts
      splits.test.ts
      debt-simplification.test.ts
      currency.test.ts
  types/
    index.ts                           # Shared TS types (GroupWithMembers, ExpenseWithSplits, etc.)
    next-auth.d.ts                     # Augment Session to include user.id
  app/
    layout.tsx                         # Root layout with SessionProvider
    api/
      auth/[...nextauth]/route.ts      # NextAuth handler
      register/route.ts                # POST — create user
      groups/
        route.ts                       # GET (list my groups), POST (create group)
        [id]/
          route.ts                     # GET (group detail + balances), PATCH (update), DELETE
          members/route.ts             # POST (invite member by email/name)
          members/[memberId]/route.ts  # DELETE (member leaves — Level 10)
          expenses/route.ts            # GET (list expenses), POST (create + compute splits)
          expenses/[expenseId]/route.ts # PATCH (edit + recompute splits), DELETE
          settlements/route.ts         # GET (suggested), POST (mark as paid)
          analytics/route.ts           # GET (spending breakdown — Level 7)
    (auth)/
      login/page.tsx
      register/page.tsx
    groups/
      page.tsx                         # List groups + create group form
      [id]/
        page.tsx                       # Group detail: expenses, balances, settle-up
        analytics/page.tsx             # Level 7: spending breakdown
```

---

## Task 1: Project Bootstrap

**Files:**
- Create: `package.json` (via CLI)
- Create: `.env.local`
- Create: `jest.config.ts`
- Create: `tailwind.config.ts`

- [ ] **Step 1: Scaffold Next.js project**

```bash
cd /Users/davideceresa/Documents/Code/GitHub/Superpower-test-claude
npx create-next-app@14 . --typescript --tailwind --eslint --app --no-src-dir --import-alias "@/*"
```

When prompted: answer yes to all defaults.

- [ ] **Step 2: Move generated files into src/ layout and install deps**

```bash
mkdir -p src/app src/lib src/types
mv app src/ && mv lib src/ 2>/dev/null || true
npm install @prisma/client next-auth bcryptjs
npm install -D prisma @types/bcryptjs jest ts-jest @types/jest
npx prisma init --datasource-provider postgresql
```

- [ ] **Step 3: Configure .env.local**

```bash
cat > .env.local << 'EOF'
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/expense_tracker"
NEXTAUTH_SECRET="replace-with-a-random-32-char-string"
NEXTAUTH_URL="http://localhost:3000"
EOF
```

- [ ] **Step 4: Configure Jest**

Create `jest.config.ts`:
```typescript
import type { Config } from 'jest'

const config: Config = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  testMatch: ['**/src/lib/__tests__/**/*.test.ts'],
}

export default config
```

Add to `package.json` scripts:
```json
"test": "jest",
"test:watch": "jest --watch"
```

- [ ] **Step 5: Verify Next.js starts**

```bash
npm run dev
```
Expected: server starts on http://localhost:3000 with no errors.

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "chore: bootstrap Next.js 14 project with Prisma and Jest"
```

---

## Task 2: Prisma Schema

**Files:**
- Create/Modify: `prisma/schema.prisma`

- [ ] **Step 1: Write full schema**

Replace `prisma/schema.prisma` contents:
```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

model User {
  id                  String        @id @default(cuid())
  email               String        @unique
  name                String
  passwordHash        String
  createdAt           DateTime      @default(now())
  memberships         GroupMember[]
  paidExpenses        Expense[]     @relation("PaidBy")
  createdExpenses     Expense[]     @relation("CreatedBy")
  settlements         Settlement[]  @relation("Payer")
  receivedSettlements Settlement[]  @relation("Receiver")
  expenseSplits       ExpenseSplit[]
}

model Group {
  id                 String             @id @default(cuid())
  name               String
  currency           String             @default("EUR")
  createdAt          DateTime           @default(now())
  members            GroupMember[]
  expenses           Expense[]
  settlements        Settlement[]
  recurringExpenses  RecurringExpense[]
}

model GroupMember {
  id       String    @id @default(cuid())
  userId   String
  groupId  String
  joinedAt DateTime  @default(now())
  leftAt   DateTime?
  user     User      @relation(fields: [userId], references: [id])
  group    Group     @relation(fields: [groupId], references: [id])

  @@unique([userId, groupId])
}

model Expense {
  id          String       @id @default(cuid())
  groupId     String
  title       String
  amount      Float
  currency    String       @default("EUR")
  category    String       @default("Other")
  date        DateTime
  paidById    String
  splitMode   SplitMode    @default(EQUAL)
  createdById String
  createdAt   DateTime     @default(now())
  recurringId String?
  group       Group        @relation(fields: [groupId], references: [id])
  paidBy      User         @relation("PaidBy", fields: [paidById], references: [id])
  createdBy   User         @relation("CreatedBy", fields: [createdById], references: [id])
  splits      ExpenseSplit[]
  recurring   RecurringExpense? @relation(fields: [recurringId], references: [id])
}

model ExpenseSplit {
  id        String  @id @default(cuid())
  expenseId String
  userId    String
  amount    Float
  expense   Expense @relation(fields: [expenseId], references: [id], onDelete: Cascade)
  user      User    @relation(fields: [userId], references: [id])
}

enum SplitMode {
  EQUAL
  PERCENTAGE
  EXACT
  EXCLUDE
}

model RecurringExpense {
  id        String    @id @default(cuid())
  groupId   String
  interval  Interval
  nextDue   DateTime
  paused    Boolean   @default(false)
  template  Json
  instances Expense[]
  group     Group     @relation(fields: [groupId], references: [id])
}

enum Interval {
  WEEKLY
  MONTHLY
}

model Settlement {
  id         String   @id @default(cuid())
  groupId    String
  payerId    String
  receiverId String
  amount     Float
  currency   String   @default("EUR")
  paidAt     DateTime @default(now())
  group      Group    @relation(fields: [groupId], references: [id])
  payer      User     @relation("Payer", fields: [payerId], references: [id])
  receiver   User     @relation("Receiver", fields: [receiverId], references: [id])
}
```

- [ ] **Step 2: Run migration**

```bash
npx prisma migrate dev --name init
```

Expected: migration created, Prisma Client generated, no errors.

- [ ] **Step 3: Verify Prisma Client works**

```bash
npx prisma studio
```

Expected: Prisma Studio opens at http://localhost:5555 showing all tables. Close it after verifying.

- [ ] **Step 4: Commit**

```bash
git add prisma/
git commit -m "feat: add full Prisma schema with all 10-level fields"
```

---

## Task 3: Shared Infrastructure (db.ts, types, NextAuth types)

**Files:**
- Create: `src/lib/db.ts`
- Create: `src/types/index.ts`
- Create: `src/types/next-auth.d.ts`

- [ ] **Step 1: Create Prisma singleton**

Create `src/lib/db.ts`:
```typescript
import { PrismaClient } from '@prisma/client'

const globalForPrisma = globalThis as unknown as { prisma: PrismaClient }

export const prisma = globalForPrisma.prisma ?? new PrismaClient()

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma
```

- [ ] **Step 2: Create shared types**

Create `src/types/index.ts`:
```typescript
import type { Expense, ExpenseSplit, Settlement, User, GroupMember, Group } from '@prisma/client'

export type ExpenseWithSplits = Expense & {
  splits: ExpenseSplit[]
  paidBy: Pick<User, 'id' | 'name' | 'email'>
  createdBy: Pick<User, 'id' | 'name' | 'email'>
}

export type GroupMemberWithUser = GroupMember & {
  user: Pick<User, 'id' | 'name' | 'email'>
}

export type GroupWithMembers = Group & {
  members: GroupMemberWithUser[]
}

export type BalanceMap = Map<string, number>

export type SuggestedTransaction = {
  fromUserId: string
  fromUserName: string
  toUserId: string
  toUserName: string
  amount: number
  currency: string
}
```

- [ ] **Step 3: Augment NextAuth session type**

Create `src/types/next-auth.d.ts`:
```typescript
import 'next-auth'
import 'next-auth/jwt'

declare module 'next-auth' {
  interface Session {
    user: {
      id: string
      email: string
      name: string
    }
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    id: string
  }
}
```

- [ ] **Step 4: Commit**

```bash
git add src/lib/db.ts src/types/
git commit -m "feat: add Prisma singleton, shared types, NextAuth type augmentation"
```

---

## Task 4: Pure Function — balances.ts

**Files:**
- Create: `src/lib/balances.ts`
- Create: `src/lib/__tests__/balances.test.ts`

- [ ] **Step 1: Write failing tests**

Create `src/lib/__tests__/balances.test.ts`:
```typescript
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
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx jest src/lib/__tests__/balances.test.ts
```

Expected: FAIL — `Cannot find module '../balances'`

- [ ] **Step 3: Implement balances.ts**

Create `src/lib/balances.ts`:
```typescript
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
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx jest src/lib/__tests__/balances.test.ts
```

Expected: PASS — 4 tests pass

- [ ] **Step 5: Commit**

```bash
git add src/lib/balances.ts src/lib/__tests__/balances.test.ts
git commit -m "feat: add pure deriveBalances function with tests"
```

---

## Task 5: Pure Function — splits.ts

**Files:**
- Create: `src/lib/splits.ts`
- Create: `src/lib/__tests__/splits.test.ts`

- [ ] **Step 1: Write failing tests**

Create `src/lib/__tests__/splits.test.ts`:
```typescript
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
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
npx jest src/lib/__tests__/splits.test.ts
```

Expected: FAIL — `Cannot find module '../splits'`

- [ ] **Step 3: Implement splits.ts**

Create `src/lib/splits.ts`:
```typescript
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
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx jest src/lib/__tests__/splits.test.ts
```

Expected: PASS — all tests pass

- [ ] **Step 5: Commit**

```bash
git add src/lib/splits.ts src/lib/__tests__/splits.test.ts
git commit -m "feat: add pure computeSplits function for all 4 split modes with tests"
```

---

## Task 6: Pure Function — debt-simplification.ts

**Files:**
- Create: `src/lib/debt-simplification.ts`
- Create: `src/lib/__tests__/debt-simplification.test.ts`

- [ ] **Step 1: Write failing tests**

Create `src/lib/__tests__/debt-simplification.test.ts`:
```typescript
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
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx jest src/lib/__tests__/debt-simplification.test.ts
```

Expected: FAIL — `Cannot find module '../debt-simplification'`

- [ ] **Step 3: Implement debt-simplification.ts**

Create `src/lib/debt-simplification.ts`:
```typescript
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
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx jest src/lib/__tests__/debt-simplification.test.ts
```

Expected: PASS — all 5 tests pass

- [ ] **Step 5: Commit**

```bash
git add src/lib/debt-simplification.ts src/lib/__tests__/debt-simplification.test.ts
git commit -m "feat: add greedy debt simplification algorithm with tests"
```

---

## Task 7: Pure Function — currency.ts

**Files:**
- Create: `src/lib/currency.ts`
- Create: `src/lib/__tests__/currency.test.ts`

- [ ] **Step 1: Write failing tests**

Create `src/lib/__tests__/currency.test.ts`:
```typescript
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
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx jest src/lib/__tests__/currency.test.ts
```

Expected: FAIL — `Cannot find module '../currency'`

- [ ] **Step 3: Implement currency.ts**

Create `src/lib/currency.ts`:
```typescript
// Rates: 1 EUR = X units of currency
// To convert A → B: (amount / RATES[A]) * RATES[B]
const RATES: Record<string, number> = {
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
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npx jest src/lib/__tests__/currency.test.ts
```

Expected: PASS — all 6 tests pass

- [ ] **Step 5: Run full test suite**

```bash
npx jest
```

Expected: PASS — all tests pass across all 4 test files

- [ ] **Step 6: Commit**

```bash
git add src/lib/currency.ts src/lib/__tests__/currency.test.ts
git commit -m "feat: add currency conversion utility with hardcoded EUR/USD/CHF rates"
```

---

## Task 8: Auth Backend

**Files:**
- Create: `src/lib/auth.ts`
- Create: `src/app/api/auth/[...nextauth]/route.ts`
- Create: `src/app/api/register/route.ts`

- [ ] **Step 1: Create NextAuth options**

Create `src/lib/auth.ts`:
```typescript
import type { NextAuthOptions } from 'next-auth'
import CredentialsProvider from 'next-auth/providers/credentials'
import bcrypt from 'bcryptjs'
import { prisma } from '@/lib/db'

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: 'credentials',
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Password', type: 'password' },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null
        const user = await prisma.user.findUnique({
          where: { email: credentials.email },
        })
        if (!user) return null
        const valid = await bcrypt.compare(credentials.password, user.passwordHash)
        if (!valid) return null
        return { id: user.id, email: user.email, name: user.name }
      },
    }),
  ],
  session: { strategy: 'jwt' },
  pages: { signIn: '/login' },
  callbacks: {
    async jwt({ token, user }) {
      if (user) token.id = user.id
      return token
    },
    async session({ session, token }) {
      if (session.user) session.user.id = token.id
      return session
    },
  },
}
```

- [ ] **Step 2: Create NextAuth handler**

Create `src/app/api/auth/[...nextauth]/route.ts`:
```typescript
import NextAuth from 'next-auth'
import { authOptions } from '@/lib/auth'

const handler = NextAuth(authOptions)
export { handler as GET, handler as POST }
```

- [ ] **Step 3: Create register endpoint**

Create `src/app/api/register/route.ts`:
```typescript
import { NextRequest, NextResponse } from 'next/server'
import bcrypt from 'bcryptjs'
import { prisma } from '@/lib/db'

export async function POST(req: NextRequest) {
  const body = await req.json()
  const { email, name, password } = body

  if (!email || !name || !password) {
    return NextResponse.json({ error: 'email, name, and password are required' }, { status: 400 })
  }

  const existing = await prisma.user.findUnique({ where: { email } })
  if (existing) {
    return NextResponse.json({ error: 'Email already registered' }, { status: 409 })
  }

  const passwordHash = await bcrypt.hash(password, 10)
  const user = await prisma.user.create({
    data: { email, name, passwordHash },
    select: { id: true, email: true, name: true },
  })

  return NextResponse.json(user, { status: 201 })
}
```

- [ ] **Step 4: Test register endpoint manually**

Start the dev server (`npm run dev`), then in a new terminal:
```bash
curl -s -X POST http://localhost:3000/api/register \
  -H "Content-Type: application/json" \
  -d '{"email":"alice@test.com","name":"Alice","password":"password123"}' | jq
```

Expected: `{"id":"...","email":"alice@test.com","name":"Alice"}`

- [ ] **Step 5: Commit**

```bash
git add src/lib/auth.ts src/app/api/auth/ src/app/api/register/
git commit -m "feat: add NextAuth credentials auth with register endpoint"
```

---

## Task 9: Auth UI (Level 1 — Part 1)

**Files:**
- Modify: `src/app/layout.tsx`
- Create: `src/app/providers.tsx`
- Create: `src/app/(auth)/login/page.tsx`
- Create: `src/app/(auth)/register/page.tsx`

- [ ] **Step 1: Create SessionProvider wrapper**

Create `src/app/providers.tsx`:
```typescript
'use client'
import { SessionProvider } from 'next-auth/react'

export function Providers({ children }: { children: React.ReactNode }) {
  return <SessionProvider>{children}</SessionProvider>
}
```

- [ ] **Step 2: Update root layout**

Replace `src/app/layout.tsx`:
```typescript
import type { Metadata } from 'next'
import { Inter } from 'next/font/google'
import './globals.css'
import { Providers } from './providers'

const inter = Inter({ subsets: ['latin'] })

export const metadata: Metadata = {
  title: 'Expense Tracker',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={inter.className}>
        <Providers>{children}</Providers>
      </body>
    </html>
  )
}
```

- [ ] **Step 3: Create register page**

Create `src/app/(auth)/register/page.tsx`:
```typescript
'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'

export default function RegisterPage() {
  const router = useRouter()
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')
    setLoading(true)
    const fd = new FormData(e.currentTarget)
    const res = await fetch('/api/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: fd.get('email'),
        name: fd.get('name'),
        password: fd.get('password'),
      }),
    })
    setLoading(false)
    if (!res.ok) {
      const data = await res.json()
      setError(data.error ?? 'Registration failed')
      return
    }
    router.push('/login')
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <div className="bg-white p-8 rounded-lg shadow w-full max-w-sm">
        <h1 className="text-2xl font-bold mb-6">Create account</h1>
        <form onSubmit={handleSubmit} className="space-y-4">
          <input name="name" type="text" placeholder="Full name" required className="w-full border px-3 py-2 rounded" />
          <input name="email" type="email" placeholder="Email" required className="w-full border px-3 py-2 rounded" />
          <input name="password" type="password" placeholder="Password" required minLength={6} className="w-full border px-3 py-2 rounded" />
          {error && <p className="text-red-500 text-sm">{error}</p>}
          <button type="submit" disabled={loading} className="w-full bg-blue-600 text-white py-2 rounded hover:bg-blue-700 disabled:opacity-50">
            {loading ? 'Creating…' : 'Create account'}
          </button>
        </form>
        <p className="mt-4 text-sm text-center">
          Already have an account? <Link href="/login" className="text-blue-600 underline">Sign in</Link>
        </p>
      </div>
    </div>
  )
}
```

- [ ] **Step 4: Create login page**

Create `src/app/(auth)/login/page.tsx`:
```typescript
'use client'
import { useState } from 'react'
import { signIn } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'

export default function LoginPage() {
  const router = useRouter()
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')
    setLoading(true)
    const fd = new FormData(e.currentTarget)
    const result = await signIn('credentials', {
      email: fd.get('email'),
      password: fd.get('password'),
      redirect: false,
    })
    setLoading(false)
    if (result?.error) {
      setError('Invalid email or password')
      return
    }
    router.push('/groups')
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <div className="bg-white p-8 rounded-lg shadow w-full max-w-sm">
        <h1 className="text-2xl font-bold mb-6">Sign in</h1>
        <form onSubmit={handleSubmit} className="space-y-4">
          <input name="email" type="email" placeholder="Email" required className="w-full border px-3 py-2 rounded" />
          <input name="password" type="password" placeholder="Password" required className="w-full border px-3 py-2 rounded" />
          {error && <p className="text-red-500 text-sm">{error}</p>}
          <button type="submit" disabled={loading} className="w-full bg-blue-600 text-white py-2 rounded hover:bg-blue-700 disabled:opacity-50">
            {loading ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
        <p className="mt-4 text-sm text-center">
          No account? <Link href="/register" className="text-blue-600 underline">Register</Link>
        </p>
      </div>
    </div>
  )
}
```

- [ ] **Step 5: Verify auth flow in browser**

Navigate to http://localhost:3000/register, create an account, get redirected to /login, sign in, get redirected to /groups (which will 404 for now — that's fine).

- [ ] **Step 6: Commit**

```bash
git add src/app/
git commit -m "feat: add login and register UI with NextAuth session provider"
```

---

## Task 10: Groups API (Level 1 — Part 2)

**Files:**
- Create: `src/app/api/groups/route.ts`
- Create: `src/app/api/groups/[id]/route.ts`
- Create: `src/app/api/groups/[id]/members/route.ts`

- [ ] **Step 1: Create groups list + create route**

Create `src/app/api/groups/route.ts`:
```typescript
import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/db'

export async function GET() {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const groups = await prisma.group.findMany({
    where: {
      members: { some: { userId: session.user.id, leftAt: null } },
    },
    include: {
      members: {
        where: { leftAt: null },
        include: { user: { select: { id: true, name: true, email: true } } },
      },
    },
    orderBy: { createdAt: 'desc' },
  })

  return NextResponse.json(groups)
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { name } = await req.json()
  if (!name?.trim()) return NextResponse.json({ error: 'Name is required' }, { status: 400 })

  const group = await prisma.group.create({
    data: {
      name: name.trim(),
      members: { create: { userId: session.user.id } },
    },
    include: {
      members: {
        include: { user: { select: { id: true, name: true, email: true } } },
      },
    },
  })

  return NextResponse.json(group, { status: 201 })
}
```

- [ ] **Step 2: Create group detail route**

Create `src/app/api/groups/[id]/route.ts`:
```typescript
import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { deriveBalances } from '@/lib/balances'
import { simplifyDebts } from '@/lib/debt-simplification'
import { convert } from '@/lib/currency'
import { generateRecurringExpenses } from '@/lib/recurring'

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const membership = await prisma.groupMember.findFirst({
    where: { groupId: params.id, userId: session.user.id, leftAt: null },
  })
  if (!membership) return NextResponse.json({ error: 'Not a member' }, { status: 403 })

  // Lazy-generate any due recurring expenses (Level 8)
  await generateRecurringExpenses(params.id)

  const group = await prisma.group.findUnique({
    where: { id: params.id },
    include: {
      members: {
        where: { leftAt: null },
        include: { user: { select: { id: true, name: true, email: true } } },
      },
      expenses: {
        include: {
          splits: true,
          paidBy: { select: { id: true, name: true, email: true } },
          createdBy: { select: { id: true, name: true, email: true } },
        },
        orderBy: { date: 'desc' },
      },
      settlements: true,
    },
  })

  if (!group) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const balances = deriveBalances(
    group.expenses,
    group.settlements,
    convert,
    group.currency
  )
  const balancesObj = Object.fromEntries(balances)

  const suggestedTransactions = simplifyDebts(balances)

  return NextResponse.json({ ...group, balances: balancesObj, suggestedTransactions })
}
```

- [ ] **Step 3: Create stub for recurring helper (used in route above)**

Create `src/lib/recurring.ts`:
```typescript
import { prisma } from '@/lib/db'
import { addWeeks, addMonths } from 'date-fns'

export async function generateRecurringExpenses(groupId: string): Promise<void> {
  const now = new Date()
  const due = await prisma.recurringExpense.findMany({
    where: { groupId, paused: false, nextDue: { lte: now } },
  })

  for (const recurring of due) {
    const template = recurring.template as Record<string, unknown>
    await prisma.$transaction(async (tx) => {
      await tx.expense.create({
        data: {
          groupId,
          recurringId: recurring.id,
          title: template.title as string,
          amount: template.amount as number,
          currency: (template.currency as string) ?? 'EUR',
          category: (template.category as string) ?? 'Other',
          date: new Date(),
          paidById: template.paidById as string,
          splitMode: template.splitMode as any,
          createdById: template.createdById as string,
          splits: {
            create: (template.splits as Array<{ userId: string; amount: number }>).map(s => ({
              userId: s.userId,
              amount: s.amount,
            })),
          },
        },
      })
      const nextDue =
        recurring.interval === 'WEEKLY'
          ? addWeeks(recurring.nextDue, 1)
          : addMonths(recurring.nextDue, 1)
      await tx.recurringExpense.update({
        where: { id: recurring.id },
        data: { nextDue },
      })
    })
  }
}
```

Install date-fns:
```bash
npm install date-fns
```

- [ ] **Step 4: Create invite member route**

Create `src/app/api/groups/[id]/members/route.ts`:
```typescript
import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/db'

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  // Verify requester is a member
  const membership = await prisma.groupMember.findFirst({
    where: { groupId: params.id, userId: session.user.id, leftAt: null },
  })
  if (!membership) return NextResponse.json({ error: 'Not a member' }, { status: 403 })

  const { email } = await req.json()
  if (!email) return NextResponse.json({ error: 'email is required' }, { status: 400 })

  const user = await prisma.user.findUnique({ where: { email } })
  if (!user) return NextResponse.json({ error: 'User not found' }, { status: 404 })

  // Check if already a member (including left members — restore them)
  const existing = await prisma.groupMember.findUnique({
    where: { userId_groupId: { userId: user.id, groupId: params.id } },
  })

  if (existing && existing.leftAt === null) {
    return NextResponse.json({ error: 'Already a member' }, { status: 409 })
  }

  const member = existing
    ? await prisma.groupMember.update({
        where: { id: existing.id },
        data: { leftAt: null },
        include: { user: { select: { id: true, name: true, email: true } } },
      })
    : await prisma.groupMember.create({
        data: { groupId: params.id, userId: user.id },
        include: { user: { select: { id: true, name: true, email: true } } },
      })

  return NextResponse.json(member, { status: 201 })
}
```

- [ ] **Step 5: Commit**

```bash
git add src/app/api/groups/ src/lib/recurring.ts
git commit -m "feat: add groups API (list, create, detail with balances, invite member)"
```

---

## Task 11: Groups UI (Level 1 — Part 3)

**Files:**
- Create: `src/app/groups/page.tsx`
- Modify: `src/app/page.tsx` (redirect to /groups)

- [ ] **Step 1: Update root page to redirect to groups**

Replace `src/app/page.tsx`:
```typescript
import { redirect } from 'next/navigation'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'

export default async function Home() {
  const session = await getServerSession(authOptions)
  if (!session) redirect('/login')
  redirect('/groups')
}
```

- [ ] **Step 2: Create groups list page**

Create `src/app/groups/page.tsx`:
```typescript
'use client'
import { useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'

type Group = {
  id: string
  name: string
  currency: string
  members: { user: { id: string; name: string; email: string } }[]
}

export default function GroupsPage() {
  const { data: session, status } = useSession()
  const router = useRouter()
  const [groups, setGroups] = useState<Group[]>([])
  const [newGroupName, setNewGroupName] = useState('')
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    if (status === 'unauthenticated') router.push('/login')
  }, [status, router])

  useEffect(() => {
    if (status === 'authenticated') {
      fetch('/api/groups').then(r => r.json()).then(setGroups)
    }
  }, [status])

  async function createGroup(e: React.FormEvent) {
    e.preventDefault()
    if (!newGroupName.trim()) return
    setCreating(true)
    const res = await fetch('/api/groups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: newGroupName.trim() }),
    })
    const group = await res.json()
    setGroups(prev => [group, ...prev])
    setNewGroupName('')
    setCreating(false)
  }

  if (status === 'loading') return <div className="p-8">Loading…</div>

  return (
    <div className="max-w-2xl mx-auto p-6">
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-bold">Your Groups</h1>
        <button
          onClick={() => { fetch('/api/auth/signout', { method: 'POST' }).then(() => router.push('/login')) }}
          className="text-sm text-gray-500 underline"
        >
          Sign out
        </button>
      </div>

      <form onSubmit={createGroup} className="flex gap-2 mb-6">
        <input
          value={newGroupName}
          onChange={e => setNewGroupName(e.target.value)}
          placeholder="New group name"
          className="flex-1 border px-3 py-2 rounded"
        />
        <button type="submit" disabled={creating} className="bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700 disabled:opacity-50">
          {creating ? '…' : 'Create'}
        </button>
      </form>

      {groups.length === 0 ? (
        <p className="text-gray-500">No groups yet. Create one above.</p>
      ) : (
        <ul className="space-y-2">
          {groups.map(g => (
            <li key={g.id}>
              <Link href={`/groups/${g.id}`} className="block border rounded p-4 hover:bg-gray-50">
                <div className="font-medium">{g.name}</div>
                <div className="text-sm text-gray-500">
                  {g.members.length} member{g.members.length !== 1 ? 's' : ''} · {g.currency}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
```

- [ ] **Step 3: Verify groups page works**

Open http://localhost:3000, sign in as alice@test.com, verify redirect to /groups, create a group, see it in the list, click through.

- [ ] **Step 4: Commit**

```bash
git add src/app/groups/ src/app/page.tsx
git commit -m "feat: add groups list page with create group form (Level 1 complete)"
```

---

## Task 12: Expenses API (Levels 2, 3, 4, 5)

**Files:**
- Create: `src/app/api/groups/[id]/expenses/route.ts`
- Create: `src/app/api/groups/[id]/expenses/[expenseId]/route.ts`

> **Note on Level 5:** Because balances are derived from expenses at read time, editing or deleting an expense automatically produces correct balances. Level 5 (Edit/Delete Cascade) is free — no extra logic needed beyond a correct PATCH/DELETE implementation.

- [ ] **Step 1: Create expenses list + create route**

Create `src/app/api/groups/[id]/expenses/route.ts`:
```typescript
import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { computeSplits } from '@/lib/splits'

async function assertMember(groupId: string, userId: string) {
  const m = await prisma.groupMember.findFirst({
    where: { groupId, userId, leftAt: null },
  })
  return !!m
}

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!await assertMember(params.id, session.user.id)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const expenses = await prisma.expense.findMany({
    where: { groupId: params.id },
    include: {
      splits: true,
      paidBy: { select: { id: true, name: true, email: true } },
      createdBy: { select: { id: true, name: true, email: true } },
    },
    orderBy: { date: 'desc' },
  })

  return NextResponse.json(expenses)
}

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!await assertMember(params.id, session.user.id)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const body = await req.json()
  const { title, amount, currency, category, date, paidById, splitMode, splitInputs } = body

  if (!title || !amount || !paidById || !date) {
    return NextResponse.json({ error: 'title, amount, paidById, and date are required' }, { status: 400 })
  }

  let splits: { userId: string; amount: number }[]
  try {
    splits = computeSplits(amount, paidById, splitMode ?? 'EQUAL', splitInputs)
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 400 })
  }

  const expense = await prisma.$transaction(async (tx) => {
    return tx.expense.create({
      data: {
        groupId: params.id,
        title,
        amount,
        currency: currency ?? 'EUR',
        category: category ?? 'Other',
        date: new Date(date),
        paidById,
        splitMode: splitMode ?? 'EQUAL',
        createdById: session.user.id,
        splits: { create: splits },
      },
      include: {
        splits: true,
        paidBy: { select: { id: true, name: true, email: true } },
        createdBy: { select: { id: true, name: true, email: true } },
      },
    })
  })

  return NextResponse.json(expense, { status: 201 })
}
```

- [ ] **Step 2: Create expense edit + delete route**

Create `src/app/api/groups/[id]/expenses/[expenseId]/route.ts`:
```typescript
import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { computeSplits } from '@/lib/splits'

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string; expenseId: string } }
) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const expense = await prisma.expense.findUnique({ where: { id: params.expenseId } })
  if (!expense || expense.groupId !== params.id) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }
  if (expense.createdById !== session.user.id) {
    return NextResponse.json({ error: 'Only the creator can edit this expense' }, { status: 403 })
  }

  const body = await req.json()
  const { title, amount, currency, category, date, paidById, splitMode, splitInputs } = body

  const finalAmount = amount ?? expense.amount
  const finalPaidById = paidById ?? expense.paidById
  const finalSplitMode = splitMode ?? expense.splitMode

  let splits: { userId: string; amount: number }[]
  try {
    splits = computeSplits(finalAmount, finalPaidById, finalSplitMode, splitInputs)
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 400 })
  }

  // Replace splits atomically — derived balances then auto-correct
  const updated = await prisma.$transaction(async (tx) => {
    await tx.expenseSplit.deleteMany({ where: { expenseId: params.expenseId } })
    return tx.expense.update({
      where: { id: params.expenseId },
      data: {
        title: title ?? expense.title,
        amount: finalAmount,
        currency: currency ?? expense.currency,
        category: category ?? expense.category,
        date: date ? new Date(date) : expense.date,
        paidById: finalPaidById,
        splitMode: finalSplitMode,
        splits: { create: splits },
      },
      include: {
        splits: true,
        paidBy: { select: { id: true, name: true, email: true } },
        createdBy: { select: { id: true, name: true, email: true } },
      },
    })
  })

  return NextResponse.json(updated)
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: { id: string; expenseId: string } }
) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const expense = await prisma.expense.findUnique({ where: { id: params.expenseId } })
  if (!expense || expense.groupId !== params.id) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }
  if (expense.createdById !== session.user.id) {
    return NextResponse.json({ error: 'Only the creator can delete this expense' }, { status: 403 })
  }

  // ExpenseSplit rows cascade-delete via Prisma schema (onDelete: Cascade)
  await prisma.expense.delete({ where: { id: params.expenseId } })
  return new NextResponse(null, { status: 204 })
}
```

- [ ] **Step 3: Commit**

```bash
git add src/app/api/groups/
git commit -m "feat: add expenses CRUD API with split computation (Levels 2-5)"
```

---

## Task 13: Group Detail UI — Expenses + Balances (Levels 2 + 3)

**Files:**
- Create: `src/app/groups/[id]/page.tsx`
- Create: `src/app/groups/[id]/ExpenseForm.tsx`

- [ ] **Step 1: Create ExpenseForm component**

Create `src/app/groups/[id]/ExpenseForm.tsx`:
```typescript
'use client'
import { useState } from 'react'

type Member = { user: { id: string; name: string } }
type Props = {
  groupId: string
  members: Member[]
  currency: string
  onCreated: (expense: any) => void
}

export default function ExpenseForm({ groupId, members, currency, onCreated }: Props) {
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const [title, setTitle] = useState('')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(new Date().toISOString().split('T')[0])
  const [paidById, setPaidById] = useState(members[0]?.user.id ?? '')
  const [splitMode, setSplitMode] = useState<'EQUAL' | 'PERCENTAGE' | 'EXACT' | 'EXCLUDE'>('EQUAL')
  const [splitInputs, setSplitInputs] = useState<Record<string, { percentage?: string; exactAmount?: string; included?: boolean }>>({})

  function getSplitInputs() {
    return members.map(m => ({
      userId: m.user.id,
      percentage: splitMode === 'PERCENTAGE' ? parseFloat(splitInputs[m.user.id]?.percentage ?? '0') : undefined,
      exactAmount: splitMode === 'EXACT' ? parseFloat(splitInputs[m.user.id]?.exactAmount ?? '0') : undefined,
      included: splitMode === 'EXCLUDE' ? (splitInputs[m.user.id]?.included ?? true) : undefined,
    }))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setLoading(true)
    const res = await fetch(`/api/groups/${groupId}/expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title, amount: parseFloat(amount), currency, date, paidById,
        splitMode, splitInputs: getSplitInputs(),
      }),
    })
    setLoading(false)
    if (!res.ok) {
      const data = await res.json()
      setError(data.error ?? 'Failed to add expense')
      return
    }
    const expense = await res.json()
    onCreated(expense)
    setTitle(''); setAmount(''); setSplitMode('EQUAL'); setSplitInputs({})
    setOpen(false)
  }

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="w-full border-2 border-dashed border-gray-300 rounded p-3 text-gray-500 hover:border-blue-400 hover:text-blue-500">
        + Add expense
      </button>
    )
  }

  return (
    <form onSubmit={handleSubmit} className="border rounded p-4 space-y-3 bg-white">
      <h3 className="font-medium">New Expense</h3>
      <input value={title} onChange={e => setTitle(e.target.value)} placeholder="Title" required className="w-full border px-3 py-2 rounded" />
      <div className="flex gap-2">
        <input value={amount} onChange={e => setAmount(e.target.value)} type="number" step="0.01" min="0.01" placeholder="Amount" required className="flex-1 border px-3 py-2 rounded" />
        <input value={date} onChange={e => setDate(e.target.value)} type="date" required className="border px-3 py-2 rounded" />
      </div>
      <div>
        <label className="text-sm text-gray-600">Paid by</label>
        <select value={paidById} onChange={e => setPaidById(e.target.value)} className="w-full border px-3 py-2 rounded">
          {members.map(m => <option key={m.user.id} value={m.user.id}>{m.user.name}</option>)}
        </select>
      </div>
      <div>
        <label className="text-sm text-gray-600">Split</label>
        <select value={splitMode} onChange={e => setSplitMode(e.target.value as any)} className="w-full border px-3 py-2 rounded">
          <option value="EQUAL">Equal</option>
          <option value="PERCENTAGE">By percentage</option>
          <option value="EXACT">By exact amount</option>
          <option value="EXCLUDE">Exclude members</option>
        </select>
      </div>

      {splitMode === 'PERCENTAGE' && (
        <div className="space-y-1">
          {members.map(m => (
            <div key={m.user.id} className="flex items-center gap-2">
              <span className="flex-1 text-sm">{m.user.name}</span>
              <input
                type="number" min="0" max="100" step="0.01"
                placeholder="0"
                value={splitInputs[m.user.id]?.percentage ?? ''}
                onChange={e => setSplitInputs(prev => ({ ...prev, [m.user.id]: { ...prev[m.user.id], percentage: e.target.value } }))}
                className="w-24 border px-2 py-1 rounded text-sm"
              />
              <span className="text-sm">%</span>
            </div>
          ))}
        </div>
      )}

      {splitMode === 'EXACT' && (
        <div className="space-y-1">
          {members.map(m => (
            <div key={m.user.id} className="flex items-center gap-2">
              <span className="flex-1 text-sm">{m.user.name}</span>
              <input
                type="number" min="0" step="0.01"
                placeholder="0.00"
                value={splitInputs[m.user.id]?.exactAmount ?? ''}
                onChange={e => setSplitInputs(prev => ({ ...prev, [m.user.id]: { ...prev[m.user.id], exactAmount: e.target.value } }))}
                className="w-24 border px-2 py-1 rounded text-sm"
              />
            </div>
          ))}
        </div>
      )}

      {splitMode === 'EXCLUDE' && (
        <div className="space-y-1">
          {members.map(m => (
            <div key={m.user.id} className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={splitInputs[m.user.id]?.included ?? true}
                onChange={e => setSplitInputs(prev => ({ ...prev, [m.user.id]: { ...prev[m.user.id], included: e.target.checked } }))}
              />
              <span className="text-sm">{m.user.name}</span>
            </div>
          ))}
        </div>
      )}

      {error && <p className="text-red-500 text-sm">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={loading} className="bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700 disabled:opacity-50">
          {loading ? 'Saving…' : 'Add'}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="px-4 py-2 rounded border hover:bg-gray-50">
          Cancel
        </button>
      </div>
    </form>
  )
}
```

- [ ] **Step 2: Create group detail page**

Create `src/app/groups/[id]/page.tsx`:
```typescript
'use client'
import { useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import ExpenseForm from './ExpenseForm'

type Member = { id: string; user: { id: string; name: string; email: string } }
type Split = { userId: string; amount: number }
type Expense = {
  id: string; title: string; amount: number; currency: string; date: string
  paidBy: { id: string; name: string }; splitMode: string; splits: Split[]
  createdById: string
}
type Group = {
  id: string; name: string; currency: string
  members: Member[]
  expenses: Expense[]
  balances: Record<string, number>
  suggestedTransactions: { fromUserId: string; toUserId: string; amount: number }[]
}

export default function GroupPage({ params }: { params: { id: string } }) {
  const { data: session, status } = useSession()
  const router = useRouter()
  const [group, setGroup] = useState<Group | null>(null)
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteError, setInviteError] = useState('')

  useEffect(() => {
    if (status === 'unauthenticated') router.push('/login')
  }, [status, router])

  async function loadGroup() {
    const res = await fetch(`/api/groups/${params.id}`)
    if (res.ok) setGroup(await res.json())
  }

  useEffect(() => {
    if (status === 'authenticated') loadGroup()
  }, [status, params.id])

  async function inviteMember(e: React.FormEvent) {
    e.preventDefault()
    setInviteError('')
    const res = await fetch(`/api/groups/${params.id}/members`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: inviteEmail }),
    })
    if (!res.ok) {
      const data = await res.json()
      setInviteError(data.error)
      return
    }
    setInviteEmail('')
    loadGroup()
  }

  async function deleteExpense(expenseId: string) {
    await fetch(`/api/groups/${params.id}/expenses/${expenseId}`, { method: 'DELETE' })
    loadGroup()
  }

  async function settle(fromUserId: string, toUserId: string, amount: number) {
    await fetch(`/api/groups/${params.id}/settlements`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ payerId: fromUserId, receiverId: toUserId, amount, currency: group!.currency }),
    })
    loadGroup()
  }

  if (status === 'loading' || !group) return <div className="p-8">Loading…</div>

  const memberMap = Object.fromEntries(group.members.map(m => [m.user.id, m.user.name]))

  return (
    <div className="max-w-3xl mx-auto p-6 space-y-6">
      <div className="flex items-center gap-4">
        <Link href="/groups" className="text-blue-600 underline text-sm">← Groups</Link>
        <h1 className="text-2xl font-bold">{group.name}</h1>
        <Link href={`/groups/${params.id}/analytics`} className="ml-auto text-sm text-blue-600 underline">Analytics</Link>
      </div>

      {/* Members */}
      <div>
        <h2 className="font-semibold mb-2">Members</h2>
        <div className="flex flex-wrap gap-2 mb-2">
          {group.members.map(m => (
            <span key={m.id} className="bg-gray-100 px-2 py-1 rounded text-sm">{m.user.name}</span>
          ))}
        </div>
        <form onSubmit={inviteMember} className="flex gap-2">
          <input
            value={inviteEmail} onChange={e => setInviteEmail(e.target.value)}
            type="email" placeholder="Invite by email"
            className="flex-1 border px-3 py-2 rounded text-sm"
          />
          <button type="submit" className="bg-gray-700 text-white px-3 py-2 rounded text-sm hover:bg-gray-800">
            Invite
          </button>
        </form>
        {inviteError && <p className="text-red-500 text-sm mt-1">{inviteError}</p>}
      </div>

      {/* Balances */}
      <div>
        <h2 className="font-semibold mb-2">Balances</h2>
        <div className="space-y-1">
          {group.members.map(m => {
            const bal = group.balances[m.user.id] ?? 0
            return (
              <div key={m.user.id} className="flex justify-between text-sm">
                <span>{m.user.name}</span>
                <span className={bal > 0.01 ? 'text-green-600' : bal < -0.01 ? 'text-red-500' : 'text-gray-400'}>
                  {bal > 0.01 ? '+' : ''}{bal.toFixed(2)} {group.currency}
                </span>
              </div>
            )
          })}
        </div>
      </div>

      {/* Settle Up */}
      {group.suggestedTransactions.length > 0 && (
        <div>
          <h2 className="font-semibold mb-2">Settle Up</h2>
          <div className="space-y-2">
            {group.suggestedTransactions.map((tx, i) => (
              <div key={i} className="flex items-center justify-between text-sm bg-yellow-50 border border-yellow-200 rounded p-2">
                <span>
                  <strong>{memberMap[tx.fromUserId]}</strong> pays{' '}
                  <strong>{memberMap[tx.toUserId]}</strong>{' '}
                  {tx.amount.toFixed(2)} {group.currency}
                </span>
                <button
                  onClick={() => settle(tx.fromUserId, tx.toUserId, tx.amount)}
                  className="bg-green-600 text-white px-2 py-1 rounded text-xs hover:bg-green-700"
                >
                  Mark paid
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Add Expense */}
      <ExpenseForm
        groupId={params.id}
        members={group.members}
        currency={group.currency}
        onCreated={loadGroup}
      />

      {/* Expense List */}
      <div>
        <h2 className="font-semibold mb-2">Expenses</h2>
        {group.expenses.length === 0 ? (
          <p className="text-gray-500 text-sm">No expenses yet.</p>
        ) : (
          <ul className="space-y-2">
            {group.expenses.map(exp => (
              <li key={exp.id} className="border rounded p-3 text-sm">
                <div className="flex justify-between">
                  <span className="font-medium">{exp.title}</span>
                  <span>{exp.amount.toFixed(2)} {exp.currency}</span>
                </div>
                <div className="text-gray-500 text-xs">
                  {new Date(exp.date).toLocaleDateString()} · paid by {exp.paidBy.name} · {exp.splitMode.toLowerCase()}
                </div>
                {exp.createdById === session?.user.id && (
                  <button
                    onClick={() => deleteExpense(exp.id)}
                    className="text-red-500 text-xs mt-1 hover:underline"
                  >
                    Delete
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
```

- [ ] **Step 3: Add settlements API**

Create `src/app/api/groups/[id]/settlements/route.ts`:
```typescript
import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/db'

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { payerId, receiverId, amount, currency } = await req.json()
  if (!payerId || !receiverId || !amount) {
    return NextResponse.json({ error: 'payerId, receiverId, and amount are required' }, { status: 400 })
  }

  const settlement = await prisma.settlement.create({
    data: { groupId: params.id, payerId, receiverId, amount, currency: currency ?? 'EUR' },
  })

  return NextResponse.json(settlement, { status: 201 })
}
```

- [ ] **Step 4: Verify full flow**

1. Sign in, go to a group
2. Add an expense (equal split) — verify balances update immediately
3. Add a second expense with a different payer — verify accumulated balances
4. Click "Mark paid" on a suggested transaction — verify balances update
5. Delete an expense — verify balances recalculate correctly (Level 5 verified)

- [ ] **Step 5: Commit**

```bash
git add src/app/groups/ src/app/api/groups/
git commit -m "feat: add group detail UI with expenses, balances, settle-up (Levels 2-6 complete)"
```

---

## Task 14: Analytics — Category Breakdown (Level 7)

**Files:**
- Create: `src/app/api/groups/[id]/analytics/route.ts`
- Create: `src/app/groups/[id]/analytics/page.tsx`

- [ ] **Step 1: Create analytics API**

Create `src/app/api/groups/[id]/analytics/route.ts`:
```typescript
import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { convert } from '@/lib/currency'

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(req.url)
  const from = searchParams.get('from')
  const to = searchParams.get('to')
  const memberId = searchParams.get('memberId')

  const group = await prisma.group.findUnique({ where: { id: params.id } })
  if (!group) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const expenses = await prisma.expense.findMany({
    where: {
      groupId: params.id,
      ...(from || to ? {
        date: {
          ...(from ? { gte: new Date(from) } : {}),
          ...(to ? { lte: new Date(to) } : {}),
        },
      } : {}),
      ...(memberId ? { splits: { some: { userId: memberId } } } : {}),
    },
  })

  // Aggregate by category in base currency
  const totals: Record<string, number> = {}
  for (const exp of expenses) {
    const converted = convert(exp.amount, exp.currency, group.currency)
    totals[exp.category] = (totals[exp.category] ?? 0) + converted
  }

  const breakdown = Object.entries(totals).map(([category, total]) => ({
    category,
    total: Math.round(total * 100) / 100,
  })).sort((a, b) => b.total - a.total)

  return NextResponse.json({ currency: group.currency, breakdown })
}
```

- [ ] **Step 2: Create analytics page**

Create `src/app/groups/[id]/analytics/page.tsx`:
```typescript
'use client'
import { useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import Link from 'next/link'

type Breakdown = { category: string; total: number }
type AnalyticsData = { currency: string; breakdown: Breakdown[] }

export default function AnalyticsPage({ params }: { params: { id: string } }) {
  const { status } = useSession()
  const [data, setData] = useState<AnalyticsData | null>(null)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')

  async function load() {
    const qs = new URLSearchParams()
    if (from) qs.set('from', from)
    if (to) qs.set('to', to)
    const res = await fetch(`/api/groups/${params.id}/analytics?${qs}`)
    if (res.ok) setData(await res.json())
  }

  useEffect(() => { if (status === 'authenticated') load() }, [status])

  const maxTotal = data ? Math.max(...data.breakdown.map(b => b.total), 1) : 1

  return (
    <div className="max-w-2xl mx-auto p-6 space-y-6">
      <div className="flex items-center gap-4">
        <Link href={`/groups/${params.id}`} className="text-blue-600 underline text-sm">← Group</Link>
        <h1 className="text-2xl font-bold">Analytics</h1>
      </div>

      <div className="flex gap-2 items-end">
        <div>
          <label className="text-xs text-gray-500 block">From</label>
          <input type="date" value={from} onChange={e => setFrom(e.target.value)} className="border px-2 py-1 rounded text-sm" />
        </div>
        <div>
          <label className="text-xs text-gray-500 block">To</label>
          <input type="date" value={to} onChange={e => setTo(e.target.value)} className="border px-2 py-1 rounded text-sm" />
        </div>
        <button onClick={load} className="bg-blue-600 text-white px-3 py-1 rounded text-sm hover:bg-blue-700">Apply</button>
      </div>

      {data && (
        <div className="space-y-2">
          {data.breakdown.length === 0 ? (
            <p className="text-gray-500">No expenses in this period.</p>
          ) : (
            data.breakdown.map(b => (
              <div key={b.category}>
                <div className="flex justify-between text-sm mb-1">
                  <span>{b.category}</span>
                  <span>{b.total.toFixed(2)} {data.currency}</span>
                </div>
                <div className="h-2 bg-gray-100 rounded overflow-hidden">
                  <div
                    className="h-full bg-blue-500 rounded"
                    style={{ width: `${(b.total / maxTotal) * 100}%` }}
                  />
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  )
}
```

- [ ] **Step 3: Verify analytics**

Add a few expenses with different categories (select on the form defaults to "Other" — update `ExpenseForm.tsx` to include a category dropdown):

In `src/app/groups/[id]/ExpenseForm.tsx`, add after the split mode select:
```typescript
// Add this state at top of component:
const [category, setCategory] = useState('Other')

// Add this JSX after the split mode section:
<div>
  <label className="text-sm text-gray-600">Category</label>
  <select value={category} onChange={e => setCategory(e.target.value)} className="w-full border px-3 py-2 rounded">
    {['Food', 'Transport', 'Housing', 'Entertainment', 'Other'].map(c => (
      <option key={c} value={c}>{c}</option>
    ))}
  </select>
</div>

// Add category to the fetch body:
body: JSON.stringify({ title, amount: parseFloat(amount), currency, category, date, paidById, splitMode, splitInputs: getSplitInputs() }),
```

Navigate to /groups/[id]/analytics, verify totals by category appear, verify date range filter works.

- [ ] **Step 3b: Add member filter to analytics page**

In `src/app/groups/[id]/analytics/page.tsx`, add member filter state and UI. First, fetch the group members:

```typescript
// Add state and fetch at top of component:
const [members, setMembers] = useState<{ user: { id: string; name: string } }[]>([])
const [memberId, setMemberId] = useState('')

useEffect(() => {
  if (status === 'authenticated') {
    fetch(`/api/groups/${params.id}`)
      .then(r => r.json())
      .then(g => setMembers(g.members ?? []))
    load()
  }
}, [status])

// Update load() to pass memberId:
async function load() {
  const qs = new URLSearchParams()
  if (from) qs.set('from', from)
  if (to) qs.set('to', to)
  if (memberId) qs.set('memberId', memberId)
  const res = await fetch(`/api/groups/${params.id}/analytics?${qs}`)
  if (res.ok) setData(await res.json())
}

// Add member select in the filter bar (after the "To" date input):
<div>
  <label className="text-xs text-gray-500 block">Member</label>
  <select value={memberId} onChange={e => setMemberId(e.target.value)} className="border px-2 py-1 rounded text-sm">
    <option value="">All members</option>
    {members.map(m => (
      <option key={m.user.id} value={m.user.id}>{m.user.name}</option>
    ))}
  </select>
</div>
```

- [ ] **Step 4: Commit**

```bash
git add src/app/api/groups/ src/app/groups/
git commit -m "feat: add analytics view with category breakdown and date range filter (Level 7)"
```

---

## Task 15: Recurring Expenses UI (Level 8)

**Files:**
- Modify: `src/app/groups/[id]/ExpenseForm.tsx`
- Create: `src/app/api/groups/[id]/recurring/route.ts`
- Create: `src/app/api/groups/[id]/recurring/[recurringId]/route.ts`

- [ ] **Step 1: Create recurring expense API**

Create `src/app/api/groups/[id]/recurring/route.ts`:
```typescript
import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { computeSplits } from '@/lib/splits'
import { addWeeks, addMonths } from 'date-fns'

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json()
  const { title, amount, currency, category, paidById, splitMode, splitInputs, interval } = body

  let splits: { userId: string; amount: number }[]
  try {
    splits = computeSplits(amount, paidById, splitMode ?? 'EQUAL', splitInputs)
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 400 })
  }

  const now = new Date()
  const nextDue = interval === 'WEEKLY' ? addWeeks(now, 1) : addMonths(now, 1)

  const recurring = await prisma.recurringExpense.create({
    data: {
      groupId: params.id,
      interval,
      nextDue,
      template: { title, amount, currency: currency ?? 'EUR', category: category ?? 'Other', paidById, splitMode: splitMode ?? 'EQUAL', createdById: session.user.id, splits },
    },
  })

  return NextResponse.json(recurring, { status: 201 })
}
```

- [ ] **Step 2: Create recurring manage route (pause/resume/cancel)**

Create `src/app/api/groups/[id]/recurring/[recurringId]/route.ts`:
```typescript
import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/db'

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string; recurringId: string } }
) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { paused } = await req.json()
  const updated = await prisma.recurringExpense.update({
    where: { id: params.recurringId },
    data: { paused },
  })
  return NextResponse.json(updated)
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: { id: string; recurringId: string } }
) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  await prisma.recurringExpense.delete({ where: { id: params.recurringId } })
  return new NextResponse(null, { status: 204 })
}
```

- [ ] **Step 3: Add recurring toggle to ExpenseForm**

In `src/app/groups/[id]/ExpenseForm.tsx`, add:

```typescript
// Add state:
const [isRecurring, setIsRecurring] = useState(false)
const [interval, setInterval] = useState<'WEEKLY' | 'MONTHLY'>('MONTHLY')

// Add JSX before submit button:
<div className="flex items-center gap-2">
  <input type="checkbox" id="recurring" checked={isRecurring} onChange={e => setIsRecurring(e.target.checked)} />
  <label htmlFor="recurring" className="text-sm">Recurring</label>
  {isRecurring && (
    <select value={interval} onChange={e => setInterval(e.target.value as any)} className="border px-2 py-1 rounded text-sm">
      <option value="WEEKLY">Weekly</option>
      <option value="MONTHLY">Monthly</option>
    </select>
  )}
</div>

// Update handleSubmit to use the correct endpoint:
const endpoint = isRecurring
  ? `/api/groups/${groupId}/recurring`
  : `/api/groups/${groupId}/expenses`

const res = await fetch(endpoint, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    title, amount: parseFloat(amount), currency, category, date,
    paidById, splitMode, splitInputs: getSplitInputs(),
    ...(isRecurring ? { interval } : {}),
  }),
})
```

- [ ] **Step 4: Add "edit all future" PATCH endpoint**

In `src/app/api/groups/[id]/recurring/[recurringId]/route.ts`, extend the existing PATCH handler to also support updating the template:

```typescript
export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string; recurringId: string } }
) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json()
  const { paused, updateTemplate, title, amount, currency, category, paidById, splitMode, splitInputs } = body

  const data: any = {}
  if (typeof paused === 'boolean') data.paused = paused

  if (updateTemplate) {
    const { computeSplits } = await import('@/lib/splits')
    let splits: { userId: string; amount: number }[]
    try {
      splits = computeSplits(amount, paidById, splitMode ?? 'EQUAL', splitInputs)
    } catch (err: any) {
      return NextResponse.json({ error: err.message }, { status: 400 })
    }
    data.template = { title, amount, currency: currency ?? 'EUR', category: category ?? 'Other', paidById, splitMode: splitMode ?? 'EQUAL', createdById: session.user.id, splits }
  }

  const updated = await prisma.recurringExpense.update({
    where: { id: params.recurringId },
    data,
  })
  return NextResponse.json(updated)
}
```

- [ ] **Step 5: Add recurring expense list with management controls to group page**

In `src/app/groups/[id]/page.tsx`, fetch recurring expenses and display them:

```typescript
// Add to the Group type:
type RecurringExpense = { id: string; interval: string; paused: boolean; template: Record<string, any> }

// Extend Group type:
recurringExpenses?: RecurringExpense[]

// Note: The group detail API doesn't return recurringExpenses currently.
// Add to the Prisma include in src/app/api/groups/[id]/route.ts:
recurringExpenses: { where: { NOT: { instances: undefined } } },
// Replace with:
recurringExpenses: true,

// Add JSX section before the expense list in the group page:
{group.recurringExpenses && group.recurringExpenses.length > 0 && (
  <div>
    <h2 className="font-semibold mb-2">Recurring Expenses</h2>
    <ul className="space-y-2">
      {group.recurringExpenses.map(r => (
        <li key={r.id} className="border rounded p-3 text-sm flex justify-between items-center">
          <div>
            <span className="font-medium">{(r.template as any).title}</span>
            <span className="text-gray-500 ml-2">{r.interval.toLowerCase()}</span>
            {r.paused && <span className="ml-2 text-yellow-600 text-xs">(paused)</span>}
          </div>
          <div className="flex gap-2">
            <button
              onClick={async () => {
                await fetch(`/api/groups/${params.id}/recurring/${r.id}`, {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ paused: !r.paused }),
                })
                loadGroup()
              }}
              className="text-xs border px-2 py-1 rounded hover:bg-gray-50"
            >
              {r.paused ? 'Resume' : 'Pause'}
            </button>
            <button
              onClick={async () => {
                await fetch(`/api/groups/${params.id}/recurring/${r.id}`, { method: 'DELETE' })
                loadGroup()
              }}
              className="text-xs text-red-500 border border-red-200 px-2 py-1 rounded hover:bg-red-50"
            >
              Cancel
            </button>
          </div>
        </li>
      ))}
    </ul>
  </div>
)}
```

Also update `src/app/api/groups/[id]/route.ts` Prisma include to add `recurringExpenses: true` to the group query.

- [ ] **Step 6: Verify recurring behaviour**

Create a recurring expense. Check the `RecurringExpense` table in Prisma Studio (`npx prisma studio`) to verify `nextDue` is set. Manually set `nextDue` to a past date, reload the group page, and verify a new `Expense` row is auto-generated. Verify pause/resume/cancel controls work.

- [ ] **Step 7: Commit**

```bash
git add src/app/api/groups/ src/app/groups/ src/lib/recurring.ts
git commit -m "feat: add recurring expenses with lazy evaluation, pause/resume/cancel UI (Level 8)"
```

---

## Task 16: Multi-Currency (Level 9)

**Files:**
- Modify: `src/app/groups/[id]/ExpenseForm.tsx`
- Modify: `src/app/api/groups/[id]/route.ts` (already wires convert())
- Create: `src/app/api/groups/[id]/currency/route.ts`

> **Note:** `deriveBalances` already accepts `convertFn` and `baseCurrency`, and the group detail API already passes `convert`. Multi-currency support is already wired — this task adds the UI to select a currency per expense and per group.

- [ ] **Step 1: Add currency selector to ExpenseForm**

In `src/app/groups/[id]/ExpenseForm.tsx`:

```typescript
// Add import at top:
import { SUPPORTED_CURRENCIES } from '@/lib/currency'  // ['EUR','USD','CHF']

// Add state (initialize to group currency):
const [expCurrency, setExpCurrency] = useState(currency)

// Add JSX next to amount input:
<select value={expCurrency} onChange={e => setExpCurrency(e.target.value)} className="border px-2 py-1 rounded text-sm">
  {['EUR', 'USD', 'CHF'].map(c => <option key={c}>{c}</option>)}
</select>

// Update fetch body currency field:
currency: expCurrency,
```

- [ ] **Step 2: Add group base currency update route**

Create `src/app/api/groups/[id]/currency/route.ts`:
```typescript
import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/db'

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { currency } = await req.json()
  if (!['EUR', 'USD', 'CHF'].includes(currency)) {
    return NextResponse.json({ error: 'Unsupported currency' }, { status: 400 })
  }

  const group = await prisma.group.update({
    where: { id: params.id },
    data: { currency },
  })

  return NextResponse.json(group)
}
```

- [ ] **Step 3: Add base currency selector to group page**

In `src/app/groups/[id]/page.tsx`, add a currency selector in the header area:

```typescript
// Add state:
const [changingCurrency, setChangingCurrency] = useState(false)

// Add JSX next to group name:
<select
  value={group.currency}
  onChange={async e => {
    await fetch(`/api/groups/${params.id}/currency`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currency: e.target.value }),
    })
    loadGroup()
  }}
  className="border px-2 py-1 rounded text-sm"
>
  {['EUR', 'USD', 'CHF'].map(c => <option key={c}>{c}</option>)}
</select>
```

- [ ] **Step 4: Verify multi-currency**

1. Create two expenses in different currencies in the same group
2. Verify balances display in the group's base currency with conversion applied
3. Change the base currency — verify balances recalculate immediately

- [ ] **Step 5: Commit**

```bash
git add src/app/api/groups/ src/app/groups/
git commit -m "feat: add multi-currency support with per-expense currency and group base currency (Level 9)"
```

---

## Task 17: Member Leaves (Level 10)

**Files:**
- Create: `src/app/api/groups/[id]/members/[memberId]/route.ts`
- Modify: `src/app/groups/[id]/page.tsx`

**Business rules (from spec):**
- Member's expenses and splits remain; their balance still counts
- Leaving with non-zero balance (> ±0.01) is blocked
- `GroupMember.leftAt` is set; data never deleted
- Inactive members shown with "(left)" label until fully settled

- [ ] **Step 1: Create member leave route**

Create `src/app/api/groups/[id]/members/[memberId]/route.ts`:
```typescript
import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { deriveBalances } from '@/lib/balances'
import { convert } from '@/lib/currency'

export async function DELETE(
  _req: NextRequest,
  { params }: { params: { id: string; memberId: string } }
) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const member = await prisma.groupMember.findUnique({ where: { id: params.memberId } })
  if (!member || member.groupId !== params.id) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }
  // Only the member themselves can leave
  if (member.userId !== session.user.id) {
    return NextResponse.json({ error: 'You can only remove yourself from a group' }, { status: 403 })
  }

  // Check balance — must be settled before leaving
  const group = await prisma.group.findUnique({
    where: { id: params.id },
    include: {
      expenses: { include: { splits: true } },
      settlements: true,
    },
  })
  if (!group) return NextResponse.json({ error: 'Group not found' }, { status: 404 })

  const balances = deriveBalances(group.expenses, group.settlements, convert, group.currency)
  const memberBalance = balances.get(session.user.id) ?? 0

  if (Math.abs(memberBalance) > 0.01) {
    return NextResponse.json(
      { error: `Cannot leave with outstanding balance of ${memberBalance.toFixed(2)} ${group.currency}. Please settle up first.` },
      { status: 422 }
    )
  }

  await prisma.groupMember.update({
    where: { id: params.memberId },
    data: { leftAt: new Date() },
  })

  return new NextResponse(null, { status: 204 })
}
```

- [ ] **Step 2: Add "Leave Group" button to group page**

In `src/app/groups/[id]/page.tsx`, add a leave button to the members section:

```typescript
// Add function:
async function leaveGroup() {
  const myMembership = group!.members.find(m => m.user.id === session?.user.id)
  if (!myMembership) return
  const res = await fetch(`/api/groups/${params.id}/members/${myMembership.id}`, { method: 'DELETE' })
  if (!res.ok) {
    const data = await res.json()
    alert(data.error)
    return
  }
  router.push('/groups')
}

// Add button in the members section:
<button onClick={leaveGroup} className="text-red-500 text-xs underline">
  Leave group
</button>
```

- [ ] **Step 3: Verify Level 10 behaviour**

1. Create a group with two users
2. Add expenses so user A has a non-zero balance
3. Try to leave as user A — verify blocked with balance error
4. Mark the transaction as paid so balance is 0
5. Try to leave again — verify success, redirect to /groups

- [ ] **Step 4: Run full test suite one final time**

```bash
npx jest
```

Expected: PASS — all tests pass

- [ ] **Step 5: Commit**

```bash
git add src/app/api/groups/ src/app/groups/
git commit -m "feat: add member leaves with balance check (Level 10 complete)"
```

---

## Summary

| Level | Feature | Task(s) | Status |
|---|---|---|---|
| 1 | Auth + Groups + DB | 1, 2, 3, 8, 9, 10, 11 | |
| 2 | Expense CRUD | 12, 13 | |
| 3 | Equal splits + balances | 4, 5, 12, 13 | |
| 4 | Unequal splits | 5, 13 | |
| 5 | Edit/delete cascade | 12 (free — derived balances) | |
| 6 | Debt simplification + settle | 6, 13 | |
| 7 | Categories + analytics | 14 | |
| 8 | Recurring expenses | 15 | |
| 9 | Multi-currency | 7, 16 | |
| 10 | Member leaves | 17 | |
