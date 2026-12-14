// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { State } from 'ts-fsrs'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { openDb, seedKana } from '../db/db'
import { ITEMS, LESSONS } from '../path/course'
import { completeLesson } from '../path/progress'
import { GREETING, Today } from './Today'

let n = 0
const freshDb = async () => { const db = await openDb(`today-${n++}`); await seedKana(db); return db }
beforeEach(() => localStorage.clear())
afterEach(cleanup)
const buttons = () => screen.getAllByRole('button').map((b) => [b.textContent, b.classList.contains('primary')])

it('a new learner: no streak, just the first lesson (kana come from the path, not as new review cards)', async () => {
  const onLesson = vi.fn()
  const user = userEvent.setup()
  render(<Today db={await freshDb()} onReview={() => {}} onLesson={onLesson} />)
  await screen.findByText('No streak yet')
  expect(screen.getByText('Do a lesson or a review to start one.')).toBeTruthy()
  expect(screen.queryByText(/XP/)).toBeNull()
  expect(buttons()).toEqual([['Start lesson', true]])
  await user.click(screen.getByRole('button', { name: /^Start lesson/ }))
  expect(onLesson).toHaveBeenCalledWith(LESSONS[0].id)
  expect(screen.getByRole('heading', { name: 'Kana foundations' })).toBeTruthy() // progress on the level being learned
  expect(screen.getByRole('progressbar', { name: 'Kana lessons completed' })).toBeTruthy()
})

it('with cards due, reviewing leads; the streak shows as kept, and says reviews are still due', async () => {
  const db = await freshDb()
  await completeLesson(db, LESSONS[0], ITEMS, {}, 1) // 15 XP today
  await completeLesson(db, LESSONS[1], ITEMS, {}, 1) // 30 XP: goal met
  const c = (await db.get('cards', 'kana:あ'))!
  await db.put('cards', { ...c, fsrs: { ...c.fsrs, state: State.Review, due: new Date(0) } })
  const onReview = vi.fn()
  const user = userEvent.setup()
  render(<Today db={db} onReview={onReview} onLesson={() => {}} />)
  await screen.findByText('1-day streak')
  expect(screen.getByText('Kept for today. Reviews are still due.')).toBeTruthy() // never "done" with reviews waiting
  expect(screen.queryByText(/XP/)).toBeNull()
  const [first, second] = buttons()
  expect(first).toEqual(['Review', true]) // reviews first, as the primary action
  expect(screen.getByText('1 review due')).toBeTruthy()
  expect(second).toEqual(['Start lesson', false])
  await user.click(screen.getByRole('button', { name: 'Review' }))
  expect(onReview).toHaveBeenCalled()
})


it('greets by the time of day; the small hours are still evening', () => {
  expect([2, 4, 10, 11, 17, 18, 23].map((h) => GREETING(h)[1])).toEqual(['Good evening', 'Good morning', 'Good morning', 'Good afternoon', 'Good afternoon', 'Good evening', 'Good evening'])
})

it('a review becomes the primary action when its deadline passes on the open page', async () => {
  const db = await freshDb()
  const card = (await db.get('cards', 'kana:あ'))!
  await db.put('cards', { ...card, fsrs: { ...card.fsrs, state: State.Review, due: new Date(Date.now() + 1200) } })
  render(<Today db={db} onReview={() => {}} onLesson={() => {}} />)
  await screen.findByText('All caught up')
  expect(await screen.findByText('1 review due', {}, { timeout: 3500 })).toBeTruthy()
  expect(buttons()[0]).toEqual(['Review', true])
})
