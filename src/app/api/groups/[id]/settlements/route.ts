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
