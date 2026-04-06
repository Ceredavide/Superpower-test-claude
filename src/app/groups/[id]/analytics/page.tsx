'use client'
import { useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import Link from 'next/link'

type Breakdown = { category: string; total: number }
type AnalyticsData = { currency: string; breakdown: Breakdown[] }

export default function AnalyticsPage({ params }: { params: { id: string } }) {
  const { status } = useSession()
  const [data, setData] = useState<AnalyticsData | null>(null)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [members, setMembers] = useState<{ user: { id: string; name: string } }[]>([])
  const [memberId, setMemberId] = useState('')

  async function load() {
    const qs = new URLSearchParams()
    if (from) qs.set('from', from)
    if (to) qs.set('to', to)
    if (memberId) qs.set('memberId', memberId)
    const res = await fetch(`/api/groups/${params.id}/analytics?${qs}`)
    if (res.ok) setData(await res.json())
  }

  useEffect(() => {
    if (status === 'authenticated') {
      fetch(`/api/groups/${params.id}`)
        .then(r => r.json())
        .then(g => setMembers(g.members ?? []))
      load()
    }
  }, [status])

  const maxTotal = data ? Math.max(...data.breakdown.map(b => b.total), 1) : 1

  return (
    <div className="max-w-2xl mx-auto p-6 space-y-6">
      <div className="flex items-center gap-4">
        <Link href={`/groups/${params.id}`} className="text-blue-600 underline text-sm">← Group</Link>
        <h1 className="text-2xl font-bold">Analytics</h1>
      </div>

      <div className="flex gap-2 items-end flex-wrap">
        <div>
          <label className="text-xs text-gray-500 block">From</label>
          <input type="date" value={from} onChange={e => setFrom(e.target.value)} className="border px-2 py-1 rounded text-sm" />
        </div>
        <div>
          <label className="text-xs text-gray-500 block">To</label>
          <input type="date" value={to} onChange={e => setTo(e.target.value)} className="border px-2 py-1 rounded text-sm" />
        </div>
        <div>
          <label className="text-xs text-gray-500 block">Member</label>
          <select value={memberId} onChange={e => setMemberId(e.target.value)} className="border px-2 py-1 rounded text-sm">
            <option value="">All members</option>
            {members.map(m => (
              <option key={m.user.id} value={m.user.id}>{m.user.name}</option>
            ))}
          </select>
        </div>
        <button onClick={load} className="bg-blue-600 text-white px-3 py-1 rounded text-sm hover:bg-blue-700">Apply</button>
      </div>

      {data && (
        <div className="space-y-2">
          {data.breakdown.length === 0 ? (
            <p className="text-gray-500">No expenses in this period.</p>
          ) : (
            data.breakdown.map(b => (
              <div key={b.category}>
                <div className="flex justify-between text-sm mb-1">
                  <span>{b.category}</span>
                  <span>{b.total.toFixed(2)} {data.currency}</span>
                </div>
                <div className="h-2 bg-gray-100 rounded overflow-hidden">
                  <div
                    className="h-full bg-blue-500 rounded"
                    style={{ width: `${(b.total / maxTotal) * 100}%` }}
                  />
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  )
}
