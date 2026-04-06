'use client'
import { useState } from 'react'

type Member = { user: { id: string; name: string } }
type Props = {
  groupId: string
  members: Member[]
  currency: string
  onCreated: (expense: any) => void
}

export default function ExpenseForm({ groupId, members, currency, onCreated }: Props) {
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const [title, setTitle] = useState('')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(new Date().toISOString().split('T')[0])
  const [paidById, setPaidById] = useState(members[0]?.user.id ?? '')
  const [category, setCategory] = useState('Other')
  const [splitMode, setSplitMode] = useState<'EQUAL' | 'PERCENTAGE' | 'EXACT' | 'EXCLUDE'>('EQUAL')
  const [splitInputs, setSplitInputs] = useState<Record<string, { percentage?: string; exactAmount?: string; included?: boolean }>>({})
  const [expCurrency, setExpCurrency] = useState(currency)
  const [isRecurring, setIsRecurring] = useState(false)
  const [recurringInterval, setRecurringInterval] = useState<'WEEKLY' | 'MONTHLY'>('MONTHLY')

  function getSplitInputs() {
    return members.map(m => ({
      userId: m.user.id,
      percentage: splitMode === 'PERCENTAGE' ? parseFloat(splitInputs[m.user.id]?.percentage ?? '0') : undefined,
      exactAmount: splitMode === 'EXACT' ? parseFloat(splitInputs[m.user.id]?.exactAmount ?? '0') : undefined,
      included: splitMode === 'EXCLUDE' ? (splitInputs[m.user.id]?.included ?? true) : undefined,
    }))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setLoading(true)
    const endpoint = isRecurring
      ? `/api/groups/${groupId}/recurring`
      : `/api/groups/${groupId}/expenses`

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title, amount: parseFloat(amount), currency: expCurrency, category, date,
        paidById, splitMode, splitInputs: getSplitInputs(),
        ...(isRecurring ? { interval: recurringInterval } : {}),
      }),
    })
    setLoading(false)
    if (!res.ok) {
      const data = await res.json()
      setError(data.error ?? 'Failed to add expense')
      return
    }
    const expense = await res.json()
    onCreated(expense)
    setTitle(''); setAmount(''); setSplitMode('EQUAL'); setSplitInputs({}); setIsRecurring(false)
    setOpen(false)
  }

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="w-full border-2 border-dashed border-gray-300 rounded p-3 text-gray-500 hover:border-blue-400 hover:text-blue-500">
        + Add expense
      </button>
    )
  }

  return (
    <form onSubmit={handleSubmit} className="border rounded p-4 space-y-3 bg-white">
      <h3 className="font-medium">New Expense</h3>
      <input value={title} onChange={e => setTitle(e.target.value)} placeholder="Title" required className="w-full border px-3 py-2 rounded" />
      <div className="flex gap-2">
        <input value={amount} onChange={e => setAmount(e.target.value)} type="number" step="0.01" min="0.01" placeholder="Amount" required className="flex-1 border px-3 py-2 rounded" />
        <select value={expCurrency} onChange={e => setExpCurrency(e.target.value)} className="border px-2 py-1 rounded text-sm">
          {['EUR', 'USD', 'CHF'].map(c => <option key={c}>{c}</option>)}
        </select>
        <input value={date} onChange={e => setDate(e.target.value)} type="date" required className="border px-3 py-2 rounded" />
      </div>
      <div>
        <label className="text-sm text-gray-600">Paid by</label>
        <select value={paidById} onChange={e => setPaidById(e.target.value)} className="w-full border px-3 py-2 rounded">
          {members.map(m => <option key={m.user.id} value={m.user.id}>{m.user.name}</option>)}
        </select>
      </div>
      <div>
        <label className="text-sm text-gray-600">Category</label>
        <select value={category} onChange={e => setCategory(e.target.value)} className="w-full border px-3 py-2 rounded">
          {['Food', 'Transport', 'Housing', 'Entertainment', 'Other'].map(c => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      </div>
      <div>
        <label className="text-sm text-gray-600">Split</label>
        <select value={splitMode} onChange={e => setSplitMode(e.target.value as any)} className="w-full border px-3 py-2 rounded">
          <option value="EQUAL">Equal</option>
          <option value="PERCENTAGE">By percentage</option>
          <option value="EXACT">By exact amount</option>
          <option value="EXCLUDE">Exclude members</option>
        </select>
      </div>

      {splitMode === 'PERCENTAGE' && (
        <div className="space-y-1">
          {members.map(m => (
            <div key={m.user.id} className="flex items-center gap-2">
              <span className="flex-1 text-sm">{m.user.name}</span>
              <input
                type="number" min="0" max="100" step="0.01"
                placeholder="0"
                value={splitInputs[m.user.id]?.percentage ?? ''}
                onChange={e => setSplitInputs(prev => ({ ...prev, [m.user.id]: { ...prev[m.user.id], percentage: e.target.value } }))}
                className="w-24 border px-2 py-1 rounded text-sm"
              />
              <span className="text-sm">%</span>
            </div>
          ))}
        </div>
      )}

      {splitMode === 'EXACT' && (
        <div className="space-y-1">
          {members.map(m => (
            <div key={m.user.id} className="flex items-center gap-2">
              <span className="flex-1 text-sm">{m.user.name}</span>
              <input
                type="number" min="0" step="0.01"
                placeholder="0.00"
                value={splitInputs[m.user.id]?.exactAmount ?? ''}
                onChange={e => setSplitInputs(prev => ({ ...prev, [m.user.id]: { ...prev[m.user.id], exactAmount: e.target.value } }))}
                className="w-24 border px-2 py-1 rounded text-sm"
              />
            </div>
          ))}
        </div>
      )}

      {splitMode === 'EXCLUDE' && (
        <div className="space-y-1">
          {members.map(m => (
            <div key={m.user.id} className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={splitInputs[m.user.id]?.included ?? true}
                onChange={e => setSplitInputs(prev => ({ ...prev, [m.user.id]: { ...prev[m.user.id], included: e.target.checked } }))}
              />
              <span className="text-sm">{m.user.name}</span>
            </div>
          ))}
        </div>
      )}

      {error && <p className="text-red-500 text-sm">{error}</p>}
      <div className="flex items-center gap-2">
        <input type="checkbox" id="recurring" checked={isRecurring} onChange={e => setIsRecurring(e.target.checked)} />
        <label htmlFor="recurring" className="text-sm">Recurring</label>
        {isRecurring && (
          <select value={recurringInterval} onChange={e => setRecurringInterval(e.target.value as any)} className="border px-2 py-1 rounded text-sm">
            <option value="WEEKLY">Weekly</option>
            <option value="MONTHLY">Monthly</option>
          </select>
        )}
      </div>
      <div className="flex gap-2">
        <button type="submit" disabled={loading} className="bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700 disabled:opacity-50">
          {loading ? 'Saving…' : 'Add'}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="px-4 py-2 rounded border hover:bg-gray-50">
          Cancel
        </button>
      </div>
    </form>
  )
}
