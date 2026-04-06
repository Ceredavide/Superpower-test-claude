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
      recurringExpenses: true,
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
