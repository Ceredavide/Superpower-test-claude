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
