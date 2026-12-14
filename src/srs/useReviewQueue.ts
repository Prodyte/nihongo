import { useEffect, useState } from 'react'
import { reviewQueue, type Db } from '../db/db'

type Queue = Awaited<ReturnType<typeof reviewQueue>>
type Snapshot = { db: Db; deck: string; mode: string; counts: Queue | null; now: Date; checked: Date }

/** Reread at the next deadline, at midnight (new-card allowance), and on returning to the app.
 * Between deadlines, the clock can update the greeting and countdown without touching IndexedDB. */
export function useReviewQueue(db: Db, deck: string, mode: string) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  useEffect(() => {
    let generation = 0
    let timer: ReturnType<typeof setTimeout>
    const load = async () => {
      clearTimeout(timer)
      const request = ++generation
      const checked = new Date()
      const counts = await reviewQueue(db, deck, mode, checked).catch(() => null)
      if (request !== generation) return
      const midnight = new Date(checked).setHours(24, 0, 0, 0)
      const refreshAt = Math.min(midnight, counts?.next?.getTime() ?? Infinity)
      const tick = () => {
        const now = new Date()
        if (now.getTime() >= refreshAt) { void load(); return }
        setSnapshot({ db, deck, mode, counts, checked, now })
        const nextMinute = 60_000 - now.getTime() % 60_000
        timer = setTimeout(tick, Math.min(refreshAt - now.getTime(), nextMinute))
      }
      tick()
    }
    const visibility = () => {
      if (document.visibilityState === 'visible') void load()
      else { generation++; clearTimeout(timer) }
    }
    void load()
    document.addEventListener('visibilitychange', visibility)
    return () => { generation++; clearTimeout(timer); document.removeEventListener('visibilitychange', visibility) }
  }, [db, deck, mode])
  return snapshot?.db === db && snapshot.deck === deck && snapshot.mode === mode ? snapshot : null
}
