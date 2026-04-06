'use client'
import { useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import ExpenseForm from './ExpenseForm'

type Member = { id: string; user: { id: string; name: string; email: string } }
type Split = { userId: string; amount: number }
type Expense = {
  id: string; title: string; amount: number; currency: string; date: string
  paidBy: { id: string; name: string }; splitMode: string; splits: Split[]
  createdById: string
}
type RecurringExpense = { id: string; interval: string; paused: boolean; template: Record<string, any> }
type Group = {
  id: string; name: string; currency: string
  members: Member[]
  expenses: Expense[]
  recurringExpenses?: RecurringExpense[]
  balances: Record<string, number>
  suggestedTransactions: { fromUserId: string; toUserId: string; amount: number }[]
}

export default function GroupPage({ params }: { params: { id: string } }) {
  const { data: session, status } = useSession()
  const router = useRouter()
  const [group, setGroup] = useState<Group | null>(null)
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteError, setInviteError] = useState('')

  useEffect(() => {
    if (status === 'unauthenticated') router.push('/login')
  }, [status, router])

  async function loadGroup() {
    const res = await fetch(`/api/groups/${params.id}`)
    if (res.ok) setGroup(await res.json())
  }

  useEffect(() => {
    if (status === 'authenticated') loadGroup()
  }, [status, params.id])

  async function inviteMember(e: React.FormEvent) {
    e.preventDefault()
    setInviteError('')
    const res = await fetch(`/api/groups/${params.id}/members`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: inviteEmail }),
    })
    if (!res.ok) {
      const data = await res.json()
      setInviteError(data.error)
      return
    }
    setInviteEmail('')
    loadGroup()
  }

  async function deleteExpense(expenseId: string) {
    await fetch(`/api/groups/${params.id}/expenses/${expenseId}`, { method: 'DELETE' })
    loadGroup()
  }

  async function settle(fromUserId: string, toUserId: string, amount: number) {
    await fetch(`/api/groups/${params.id}/settlements`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ payerId: fromUserId, receiverId: toUserId, amount, currency: group!.currency }),
    })
    loadGroup()
  }

  async function leaveGroup() {
    const myMembership = group!.members.find(m => m.user.id === session?.user.id)
    if (!myMembership) return
    const res = await fetch(`/api/groups/${params.id}/members/${myMembership.id}`, { method: 'DELETE' })
    if (!res.ok) {
      const data = await res.json()
      alert(data.error)
      return
    }
    router.push('/groups')
  }

  if (status === 'loading' || !group) return <div className="p-8">Loading…</div>

  const memberMap = Object.fromEntries(group.members.map(m => [m.user.id, m.user.name]))

  return (
    <div className="max-w-3xl mx-auto p-6 space-y-6">
      <div className="flex items-center gap-4">
        <Link href="/groups" className="text-blue-600 underline text-sm">← Groups</Link>
        <h1 className="text-2xl font-bold">{group.name}</h1>
        <select
          value={group.currency}
          onChange={async e => {
            await fetch(`/api/groups/${params.id}/currency`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ currency: e.target.value }),
            })
            loadGroup()
          }}
          className="border px-2 py-1 rounded text-sm"
        >
          {['EUR', 'USD', 'CHF'].map(c => <option key={c}>{c}</option>)}
        </select>
        <Link href={`/groups/${params.id}/analytics`} className="ml-auto text-sm text-blue-600 underline">Analytics</Link>
      </div>

      {/* Members */}
      <div>
        <h2 className="font-semibold mb-2">Members</h2>
        <div className="flex flex-wrap gap-2 mb-2">
          {group.members.map(m => (
            <span key={m.id} className="bg-gray-100 px-2 py-1 rounded text-sm">{m.user.name}</span>
          ))}
        </div>
        <form onSubmit={inviteMember} className="flex gap-2">
          <input
            value={inviteEmail} onChange={e => setInviteEmail(e.target.value)}
            type="email" placeholder="Invite by email"
            className="flex-1 border px-3 py-2 rounded text-sm"
          />
          <button type="submit" className="bg-gray-700 text-white px-3 py-2 rounded text-sm hover:bg-gray-800">
            Invite
          </button>
        </form>
        {inviteError && <p className="text-red-500 text-sm mt-1">{inviteError}</p>}
        <button onClick={leaveGroup} className="text-red-500 text-xs underline mt-2">
          Leave group
        </button>
      </div>

      {/* Balances */}
      <div>
        <h2 className="font-semibold mb-2">Balances</h2>
        <div className="space-y-1">
          {group.members.map(m => {
            const bal = group.balances[m.user.id] ?? 0
            return (
              <div key={m.user.id} className="flex justify-between text-sm">
                <span>{m.user.name}</span>
                <span className={bal > 0.01 ? 'text-green-600' : bal < -0.01 ? 'text-red-500' : 'text-gray-400'}>
                  {bal > 0.01 ? '+' : ''}{bal.toFixed(2)} {group.currency}
                </span>
              </div>
            )
          })}
        </div>
      </div>

      {/* Settle Up */}
      {group.suggestedTransactions.length > 0 && (
        <div>
          <h2 className="font-semibold mb-2">Settle Up</h2>
          <div className="space-y-2">
            {group.suggestedTransactions.map((tx, i) => (
              <div key={i} className="flex items-center justify-between text-sm bg-yellow-50 border border-yellow-200 rounded p-2">
                <span>
                  <strong>{memberMap[tx.fromUserId]}</strong> pays{' '}
                  <strong>{memberMap[tx.toUserId]}</strong>{' '}
                  {tx.amount.toFixed(2)} {group.currency}
                </span>
                <button
                  onClick={() => settle(tx.fromUserId, tx.toUserId, tx.amount)}
                  className="bg-green-600 text-white px-2 py-1 rounded text-xs hover:bg-green-700"
                >
                  Mark paid
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Recurring Expenses */}
      {group.recurringExpenses && group.recurringExpenses.length > 0 && (
        <div>
          <h2 className="font-semibold mb-2">Recurring Expenses</h2>
          <ul className="space-y-2">
            {group.recurringExpenses.map(r => (
              <li key={r.id} className="border rounded p-3 text-sm flex justify-between items-center">
                <div>
                  <span className="font-medium">{(r.template as any).title}</span>
                  <span className="text-gray-500 ml-2">{r.interval.toLowerCase()}</span>
                  {r.paused && <span className="ml-2 text-yellow-600 text-xs">(paused)</span>}
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={async () => {
                      await fetch(`/api/groups/${params.id}/recurring/${r.id}`, {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ paused: !r.paused }),
                      })
                      loadGroup()
                    }}
                    className="text-xs border px-2 py-1 rounded hover:bg-gray-50"
                  >
                    {r.paused ? 'Resume' : 'Pause'}
                  </button>
                  <button
                    onClick={async () => {
                      await fetch(`/api/groups/${params.id}/recurring/${r.id}`, { method: 'DELETE' })
                      loadGroup()
                    }}
                    className="text-xs text-red-500 border border-red-200 px-2 py-1 rounded hover:bg-red-50"
                  >
                    Cancel
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Add Expense */}
      <ExpenseForm
        groupId={params.id}
        members={group.members}
        currency={group.currency}
        onCreated={loadGroup}
      />

      {/* Expense List */}
      <div>
        <h2 className="font-semibold mb-2">Expenses</h2>
        {group.expenses.length === 0 ? (
          <p className="text-gray-500 text-sm">No expenses yet.</p>
        ) : (
          <ul className="space-y-2">
            {group.expenses.map(exp => (
              <li key={exp.id} className="border rounded p-3 text-sm">
                <div className="flex justify-between">
                  <span className="font-medium">{exp.title}</span>
                  <span>{exp.amount.toFixed(2)} {exp.currency}</span>
                </div>
                <div className="text-gray-500 text-xs">
                  {new Date(exp.date).toLocaleDateString()} · paid by {exp.paidBy.name} · {exp.splitMode.toLowerCase()}
                </div>
                {exp.createdById === session?.user.id && (
                  <button
                    onClick={() => deleteExpense(exp.id)}
                    className="text-red-500 text-xs mt-1 hover:underline"
                  >
                    Delete
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
