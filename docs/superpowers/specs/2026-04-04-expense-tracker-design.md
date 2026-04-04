# Expense Tracker — Design Spec

**Date:** 2026-04-04
**Requirements source:** experiment requirements v2.pdf (10-level Splitwise-like app)
**Goal:** Build the full 10-level expense tracker for personal use (quality over speed)

---

## Stack

| Layer | Choice |
|---|---|
| Framework | Next.js 14 (App Router, TypeScript) |
| ORM | Prisma |
| Database | PostgreSQL |
| Auth | NextAuth.js (credentials provider) |

---

## Project Structure

```
src/
  app/
    api/
      auth/[...nextauth]/     # NextAuth handler
      groups/                 # Group CRUD
      expenses/               # Expense CRUD + split logic
      settlements/            # Settle-up / mark-paid
      analytics/              # Category breakdown (Level 7)
    (auth)/                   # Login / register pages
    groups/[id]/              # Group detail page
  lib/
    balances.ts               # PURE: derive balances from expenses + settlements
    splits.ts                 # PURE: compute splits for all 4 modes
    debt-simplification.ts    # PURE: greedy minimum-transaction algorithm
    currency.ts               # PURE: hardcoded exchange rates + convert()
    db.ts                     # Prisma client singleton
  types/                      # Shared TypeScript types
prisma/
  schema.prisma
  migrations/
```

All `lib/` files are pure functions (data in, data out, no DB calls). API routes own all I/O and call into `lib/` for logic. This keeps business logic testable and changes surgical.

---

## Data Model

```prisma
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
}

model Group {
  id          String        @id @default(cuid())
  name        String
  currency    String        @default("EUR")  // base currency for balances
  createdAt   DateTime      @default(now())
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
  leftAt   DateTime?                        // soft-delete for Level 10
  user     User      @relation(fields: [userId], references: [id])
  group    Group     @relation(fields: [groupId], references: [id])
  @@unique([userId, groupId])
}

model Expense {
  id          String    @id @default(cuid())
  groupId     String
  title       String
  amount      Float
  currency    String    @default("EUR")    // transaction currency (Level 9)
  category    String    @default("Other")  // Level 7
  date        DateTime
  paidById    String
  splitMode   SplitMode @default(EQUAL)
  createdById String
  createdAt   DateTime  @default(now())
  recurringId String?                      // Level 8: parent template
  group       Group     @relation(fields: [groupId], references: [id])
  paidBy      User      @relation("PaidBy", fields: [paidById], references: [id])
  createdBy   User      @relation("CreatedBy", fields: [createdById], references: [id])
  splits      ExpenseSplit[]
  recurring   RecurringExpense? @relation(fields: [recurringId], references: [id])
}

model ExpenseSplit {
  id        String  @id @default(cuid())
  expenseId String
  userId    String
  amount    Float   // this member's share in expense currency
  expense   Expense @relation(fields: [expenseId], references: [id], onDelete: Cascade)
}

enum SplitMode { EQUAL PERCENTAGE EXACT EXCLUDE }

model RecurringExpense {  // Level 8
  id        String    @id @default(cuid())
  groupId   String
  interval  Interval
  nextDue   DateTime
  paused    Boolean   @default(false)
  template  Json      // snapshot of expense fields
  instances Expense[]
  group     Group     @relation(fields: [groupId], references: [id])
}

enum Interval { WEEKLY MONTHLY }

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

---

## Core Business Logic

### Balance Derivation (`lib/balances.ts`)

Returns `Map<userId, number>`. Positive = owed money. Negative = owes money.

```
for each expense:
  paidBy.balance += expense.amount          // payer recovers full payment
  for each split:
    split.userId.balance -= split.amount    // each member owes their share

for each settlement:
  payer.balance   += settlement.amount      // payer reduced their debt
  receiver.balance -= settlement.amount
```

Balances are NEVER stored. Always derived fresh. Edits and deletes are automatically correct.

**Numerical example (from spec):**
Alice pays €30 in a group of 3 (Alice, Bob, Carol):
- Each share = €10
- Alice: +30 − 10 = **+€20**
- Bob: 0 − 10 = **−€10**
- Carol: 0 − 10 = **−€10**

### Split Calculation (`lib/splits.ts`)

Returns `ExpenseSplit[]` for a given expense. Four modes:

| Mode | Logic | Validation |
|---|---|---|
| EQUAL | `amount / participantCount`, remainder to payer | — |
| PERCENTAGE | `(pct/100) * amount` per member | percentages must sum to 100 (±0.01) |
| EXACT | amounts assigned directly | must sum to total (±0.01) |
| EXCLUDE | EQUAL over included members only; excluded get 0 | at least 1 member must be included |

**Rounding rule:** for EQUAL and PERCENTAGE, compute all shares, then set payer's share = `total − sum(others)` to absorb floating-point remainder.

**Critical:** the payer's split represents their share as a *debtor*, not zero. The balance formula gives them back the full amount paid, then subtracts their share — same as everyone else.

### Debt Simplification (`lib/debt-simplification.ts`)

Greedy minimum-transaction algorithm:

1. Start from the balance map
2. Find max creditor (most positive) and max debtor (most negative)
3. Transaction amount = `min(|debtor|, creditor)`
4. Debtor pays creditor that amount; update both balances
5. Repeat until all balances are 0 (within ±0.01)

**Example:** Alice −€10, Bob +€10 (owes Carol +€10 transitively) → one transaction: Alice pays Carol €10.

Settlements are stored in the `Settlement` table. The balance derivation includes settlements, so "mark as paid" naturally reduces balances without double-counting.

---

## Level-Specific Details

### Level 7 — Categories & Analytics

`category` field is on the schema from day one (`@default("Other")`). No migration needed when Level 7 is implemented. Analytics query:

```sql
SELECT category, SUM(amount) as total
FROM expenses
WHERE groupId = :id
  AND date BETWEEN :start AND :end
  -- optional: filter by userId via JOIN on expense_splits
GROUP BY category
```

Amounts converted to group base currency before aggregation.

### Level 8 — Recurring Expenses (Lazy Evaluation)

No background scheduler. When the group API is called:
1. Query all `RecurringExpense` where `groupId = :id AND nextDue <= now() AND paused = false`
2. For each: insert a new `Expense` from `template` JSON, advance `nextDue` by interval
3. Continue with normal group data fetch

Edit behaviour:
- "This instance only" → update the `Expense` row; `RecurringExpense.template` unchanged
- "All future instances" → update `RecurringExpense.template`; existing instances untouched

### Level 9 — Multi-Currency

`lib/currency.ts` exposes:
```typescript
const RATES: Record<string, number> = { EUR: 1, USD: 1.08, CHF: 0.95 }
function convert(amount: number, from: string, to: string): number
```

Balance derivation wraps each split amount in `convert(split.amount, expense.currency, group.currency)` before summing. No other calculation path changes.

### Level 10 — Member Leaves

Business rules:
- **Expenses paid by them:** remain in full; their positive balance is preserved
- **Expenses they participated in:** their split remains; balance still counts
- **Leaving with non-zero balance:** blocked by default — must settle first (or explicitly write off)
- **Data:** never deleted; `GroupMember.leftAt` is set (soft delete)
- **Rejoining:** sets `leftAt = null` on the existing `GroupMember` row
- **Balance display:** left members shown as "inactive" but their balances still displayed until fully settled

---

## Error Handling

- Split validation errors (bad percentages, bad exact amounts, all-excluded) are thrown as typed errors from `lib/splits.ts` and caught at the API route, returning HTTP 400 with a message
- Frontend shows inline field errors on the expense form
- All mutations are wrapped in Prisma transactions (`prisma.$transaction`) to ensure split rows and expense rows are always consistent

---

## Testing

Pure functions in `lib/` have unit tests with the numerical examples from the spec:
- `balances.ts`: Alice pays €30 in group of 3 → +€20 / −€10 / −€10
- `splits.ts`: each of the 4 modes with edge cases (rounding, exclusions)
- `debt-simplification.ts`: chain debt example (A owes B, B owes C → A pays C)
- `currency.ts`: round-trip conversion

No DB mocking needed — pure functions only.

---

## Schema Migration Strategy

Every schema change (including retroactive ones like Level 7 category) uses `prisma migrate dev`. Existing rows receive `@default` values automatically. No manual SQL. A working git commit exists before each migration.
