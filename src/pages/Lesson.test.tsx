// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent, { type UserEvent } from '@testing-library/user-event'
import { Rating, State } from 'ts-fsrs'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { toHira } from '../data/kana'
import { openDb, seedKana, type Db } from '../db/db'
import { ITEMS, lessonById, type Lesson as LessonT } from '../path/course'
import { displayJp, kanaToRomaji, PARTICLES } from '../path/romaji'
import { Match } from '../path/ui/Match'
import { Lesson } from './Lesson'

let n = 0
const freshDb = async () => { const db = await openDb(`lesson-ui-${n++}`); await seedKana(db); return db }
beforeEach(() => localStorage.clear())
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

const user = () => userEvent.setup({ delay: null })
/** A summary tile's value by its label (Right first time, Streak). */
const tile = (label: string) => [...document.querySelectorAll('.tile')].find((t) => t.querySelector('small')!.textContent === label)?.querySelector('strong')!.textContent
// option text without the ✓/✗ mark and the 1-4 key hint
const optionText = (b: HTMLElement) => (b.textContent ?? '').replace(/^[✓✗]\s*/, '').replace(/\s*\d$/, '').trim()
const mount = (db: Db, lesson: LessonT, extra: Partial<Parameters<typeof Lesson>[0]> = {}) =>
  render(<Lesson db={db} lesson={lesson} autoplay={false} onExit={() => {}} onStart={() => {}} {...extra} />)

const KEYS: Record<string, string> = { は: 'ha', を: 'wo', へ: 'he' }
const shows = (it: { jp: string; kata?: string } | undefined, text: string | null) => !!it && (it.jp === text || it.kata === text) // a kana sound in either script
const forms = (it: { jp: string; kata?: string }) => [it.jp, ...(it.kata ? [it.kata] : [])]
const typeable = (it: NonNullable<ReturnType<typeof ITEMS.get>>) => (it.kind === 'sentence' ? it.tokens!.map((t) => KEYS[t] ?? kanaToRomaji(t)).join(' ') : it.romaji)

async function solveMatch(u: UserEvent, items: ReturnType<typeof ITEMS.get>[]) {
  for (const b of [...document.querySelectorAll<HTMLElement>('.match button[lang="ja"]')]) {
    const item = items.find((it) => shows(it, b.textContent!.replace(/^✓\s*/, '').trim()))!
    await u.click(b)
    await u.click([...document.querySelectorAll<HTMLElement>('.match button:not([lang])')].find((x) => x.textContent!.trim() === item.gloss)!)
  }
}

/** Play a lesson through the real UI. `spoken` is what the (stubbed) voice said, for listening exercises. */
async function drive(u: UserEvent, lesson: LessonT, { spoken = [] as string[], wrongFirst = false, stopAfterIntros = false } = {}) {
  const items = lesson.items.map((id) => ITEMS.get(id))
  let wrongPending = wrongFirst
  for (let i = 0; i < 150; i++) {
    await waitFor(() => expect(screen.queryByText('Lesson complete') ?? screen.queryByRole('button', { name: 'Got it' }) ?? screen.queryByText('Match the pairs') ?? screen.queryByText('Build the sentence') ?? screen.queryByRole('textbox') ?? screen.queryByRole('group', { name: 'Answers' }) ?? screen.queryByRole('button', { name: 'Skip' })).toBeTruthy())
    if (screen.queryByText('Lesson complete')) return
    const got = screen.queryByRole('button', { name: 'Got it' })
    if (got) { await u.click(got); continue }
    if (stopAfterIntros) return
    const skip = screen.queryByRole('button', { name: 'Skip' }) // writing: strokes.json can't be fetched in jsdom, so it offers Skip
    if (skip) { await u.click(skip); continue }
    if (screen.queryByText('Match the pairs')) { await solveMatch(u, items); await u.click(await screen.findByRole('button', { name: 'Continue' })); continue }
    if (screen.queryByText('Build the sentence')) {
      const shown = document.querySelector('.prompt.gloss')!.textContent
      const item = items.find((it) => it!.gloss === shown)!
      const bank = within(screen.getByRole('group', { name: 'Word bank' }))
      for (const t of item!.tokens!) await u.click(bank.getAllByRole('button').find((b) => b.textContent === t && !(b as HTMLButtonElement).disabled)!)
      await u.click(screen.getByRole('button', { name: 'Check' }))
      await u.click(await screen.findByRole('button', { name: 'Continue' }))
      continue
    }
    const box = screen.queryByRole('textbox')
    if (box) { // typing: the label says what to type, the prompt says what it is about
      const ask = document.querySelector('label.q')!.textContent!
      const shown = document.querySelector('.prompt')!.textContent
      const text = ask.includes('Japanese') ? typeable(items.find((it) => it!.gloss === shown)!) : items.find((it) => shows(it, shown))!.gloss // 'Japanese' first: its hint also says "romaji"
      await u.type(box, text) // right: it passes as soon as it is typed
      await u.click(await screen.findByRole('button', { name: 'Continue' }))
      continue
    }
    const opts = within(screen.getByRole('group', { name: 'Answers' })).getAllByRole('button')
    const prompt = document.querySelector('.prompt')
    const gapped = prompt?.textContent?.includes('＿') ? items.find((it) => it!.tokens && displayJp(it!.tokens, it!.tokens.findIndex((t) => PARTICLES.has(t))) === prompt.textContent) : undefined
    const answers = !prompt ? [spoken.at(-1)!]
      : gapped ? [gapped.tokens!.find((t) => PARTICLES.has(t))!]
      : prompt.classList.contains('kana') ? [items.find((it) => shows(it, prompt.textContent))!.gloss]
      : forms(items.find((it) => it!.gloss === prompt.textContent)!)
    const pick = wrongPending ? opts.find((b) => !answers.includes(optionText(b)))! : opts.find((b) => answers.includes(optionText(b)))!
    if (wrongPending) { wrongPending = false; await u.click(pick); await screen.findByText(/✗ Correct answer:/) } else await u.click(pick)
    await u.click(await screen.findByRole('button', { name: 'Continue' }))
  }
  throw new Error('lesson did not finish')
}

it('a flawless kana lesson: summary, 15 XP, items graded Good, lesson recorded', async () => {
  const db = await freshDb()
  const lesson = lessonById('kana-basic-1')! // あ い う え お
  const u = user()
  mount(db, lesson)
  await drive(u, lesson)
  expect([tile('Right first time'), tile('Streak')]).toEqual(['100%', '1 day'])
  expect(screen.getByRole('button', { name: /Next lesson: かきくけこ カキクケコ/ })).toBeTruthy()
  expect(await db.get('lessons', 'kana-basic-1')).toMatchObject({ plays: 1, bestAccuracy: 1 })
  for (const id of lesson.items) expect((await db.get('cards', id))!.fsrs.state).not.toBe(State.New)
  expect((await db.getAll('reviews')).map((r) => r.grade)).toEqual(Array(5).fill(Rating.Good))
  expect(await db.count('decks')).toBe(0) // kana only: no vocabulary deck
})

it('a wrong answer shows the right one, repeats once, costs accuracy and XP, and grades that item Hard', async () => {
  const db = await freshDb()
  const lesson = lessonById('kana-basic-1')!
  const u = user()
  mount(db, lesson)
  await drive(u, lesson, { wrongFirst: true })
  expect(tile('Right first time')).not.toBe('100%')
  const grades = (await db.getAll('reviews')).map((r) => r.grade).sort()
  expect(grades).toEqual([Rating.Hard, Rating.Good, Rating.Good, Rating.Good, Rating.Good].sort())
})

it.skip('listening: the voice speaks on arrival, a replay button is shown, and the lesson completes', async () => {
  const spoken: string[] = []
  vi.stubGlobal('SpeechSynthesisUtterance', class { text: string; lang = ''; voice: unknown = null; constructor(t: string) { this.text = t } })
  vi.stubGlobal('speechSynthesis', { getVoices: () => [{ lang: 'ja-JP' }], speak: (x: { text: string }) => spoken.push(x.text), cancel: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() })
  const db = await freshDb()
  const lesson = lessonById('kana-basic-1')!
  const u = user()
  mount(db, lesson)
  let heardListen = false
  // advance to the first listening exercise: it is the one with a speaker button and no prompt
  for (let i = 0; i < 60 && !heardListen; i++) {
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Got it' }) ?? screen.queryByRole('group', { name: 'Answers' }) ?? screen.queryByText('Match the pairs')).toBeTruthy())
    if (screen.queryByText('Tap what you hear')) { heardListen = true; break }
    await drive(u, lesson, { stopAfterIntros: true })
    if (screen.queryByText('Tap what you hear')) { heardListen = true; break }
    if (screen.queryByText('Match the pairs')) { await solveMatch(u, lesson.items.map((id) => ITEMS.get(id))); await u.click(await screen.findByRole('button', { name: 'Continue' })); continue }
    const group = screen.queryByRole('group', { name: 'Answers' })
    if (group) {
      const prompt = document.querySelector('.prompt')!
      const items = lesson.items.map((id) => ITEMS.get(id)!)
      const answers = prompt.classList.contains('kana') ? [items.find((it) => shows(it, prompt.textContent))!.gloss] : forms(items.find((it) => it.gloss === prompt.textContent)!)
      await u.click(within(group).getAllByRole('button').find((b) => answers.includes(optionText(b)))!)
      await u.click(await screen.findByRole('button', { name: 'Continue' }))
    }
  }
  expect(heardListen).toBe(true)
  const before = spoken.length
  expect(before).toBeGreaterThan(0)
  expect(lesson.items).toContain(`kana:${toHira(spoken.at(-1)!)}`) // it said one of this lesson's kana
  await u.click(screen.getByRole('button', { name: 'Play sound' }))
  expect(spoken.length).toBe(before + 1) // replay
  await drive(u, lesson, { spoken })
})

it('a vocabulary lesson creates the words as cards and shows reading and meaning on the intro', async () => {
  const db = await freshDb()
  const lesson = lessonById('food-1')! // みず おちゃ ごはん パン たまご さかな
  const u = user()
  mount(db, lesson)
  await screen.findByText('New word')
  expect(screen.getByText('みず')).toBeTruthy()
  expect(document.querySelector('.reading')!.textContent).toBe('mizu · 水') // reading and kanji
  expect(screen.getByText('water')).toBeTruthy()
  await drive(u, lesson)
  expect(await db.getAllFromIndex('cards', 'by-deck', 'vocab')).toHaveLength(6)
  expect(await db.get('decks', 'vocab')).toEqual({ id: 'vocab', name: 'Path words' })
})

it('Loading is never a dead end: Exit is there even if the lesson never finishes loading', async () => {
  const onExit = vi.fn()
  const db = await freshDb()
  vi.spyOn(db, 'getAll').mockImplementation((() => new Promise(() => {})) as typeof db.getAll) // the progress read hangs
  mount(db, lessonById('kana-basic-1')!, { onExit })
  await screen.findByRole('status', { name: 'Loading' })
  await user().click(screen.getByRole('button', { name: 'Exit' }))
  expect(onExit).toHaveBeenCalled()
})

it('Next lesson starts the following lesson', async () => {
  const onStart = vi.fn()
  const db = await freshDb()
  const u = user()
  mount(db, lessonById('kana-basic-1')!, { onStart })
  await drive(u, lessonById('kana-basic-1')!)
  await u.click(screen.getByRole('button', { name: /Next lesson/ }))
  expect(onStart).toHaveBeenCalledWith('kana-basic-2')
})

it('leaving mid-lesson saves nothing', async () => {
  const onExit = vi.fn()
  const db = await freshDb()
  const u = user()
  mount(db, lessonById('kana-basic-1')!, { onExit })
  await u.click(await screen.findByRole('button', { name: 'Got it' }))
  await u.click(screen.getByRole('button', { name: 'Exit' }))
  expect(onExit).toHaveBeenCalled()
  expect(await db.count('lessons')).toBe(0)
  expect(await db.count('reviews')).toBe(0)
})

it('a lesson left part-way carries on from the same exercise when it is opened again, and says so until the next answer', async () => {
  const db = await freshDb()
  const lesson = lessonById('kana-basic-1')!
  const u = user()
  const first = mount(db, lesson)
  for (let i = 0; i < 3; i++) await u.click(await screen.findByRole('button', { name: 'Got it' })) // the first group's intros
  const question = (await screen.findByRole('group', { name: 'Answers' })).textContent
  const bar = () => (screen.getByRole('progressbar', { name: 'Lesson progress' }) as HTMLProgressElement).value
  const at = bar()
  expect(at).toBe(3)
  first.unmount() // the app was closed, or ✕ tapped

  mount(db, lesson)
  expect((await screen.findByRole('group', { name: 'Answers' })).textContent).toBe(question) // the same question, same options
  expect(bar()).toBe(at)
  expect(screen.getByText('Carrying on where you left off.').getAttribute('role')).toBe('status') // announced
  await u.click(within(screen.getByRole('group', { name: 'Answers' })).getAllByRole('button')[0])
  await u.click(await screen.findByRole('button', { name: 'Continue' }))
  await waitFor(() => expect(screen.queryByText('Carrying on where you left off.')).toBeNull())
  await drive(u, lesson)
  expect(await db.get('lessons', 'kana-basic-1')).toMatchObject({ plays: 1 })
  expect(localStorage.getItem('nihongo.lesson')).toBeNull() // finished: nothing left to carry on
})

it('keeps an accepted answer if the learner leaves before the voice finishes', async () => {
  vi.stubGlobal('speechSynthesis', { speaking: true, getVoices: () => [], addEventListener: vi.fn(), removeEventListener: vi.fn() })
  const db = await freshDb()
  const lesson = lessonById('kana-basic-1')!
  const first = mount(db, lesson)
  const got = await screen.findByRole('button', { name: 'Got it' })
  await user().click(got)
  await user().click(got) // still the same card while its audio plays
  first.unmount()
  mount(db, lesson)
  await screen.findByText('Carrying on where you left off.')
  expect((screen.getByRole('progressbar', { name: 'Lesson progress' }) as HTMLProgressElement).value).toBe(1)
  expect(await db.count('reviews')).toBe(0)
})

it('a saved run is only used for its own lesson, for a day, and never when its data is not this version\'s', async () => {
  const db = await freshDb()
  const u = user()
  const first = mount(db, lessonById('kana-basic-1')!)
  await u.click(await screen.findByRole('button', { name: 'Got it' }))
  await u.click(await screen.findByRole('button', { name: 'Got it' }))
  first.unmount()
  const saved = JSON.parse(localStorage.getItem('nihongo.lesson')!)
  const fresh = async (lesson: string) => {
    const r = mount(db, lessonById(lesson)!)
    await screen.findByRole('button', { name: 'Got it' })
    const v = (screen.getByRole('progressbar', { name: 'Lesson progress' }) as HTMLProgressElement).value
    r.unmount()
    return v === 0
  }
  expect(await fresh('kana-basic-2')).toBe(true) // another lesson starts at its beginning
  for (const bad of [{ ...saved, at: Date.now() - 25 * 3600_000 }, { ...saved, v: 0 }, { ...saved, run: { ...saved.run, queue: [{ type: 'intro', item: { id: 'kana:nope' } }] } }, 'not json']) {
    localStorage.setItem('nihongo.lesson', typeof bad === 'string' ? bad : JSON.stringify(bad))
    expect(await fresh('kana-basic-1'), JSON.stringify(bad).slice(0, 40)).toBe(true)
  }
})

it('with reviews due, the end of a lesson offers them first; Next lesson stays, second', async () => {
  const db = await freshDb()
  const c = (await db.get('cards', 'kana:ん'))!
  await db.put('cards', { ...c, fsrs: { ...c.fsrs, state: State.Review, due: new Date(0) } })
  const onReview = vi.fn()
  const lesson = lessonById('kana-basic-1')!
  const u = user()
  mount(db, lesson, { onReview })
  await drive(u, lesson)
  const actions = [...document.querySelectorAll('.actions button')].map((b) => [b.textContent, b.classList.contains('primary')])
  expect(actions).toEqual([['Review 1 due', true], ['Next lesson: かきくけこ カキクケコ', false], ['Done', false]])
  expect(screen.getByText('A review is due. Do it before learning more.')).toBeTruthy()
  await u.click(screen.getByRole('button', { name: 'Review 1 due' }))
  expect(onReview).toHaveBeenCalled()
})

it('with nothing due (this lesson\'s own cards come back in minutes), the end of a lesson leads with Next lesson', async () => {
  const db = await freshDb()
  const lesson = lessonById('kana-basic-1')!
  const u = user()
  mount(db, lesson, { onReview: () => {} })
  await drive(u, lesson)
  expect([...document.querySelectorAll('.actions button')].map((b) => [b.textContent, b.classList.contains('primary')])).toEqual([['Next lesson: かきくけこ カキクケコ', true], ['Done', false]])
})

it('Continue and Got it ignore a held (auto-repeating) key, so one Enter cannot skip several steps', async () => {
  const db = await freshDb()
  mount(db, lessonById('kana-basic-1')!)
  const got = await screen.findByRole('button', { name: 'Got it' })
  expect(fireEvent.keyDown(got, { key: 'Enter', repeat: true })).toBe(false) // default prevented => no click
  expect(fireEvent.keyDown(got, { key: 'Enter', repeat: false })).toBe(true)
  // ...and the Continue button after answering a question
  const u = user()
  await drive(u, lessonById('kana-basic-1')!, { stopAfterIntros: true })
  await u.click(within(await screen.findByRole('group', { name: 'Answers' })).getAllByRole('button')[0])
  const cont = await screen.findByRole('button', { name: 'Continue' })
  expect(fireEvent.keyDown(cont, { key: 'Enter', repeat: true })).toBe(false)
})

it('a failed save keeps the finished lesson, explains, and "Try again" saves it', async () => {
  const db = await freshDb()
  const lesson = lessonById('kana-basic-1')!
  const u = user()
  mount(db, lesson)
  const real = db.transaction.bind(db)
  const spy = vi.spyOn(db, 'transaction').mockImplementationOnce(((...a: Parameters<typeof real>) => { void a; throw new Error('quota') }) as typeof db.transaction)
  await drive(u, lesson).catch(() => {}) // the summary never appears, so drive's final wait times out
  await screen.findByText(/Couldn't save your progress \(Error: quota\)/)
  expect(await db.count('lessons')).toBe(0)
  spy.mockRestore()
  await u.click(screen.getByRole('button', { name: 'Try again' }))
  await screen.findByText('Lesson complete')
  expect(await db.count('lessons')).toBe(1)
})

it('if only the streak read fails after a successful save, the summary still shows and nothing is awarded twice', async () => {
  const db = await freshDb()
  const lesson = lessonById('kana-basic-1')!
  const u = user()
  mount(db, lesson)
  await screen.findByRole('button', { name: 'Got it' }) // the lesson built (its progress read happened)
  const real = db.getAll.bind(db)
  vi.spyOn(db, 'getAll').mockImplementation(((store: string) => (store === 'activity' ? Promise.reject(new Error('read failed')) : real(store as 'cards'))) as typeof db.getAll)
  await drive(u, lesson)
  expect([tile('Right first time'), tile('Streak')]).toEqual(['100%', undefined]) // no streak tile, no error
  expect(screen.queryByRole('alert')).toBeNull()
  vi.restoreAllMocks() // the injected failure must not hit our own assertions below
  expect(await db.get('lessons', lesson.id)).toMatchObject({ plays: 1 })
  expect((await db.getAll('activity')).map((a) => a.xp)).toEqual([15])
})

it('digit shortcuts pick an answer, but not with Cmd/Ctrl/Alt held (those are browser shortcuts)', async () => {
  const db = await freshDb()
  const lesson = lessonById('kana-basic-1')!
  mount(db, lesson)
  await drive(user(), lesson, { stopAfterIntros: true })
  const group = await screen.findByRole('group', { name: 'Answers' })
  for (const mod of [{ metaKey: true }, { ctrlKey: true }, { altKey: true }]) fireEvent.keyDown(window, { key: '1', ...mod })
  expect(within(group).getAllByRole('button').every((b) => !(b as HTMLButtonElement).disabled)).toBe(true)
  fireEvent.keyDown(window, { key: '1' })
  await screen.findByRole('button', { name: 'Continue' })
  expect(within(group).getAllByRole('button').every((b) => (b as HTMLButtonElement).disabled)).toBe(true)
})

it('Match: wrong pairs are flagged and counted for both items, right pairs lock, finishing reports the misses', async () => {
  const [a, b] = ['kana:あ', 'kana:い'].map((id) => ITEMS.get(id)!)
  const onDone = vi.fn()
  const u = user()
  render(<Match autoplay={false} pairs={[a, b].map((it) => ({ id: it.id, jp: it.jp, gloss: it.gloss }))} onDone={onDone} />)
  const jp = (t: string) => [...document.querySelectorAll<HTMLElement>('.match button[lang="ja"]')].find((x) => x.textContent!.includes(t))!
  const gloss = (t: string) => [...document.querySelectorAll<HTMLElement>('.match button:not([lang])')].find((x) => x.textContent!.includes(t))!
  await u.click(jp('あ'))
  expect(jp('あ').getAttribute('aria-pressed')).toBe('true')
  await u.click(gloss('i')) // wrong
  expect(screen.getByText('✗ Not a match, try again')).toBeTruthy()
  expect(jp('あ').getAttribute('aria-pressed')).toBe('false')
  await u.click(gloss('a')) // right, picked from the gloss side first
  await u.click(jp('あ'))
  expect((jp('あ') as HTMLButtonElement).disabled).toBe(true)
  await u.click(jp('い'))
  await u.click(gloss('i'))
  await screen.findByText('✓ All matched')
  expect(fireEvent.keyDown(screen.getByRole('button', { name: 'Continue' }), { key: 'Enter', repeat: true })).toBe(false) // held key
  await u.click(screen.getByRole('button', { name: 'Continue' }))
  expect(onDone).toHaveBeenCalledWith(['kana:あ', 'kana:い'])
})

it('a grammar lesson, start to finish: explanation, translate, gap, build, say, type; sentences become cards in the grammar deck', async () => {
  const db = await freshDb()
  const lesson = lessonById('grammar-1-1')!
  const u = user()
  mount(db, lesson)
  await screen.findByRole('heading', { name: 'A は B です: “A is B”' }) // the title is split into language-tagged spans
  expect(screen.getAllByText(/わたしは がくせいです。/).length).toBeGreaterThan(0) // an example sentence on the card
  await drive(u, lesson)
  expect(tile('Right first time')).toBe('100%')
  expect(await db.getAllFromIndex('cards', 'by-deck', 'grammar')).toHaveLength(6)
  expect(await db.get('decks', 'grammar')).toEqual({ id: 'grammar', name: 'Grammar sentences' })
  expect(await db.get('lessons', 'grammar-1-1')).toMatchObject({ plays: 1, bestAccuracy: 1 })
  expect(screen.getByRole('button', { name: /Next lesson: の and も/ })).toBeTruthy()
})

it.skip('a grammar lesson with a voice adds listening to whole sentences (and speaks them on arrival)', async () => {
  const spoken: string[] = []
  vi.stubGlobal('SpeechSynthesisUtterance', class { text: string; lang = ''; voice: unknown = null; constructor(t: string) { this.text = t } })
  vi.stubGlobal('speechSynthesis', { getVoices: () => [{ lang: 'ja-JP' }], speak: (x: { text: string }) => spoken.push(x.text), cancel: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() })
  const db = await freshDb()
  const lesson = lessonById('grammar-1-3')! // みずを のみます ...
  const u = user()
  mount(db, lesson)
  await drive(u, lesson, { spoken })
  const sentences = lesson.items.map((id) => ITEMS.get(id)!.jp)
  expect(spoken.length).toBeGreaterThanOrEqual(2)
  expect(spoken.slice(0, 2).every((s) => sentences.includes(s))).toBe(true) // whole sentences, as displayed
})

it('a wrong word-bank answer shows the right sentence, repeats once, and costs accuracy', async () => {
  const db = await freshDb()
  const lesson = lessonById('grammar-1-2')!
  const u = user()
  mount(db, lesson)
  await u.click(await screen.findByRole('button', { name: 'Got it' }))
  // play until the first word-bank exercise, answering everything before it correctly
  for (let i = 0; i < 40 && !screen.queryByText('Build the sentence'); i++) {
    const items = lesson.items.map((id) => ITEMS.get(id))
    await waitFor(() => expect(screen.queryByText('Build the sentence') ?? screen.queryByRole('group', { name: 'Answers' })).toBeTruthy())
    if (screen.queryByText('Build the sentence')) break
    const prompt = document.querySelector('.prompt')!
    const gapped = prompt.textContent!.includes('＿') ? items.find((it) => displayJp(it!.tokens!, it!.tokens!.findIndex((t) => PARTICLES.has(t))) === prompt.textContent) : undefined
    const answer = gapped ? gapped.tokens!.find((t) => PARTICLES.has(t))! : prompt.classList.contains('kana') ? items.find((it) => it!.jp === prompt.textContent)!.gloss : items.find((it) => it!.gloss === prompt.textContent)!.jp
    await u.click(within(screen.getByRole('group', { name: 'Answers' })).getAllByRole('button').find((b) => optionText(b) === answer)!)
    await u.click(await screen.findByRole('button', { name: 'Continue' }))
  }
  await screen.findByText('Build the sentence')
  const shown = document.querySelector('.prompt.gloss')!.textContent
  const target = lesson.items.map((id) => ITEMS.get(id)!).find((it) => it.gloss === shown)!
  const bank = within(screen.getByRole('group', { name: 'Word bank' }))
  await u.click(bank.getAllByRole('button')[0]) // one arbitrary chunk: certainly not the whole sentence
  await u.click(screen.getByRole('button', { name: 'Check' }))
  await screen.findByText(`✗ Correct answer: ${target.jp}`)
  await u.click(screen.getByRole('button', { name: 'Continue' }))
  await drive(u, lesson)
  expect(tile('Right first time')).not.toBe('100%')
  expect((await db.getAllFromIndex('reviews', 'by-card', target.id))[0].grade).toBe(Rating.Hard)
})

it.each([false, true])('"Can’t speak now" drops every speaking exercise left in the lesson, unscored (after a miss: %s)', async (miss) => {
  class Rec { lang = ''; maxAlternatives = 1; interimResults = true; onresult: ((e: unknown) => void) | null = null; onerror = null; onend: (() => void) | null = null; start() { setTimeout(() => { this.onresult?.({ results: [[{ transcript: 'x' }]] }); this.onend?.() }) } abort() {} }
  vi.stubGlobal('webkitSpeechRecognition', Rec)
  const u = user()
  mount(await freshDb(), lessonById('greetings-1')!)
  for (let i = 0; i < 80 && !screen.queryByText('Say it in Japanese'); i++) {
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Got it' }) ?? screen.queryByText('Match the pairs') ?? screen.queryByRole('group', { name: 'Answers' }) ?? screen.queryByText('Say it in Japanese')).toBeTruthy())
    const got = screen.queryByRole('button', { name: 'Got it' })
    if (got) { await u.click(got); continue }
    if (screen.queryByText('Say it in Japanese')) break
    if (screen.queryByText('Match the pairs')) { await solveMatch(u, lessonById('greetings-1')!.items.map((id) => ITEMS.get(id))); await u.click(await screen.findByRole('button', { name: 'Continue' })); continue }
    await u.click(within(screen.getByRole('group', { name: 'Answers' })).getAllByRole('button')[0])
    await u.click(await screen.findByRole('button', { name: 'Continue' }))
  }
  if (miss) { // the first one is missed (its retry copy is queued), then the second is skipped
    await u.click(screen.getByRole('button', { name: /Tap and speak/ }))
    await u.click(await screen.findByRole('button', { name: 'Show me' }))
    await u.click(await screen.findByRole('button', { name: 'Continue' }))
    await screen.findByText('Say it in Japanese')
  }
  const bar = screen.getByRole('progressbar', { name: 'Lesson progress' }) as HTMLProgressElement
  const max = bar.max
  await u.click(screen.getByRole('button', { name: 'Can’t speak now' }))
  await waitFor(() => expect(screen.queryByText('Say it in Japanese')).toBeNull())
  expect(bar.max).toBe(max - (miss ? 1 : 2)) // both speaking exercises are gone from the lesson; a retry copy was never counted
})
