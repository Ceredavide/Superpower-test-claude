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
