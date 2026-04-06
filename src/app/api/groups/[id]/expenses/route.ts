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
