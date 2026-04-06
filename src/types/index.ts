import type { Expense, ExpenseSplit, Settlement, User, GroupMember, Group } from '@/generated/prisma'

export type ExpenseWithSplits = Expense & {
  splits: ExpenseSplit[]
  paidBy: Pick<User, 'id' | 'name' | 'email'>
  createdBy: Pick<User, 'id' | 'name' | 'email'>
}

export type GroupMemberWithUser = GroupMember & {
  user: Pick<User, 'id' | 'name' | 'email'>
}

export type GroupWithMembers = Group & {
  members: GroupMemberWithUser[]
}

export type BalanceMap = Map<string, number>

export type SuggestedTransaction = {
  fromUserId: string
  fromUserName: string
  toUserId: string
  toUserName: string
  amount: number
  currency: string
}
