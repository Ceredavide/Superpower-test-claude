import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { computeSplits } from '@/lib/splits'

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
    let splits: { userId: string; amount: number }[]
    try {
      splits = computeSplits(amount, paidById, splitMode ?? 'EQUAL', splitInputs)
    } catch (err: any) {
      return NextResponse.json({ error: err.message }, { status: 400 })
    }
    data.template = {
      title, amount, currency: currency ?? 'EUR',
      category: category ?? 'Other', paidById,
      splitMode: splitMode ?? 'EQUAL',
      createdById: session.user.id, splits,
    }
  }

  const updated = await prisma.recurringExpense.update({
    where: { id: params.recurringId },
    data,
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
