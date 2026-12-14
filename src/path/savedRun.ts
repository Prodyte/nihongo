import { currentLesson } from './progress'
import { ITEMS, LESSONS, lessonById } from './course'
import type { Exercise, RunState } from './lesson'

// A lesson under way is kept on this device, so leaving it loses nothing (a stray tap on ✕, the back gesture, the phone
// closing the app in the background): opening the lesson again carries on from the same exercise. One lesson, for a day.
const SAVED = 'nihongo.lesson'
const SAVED_V = 1 // bump when the shape of Exercise or RunState changes: an older saved run is then dropped, not shown
const known = (e: Exercise) => (e.type === 'match' ? e.pairs.every((p) => ITEMS.has(p.id)) : e.type === 'explain' || ITEMS.has(e.item.id))
export function savedRun(id?: string): { id: string; run: RunState; step: number } | null {
  try {
    const s = JSON.parse(localStorage.getItem(SAVED) ?? 'null')
    const ok = s?.v === SAVED_V && (id === undefined || s.id === id) && lessonById(s.id)
      && Number.isInteger(s.step) && s.step > 0 && Date.now() - s.at < 86400000
      && Array.isArray(s.run?.queue) && s.run.queue.length > 0 && s.run.queue.every(known)
    return ok ? { id: s.id, run: s.run, step: s.step } : null
  } catch {
    return null // blocked storage, or something else's data under the key
  }
}
export function keepRun(id: string, run: RunState | null, step: number) {
  try {
    if (run?.queue.length) localStorage.setItem(SAVED, JSON.stringify({ v: SAVED_V, id, at: Date.now(), run, step }))
    else localStorage.removeItem(SAVED)
  } catch { /* the lesson just won't be resumable */ }
}

/** All entry points offer the same unfinished exercise, even for a lesson picked out of order. */
export function lessonToContinue(done: ReadonlySet<string>) {
  const saved = savedRun()
  const lesson = (saved && lessonById(saved.id)) || currentLesson(LESSONS, done)
  return { lesson, remaining: saved?.run.queue.length ?? 0 }
}
