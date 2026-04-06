import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { computeSplits } from '@/lib/splits'
import { addWeeks, addMonths } from 'date-fns'

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const membership = await prisma.groupMember.findFirst({
    where: { groupId: params.id, userId: session.user.id, leftAt: null },
  })
  if (!membership) return NextResponse.json({ error: 'Not a member' }, { status: 403 })

  const body = await req.json()
  const { title, amount, currency, category, paidById, splitMode, splitInputs, interval } = body

  if (!['WEEKLY', 'MONTHLY'].includes(interval)) {
    return NextResponse.json({ error: 'interval must be WEEKLY or MONTHLY' }, { status: 400 })
  }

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
      template: {
        title, amount, currency: currency ?? 'EUR',
        category: category ?? 'Other', paidById,
        splitMode: splitMode ?? 'EQUAL',
        createdById: session.user.id, splits,
      },
    },
  })

  return NextResponse.json(recurring, { status: 201 })
}
