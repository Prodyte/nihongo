import { Loading } from '../Loading'
import { useEffect, useRef, useState } from 'react'
import { useJaVoice } from '../audio'
import { canRecognise } from '../speech'
import { readBool } from '../settings'
import { sfx } from '../sfx'
import { ExitButton } from '../icons'
import { JaText } from '../path/ui/JaText'
import { ExerciseView } from '../path/ui/ExerciseView'
import { reviewCounts, type Db } from '../db/db'
import { ITEMS, LESSONS, type Lesson as LessonT } from '../path/course'
import { accuracy, advance, buildLesson, startRun, type RunState } from '../path/lesson'
import { savedRun, keepRun } from '../path/savedRun'
import { completeLesson, getProgress, learnedItems } from '../path/progress'

interface Summary { xp: number; first: boolean; accuracy: number; streak: number | null; due: number } // streak null: the lesson saved but the streak could not be read

export function Lesson({ db, lesson, autoplay, onExit, onStart, onReview }: { db: Db; lesson: LessonT; autoplay: boolean; onExit: () => void; onStart: (id: string) => void; onReview?: () => void }) {
  const [canSpeak] = useState(useJaVoice()) // snapshot: a voice appearing later must not reshuffle a lesson in progress
  const [canListen] = useState(() => canRecognise() && readBool('nihongo.speaking', true))
  const [canWrite] = useState(() => readBool('nihongo.writing', true))
  const [saved] = useState(() => savedRun(lesson.id)) // this lesson, left part-way
  const [run, setRun] = useState<RunState | null>(saved?.run ?? null)
  const [step, setStep] = useState(saved?.step ?? 0)
  const [resumed, setResumed] = useState(!!saved) // say so until the next answer: the progress bar starts part-filled
  const [summary, setSummary] = useState<Summary | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0) // bump to retry saving
  const saving = useRef(false)

  // Build the exercises once, knowing which items earlier lessons already taught (unless a run was left part-way).
  useEffect(() => {
    if (saved) return
    let live = true
    void getProgress(db)
      .then((p) => live && setRun(startRun(buildLesson(lesson, ITEMS, { canSpeak, canListen, canWrite, learned: learnedItems(LESSONS, p.done) }))))
      .catch((e) => live && setError(`Couldn't open this lesson (${e}).`))
    return () => {
      live = false
    }
  }, [db, lesson, canSpeak, canListen, canWrite, saved])

  // Kept from the first answer on, and dropped with the last one (saving to the database takes over from there).
  useEffect(() => {
    if (run && (step > 0 || !run.queue.length)) keepRun(lesson.id, run, step)
  }, [lesson.id, run, step])

  // Save once the last exercise is done. A failed save keeps the run so nothing is lost; "Try again" retries.
  useEffect(() => {
    if (!run || run.queue.length > 0 || summary || saving.current) return
    saving.current = true
    void completeLesson(db, lesson, ITEMS, run.misses, accuracy(run))
      .then(
        async (r) => {
          // Saved. Reading the streak is cosmetic and must never reach the retry path below (it would award XP twice).
          // So is the count of reviews due: with some waiting, they are the next step, before another lesson adds more.
          const [streak, due] = await Promise.all([getProgress(db).then((p) => p.streak, () => null), reviewCounts(db, 'all', 'flashcard').then((c) => c.due, () => 0)])
          setSummary({ xp: r.xp, first: r.first, accuracy: accuracy(run), streak, due })
          sfx('done')
        },
        (e) => setError(`Couldn't save your progress (${e}).`),
      )
      .finally(() => { saving.current = false })
  }, [db, lesson, run, summary, attempt])

  if (error) return (
    <div className="card empty">
      <p role="alert" className="bad">{error}</p>
      {run && run.queue.length === 0 && <button className="primary" onClick={() => { setError(null); setAttempt((a) => a + 1) }}>Try again</button>}
      <button onClick={onExit}>Back</button>
    </div>
  )
  if (!run) return <><div className="bar"><ExitButton onClick={onExit} /></div><Loading /></> // never a dead end, even if loading hangs

  if (summary) {
    const idx = LESSONS.findIndex((l) => l.id === lesson.id)
    const next = LESSONS[idx + 1]
    const pct = Math.round(summary.accuracy * 100)
    const review = summary.due > 0 && onReview
    return (
      <div className="lesson">{/* as a finished review: the result centred, the next step under the thumb */}
      <div className="card done-card">
        <Confetti />
        <p className="eyebrow">{summary.first ? 'Lesson complete' : 'Practice complete'}</p>
        <h2>{pct === 100 ? 'Perfect!' : pct >= 80 ? 'Great work!' : 'Nice effort!'}</h2>
        <div className="tiles">
          <div className="tile acc"><small>Right first time</small><strong>{pct}%</strong></div>
          {summary.streak !== null && <div className="tile streak"><small>Streak</small><strong>{summary.streak} day{summary.streak === 1 ? '' : 's'}</strong></div>}
        </div>
        {review && <p className="summary">{summary.due === 1 ? 'A review is due. Do it' : `${summary.due} reviews are due. Do them`} before learning more.</p>}
        <div className="actions">
          {review && <button className="primary big" autoFocus onClick={review}>Review {summary.due} due</button>}
          {next && <button className={review ? 'big' : 'primary big'} autoFocus={!review} onClick={() => onStart(next.id)}>Next lesson: <span lang="ja">{next.title}</span></button>}
          <button className={next || review ? '' : 'primary big'} onClick={onExit}>Done</button>
        </div>
      </div>
      </div>
    )
  }
  if (run.queue.length === 0) return <><div className="bar"><ExitButton onClick={onExit} /></div><p role="status">Saving…</p></>

  const ex = run.queue[0]
  const done = (missed: string[]) => { setRun((r) => advance(r!, missed)); setStep((s) => s + 1); setResumed(false) }
  // "Can't speak now": drop every speaking exercise left in this lesson, unscored (like Duolingo); a retry copy was never counted
  const skipSpeaking = () => {
    setRun((r) => { const queue = r!.queue.filter((e) => e.type !== 'speak'); const gone = r!.queue.filter((e) => e.type === 'speak' && !e.retry).length; return { ...r!, queue, total: r!.total - gone, initial: r!.initial - gone } })
    setStep((s) => s + 1)
    setResumed(false)
  }
  return (
    <div className="lesson">
      <div className="bar">
        <ExitButton onClick={onExit} />
        <div className="lesson-position">
          <div><span><JaText text={lesson.title} /></span><small>{run.queue.length} left</small></div>
          <progress max={run.initial} value={run.initial - run.queue.length} aria-label="Lesson progress" />
        </div>
      </div>
      {resumed && <p className="hint test-label" role="status">Carrying on where you left off.</p>}
      <ExerciseView ex={ex} step={step} autoplay={autoplay} onDone={done} onSkipSpeaking={skipSpeaking} />
    </div>
  )
}

const COLORS = ['var(--accent)', 'var(--gold)', 'var(--good)', 'var(--indigo)']
/** A short burst of confetti (CSS only; hidden when the system asks for reduced motion). */
function Confetti() {
  const [bits] = useState(() => Array.from({ length: 28 }, (_, i) => ({ left: `${(i * 37) % 100}%`, delay: `${(i % 7) * 0.08}s`, color: COLORS[i % COLORS.length], rotate: `${(i * 47) % 360}deg` })))
  return <div className="confetti" aria-hidden="true">{bits.map((b, i) => <i key={i} style={{ left: b.left, animationDelay: b.delay, background: b.color, rotate: b.rotate }} />)}</div>
}
