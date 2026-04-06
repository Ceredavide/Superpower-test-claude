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
