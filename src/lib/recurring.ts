import { prisma } from '@/lib/db'
import { addWeeks, addMonths } from 'date-fns'

export async function generateRecurringExpenses(groupId: string): Promise<void> {
  const now = new Date()
  const due = await prisma.recurringExpense.findMany({
    where: { groupId, paused: false, nextDue: { lte: now } },
  })

  for (const recurring of due) {
    const template = recurring.template as Record<string, unknown>
    await prisma.$transaction(async (tx) => {
      await tx.expense.create({
        data: {
          groupId,
          recurringId: recurring.id,
          title: template.title as string,
          amount: template.amount as number,
          currency: (template.currency as string) ?? 'EUR',
          category: (template.category as string) ?? 'Other',
          date: new Date(),
          paidById: template.paidById as string,
          splitMode: template.splitMode as any,
          createdById: template.createdById as string,
          splits: {
            create: (template.splits as Array<{ userId: string; amount: number }>).map(s => ({
              userId: s.userId,
              amount: s.amount,
            })),
          },
        },
      })
      const nextDue =
        recurring.interval === 'WEEKLY'
          ? addWeeks(recurring.nextDue, 1)
          : addMonths(recurring.nextDue, 1)
      await tx.recurringExpense.update({
        where: { id: recurring.id },
        data: { nextDue },
      })
    })
  }
}
