import { useEffect, useState, type CSSProperties } from 'react'
import { Loading } from '../Loading'
import type { Db } from '../db/db'
import { Icon } from '../icons'
import { ITEMS, lessonKind, LESSONS, UNITS, unitOf, type Lesson } from '../path/course'
import { coverage, dayKey, getProgress, type LevelCoverage } from '../path/progress'
import { JaText } from '../path/ui/JaText'
import { lessonToContinue } from '../path/savedRun'
import { until } from '../srs/stages'
import { useReviewQueue } from '../srs/useReviewQueue'
import { Levels } from './Levels'
import { SESSION } from './Study'

type Progress = Awaited<ReturnType<typeof getProgress>>
interface Plan { progress: Progress; lesson: Lesson | null; remaining: number; level: LevelCoverage | undefined }

export const GREETING = (h: number) => (h < 4 || h >= 18 ? ['こんばんは', 'Good evening'] : h < 11 ? ['おはよう', 'Good morning'] : ['こんにちは', 'Good afternoon'])

export function Today({ db, onReview, onLesson }: { db: Db; onReview: () => void; onLesson: (id: string) => void }) {
  const queue = useReviewQueue(db, 'all', 'flashcard')
  const checked = queue?.checked
  const [plan, setPlan] = useState<Plan | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!checked) return
    let live = true
    void getProgress(db, checked).then((progress) => {
      if (!live) return
      const { lesson, remaining } = lessonToContinue(progress.done)
      const section = lesson && unitOf(lesson)?.section
      const levels = section?.startsWith('N') || !lesson ? coverage(LESSONS, ITEMS, progress.done) : []
      const level = lesson ? levels.find((l) => section === `N${l.level}`) : levels.at(-1)
      setPlan({ progress, lesson, remaining, level })
      setError(null)
    }, (e) => live && setError(`Couldn't load your progress (${e}).`))
    return () => { live = false }
  }, [db, checked])

  if (error) return <p role="alert" className="bad">{error}</p>
  if (!plan || !queue) return <Loading />
  const { progress, lesson, remaining, level } = plan
  const { counts, now } = queue
  const due = counts?.due ?? 0
  const fresh = counts?.fresh ?? 0
  const reviews = due + fresh
  const [hello, hi] = GREETING(now.getHours())
  const unit = lesson && unitOf(lesson)
  const kind = lesson && lessonKind(lesson)
  const action = remaining ? 'Resume lesson' : 'Start lesson'
  const reviewTitle = [due && `${due} review${due === 1 ? '' : 's'} due`, fresh && `${fresh} new`].filter(Boolean).join(' + ')
  const reviewCard = (
    <section className={`card review-card${due ? ' due' : ''}`} aria-label="Reviews">
      <span className="review-count" aria-hidden="true">{reviews ? <strong>{reviews}</strong> : <Icon name={counts ? 'check' : 'review'} size={23} />}</span>
      <div className="review-text">
        <strong>{reviewTitle || (counts ? 'All caught up' : 'Reviews unavailable')}</strong>
        <small>{!counts ? 'Reopen Today to check again.' : reviews > SESSION * 1.5 ? `Study up to ${SESSION} cards at a time.` : reviews ? 'Ready for spaced repetition.' : counts.next ? `Next review ${until(counts.next, now)}` : 'Finish a lesson to start reviewing.'}</small>
      </div>
      {reviews > 0 && <button className={due ? 'primary' : ''} onClick={onReview}>Review</button>}
    </section>
  )
  const foundations = unit?.section === 'Kana' || unit?.section === 'Starter' ? UNITS.filter((u) => u.section === unit.section) : []
  const foundationLessons = foundations.flatMap((u) => u.lessons)
  const doneHere = foundationLessons.filter((l) => progress.done.has(l.id)).length

  return (
    <div className="today-sheet">
      <header className="greeting">
        <div><p className="eyebrow">Today</p><h2 lang="ja">{hello}</h2><p className="sub">{hi}</p></div>
        <time dateTime={dayKey(now)}>{now.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</time>
      </header>
      {due > 0 && reviewCard}
      {lesson && kind && unit ? (
        <section className="lesson-feature" aria-label={remaining ? 'In progress' : 'Up next'}>
          <div className="lesson-feature-copy">
            <p className="eyebrow"><Icon name={remaining ? 'repeat' : 'book'} size={16} />{remaining ? 'In progress' : 'Up next'}</p>
            <h3><JaText text={lesson.title} /></h3>
            <p>{unit.title} <span aria-hidden="true">·</span> Lesson {unit.lessons.indexOf(lesson) + 1} of {unit.lessons.length}</p>
            <button className={due ? 'big' : 'primary big'} aria-label={`${action}: ${lesson.title}`} onClick={() => onLesson(lesson.id)}>{action}<Icon name="arrow" size={18} /></button>
            {remaining > 0 && <small>{remaining} exercise{remaining === 1 ? '' : 's'} left</small>}
          </div>
          <div className="lesson-specimen" aria-hidden="true"><span lang="ja">{kind.glyph}</span></div>
        </section>
      ) : <section className="card"><p>You finished the whole path. Well done!</p></section>}
      {due === 0 && reviewCard}
      <div className="today-details">
        <section className="card streak-card" aria-label="Streak">
          <p className="eyebrow">Study streak</p>
          <div className="goal">
            <span className={`streak-badge${progress.streak ? '' : ' off'}`} aria-hidden="true"><Icon name="flame" size={22} /></span>
            <div><h3>{progress.streak ? `${progress.streak}-day streak` : 'No streak yet'}</h3></div>
          </div>
          <p className="hint left">{progress.xpToday > 0 ? (due ? 'Kept for today. Reviews are still due.' : 'Kept for today.') : progress.streak ? 'Do a lesson or a review today to keep it going.' : 'Do a lesson or a review to start one.'}</p>
          <ol className="week" aria-label="The last seven days">
            {progress.week.map((d, i) => {
              const name = d.day.toLocaleDateString(undefined, { weekday: 'short' })
              return <li key={dayKey(d.day)} className={`${d.on ? 'on' : ''}${i === 6 ? ' today' : ''}`} style={{ '--i': i } as CSSProperties}>
                <span className="dot" aria-hidden="true">{d.on && <Icon name="check" size={16} />}</span>
                <small aria-hidden="true">{i === 6 ? 'Today' : name}</small>
                <span className="visually-hidden">{i === 6 ? 'Today' : name}: {d.on ? 'studied' : 'not studied'}</span>
              </li>
            })}
          </ol>
        </section>
        {(level || foundationLessons.length > 0) && <section className="card progress-card" aria-label="Level progress">
          <p className="eyebrow">Course progress</p>
          {level ? <Levels levels={[level]} /> : <>
            <h3>{unit?.section === 'Kana' ? 'Kana foundations' : 'First words and sentences'}</h3>
            <p className="hint left">{doneHere} of {foundationLessons.length} lessons complete</p>
            <progress aria-label={`${unit?.section} lessons completed`} value={doneHere} max={foundationLessons.length} />
          </>}
        </section>}
      </div>
    </div>
  )
}
