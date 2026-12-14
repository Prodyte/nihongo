import { useEffect, useRef, useState } from 'react'
import { Icon, Logo, type IconName } from '../icons'
import { PictureStudy } from './PictureStudy'

export type StartLevel = 'new' | 'kana' | 'basics'
const LEVELS: [StartLevel, string, string][] = [
  ['new', 'I’m new to Japanese', 'Begin with hiragana and katakana.'],
  ['kana', 'I can read hiragana and katakana', 'Test your kana and move on to words.'],
  ['basics', 'I know some basic words and grammar', 'Take a placement test for JLPT N5.'],
]
const FEATURES: [IconName, string, string][] = [
  ['path', 'A guided path', 'Build from your first kana to JLPT N2 in short lessons.'],
  ['cards', 'Spaced repetition', 'Review words when they’re due to keep them in memory.'],
  ['book', 'Practice in context', 'Read stories, listen to dialogues and write characters by hand.'],
]

export function Welcome({ onDone, onSignIn }: { onDone: (level: StartLevel) => void; onSignIn: () => void }) {
  const [choose, setChoose] = useState(false)
  const [level, setLevel] = useState<StartLevel>('new')
  const heading = useRef<HTMLHeadingElement>(null)
  const start = useRef<HTMLButtonElement>(null)
  const visited = useRef(false)
  useEffect(() => {
    if (choose) { visited.current = true; heading.current?.focus() }
    else if (visited.current) start.current?.focus()
  }, [choose])
  return (
    <div className="welcome">
      <header className="welcome-header">
        <span className="brand"><Logo size={34} /> Nihongo <small lang="ja">日本語</small></span>
        <button className="welcome-signin" onClick={onSignIn}><Icon name="user" size={17} />Sign in</button>
      </header>
      <div className={`welcome-spread${choose ? ' choosing' : ''}`}>
        {choose ? <section className="welcome-step">
          <button className="back-link" onClick={() => setChoose(false)}><Icon name="back" size={18} />Back</button>
          <h1 ref={heading} tabIndex={-1}>Where will you begin?</h1>
          <fieldset className="level-choices"><legend>Choose your starting level</legend>
            {LEVELS.map(([v, title, description]) => <label key={v}>
              <input type="radio" name="startLevel" checked={level === v} onChange={() => setLevel(v)} />
              <span><strong>{title}</strong><small>{description}</small></span>
            </label>)}
          </fieldset>
          <button className="primary big welcome-action" onClick={() => onDone(level)}>{level === 'new' ? 'Start learning' : 'Start the test'}<Icon name="arrow" size={20} /></button>
        </section> : <section className="welcome-step">
          <p className="welcome-kicker">Kana to JLPT N2</p>
          <h1>Learn Japanese,<br /><em>one small step</em><br />a day.</h1>
          <p className="welcome-intro">Learn to read, write and speak Japanese with a daily lesson and reviews that pick up where you left off.</p>
          <button ref={start} className="primary big welcome-action" onClick={() => setChoose(true)}>Get started<Icon name="arrow" size={20} /></button>
          <small className="welcome-note"><Icon name="lock" size={15} />Free to use. No account required.</small>
        </section>}
        <div className="welcome-picture"><PictureStudy /></div>
      </div>
      {!choose && <ul className="welcome-features">
        {FEATURES.map(([icon, title, description]) => <li key={title}>
          <span className="feature-icon"><Icon name={icon} size={23} /></span>
          <div><h2>{title}</h2><p>{description}</p></div>
        </li>)}
      </ul>}
    </div>
  )
}
