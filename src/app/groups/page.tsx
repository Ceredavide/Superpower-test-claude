'use client'
import { useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'

type Group = {
  id: string
  name: string
  currency: string
  members: { user: { id: string; name: string; email: string } }[]
}

export default function GroupsPage() {
  const { data: session, status } = useSession()
  const router = useRouter()
  const [groups, setGroups] = useState<Group[]>([])
  const [newGroupName, setNewGroupName] = useState('')
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    if (status === 'unauthenticated') router.push('/login')
  }, [status, router])

  useEffect(() => {
    if (status === 'authenticated') {
      fetch('/api/groups').then(r => r.json()).then(setGroups)
    }
  }, [status])

  async function createGroup(e: React.FormEvent) {
    e.preventDefault()
    if (!newGroupName.trim()) return
    setCreating(true)
    const res = await fetch('/api/groups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: newGroupName.trim() }),
    })
    const group = await res.json()
    setGroups(prev => [group, ...prev])
    setNewGroupName('')
    setCreating(false)
  }

  if (status === 'loading') return <div className="p-8">Loading…</div>

  return (
    <div className="max-w-2xl mx-auto p-6">
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-bold">Your Groups</h1>
        <button
          onClick={() => { fetch('/api/auth/signout', { method: 'POST' }).then(() => router.push('/login')) }}
          className="text-sm text-gray-500 underline"
        >
          Sign out
        </button>
      </div>

      <form onSubmit={createGroup} className="flex gap-2 mb-6">
        <input
          value={newGroupName}
          onChange={e => setNewGroupName(e.target.value)}
          placeholder="New group name"
          className="flex-1 border px-3 py-2 rounded"
        />
        <button type="submit" disabled={creating} className="bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700 disabled:opacity-50">
          {creating ? '…' : 'Create'}
        </button>
      </form>

      {groups.length === 0 ? (
        <p className="text-gray-500">No groups yet. Create one above.</p>
      ) : (
        <ul className="space-y-2">
          {groups.map(g => (
            <li key={g.id}>
              <Link href={`/groups/${g.id}`} className="block border rounded p-4 hover:bg-gray-50">
                <div className="font-medium">{g.name}</div>
                <div className="text-sm text-gray-500">
                  {g.members.length} member{g.members.length !== 1 ? 's' : ''} · {g.currency}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
