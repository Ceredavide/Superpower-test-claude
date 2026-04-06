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
