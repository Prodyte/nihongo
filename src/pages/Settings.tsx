import { useEffect, useState } from 'react'
import type { Db } from '../db/db'
import { applyTheme, readBool, readSpeed, readStr, SPEEDS, THEMES, writeBool, writeInt, writeStr, type Theme } from '../settings'
import { FURIGANA, ROMAJI, type Furigana, type Romaji } from '../path/ui/furigana'
import { canRecognise } from '../speech'
import { session } from '../sync'
import { Backup } from './Backup'

export function Settings({ db, autoplay, onAutoplay, furigana, onFurigana, romaji, onRomaji, onAccount = () => {} }: {
  db: Db; onAccount?: () => void; autoplay: boolean; onAutoplay: (v: boolean) => void; furigana: Furigana; onFurigana: (f: Furigana) => void; romaji: Romaji; onRomaji: (r: Romaji) => void
}) {
  const [skipAhead, setSkipAhead] = useState(() => readBool('nihongo.skipAhead', false))
  const [sounds, setSounds] = useState(() => readBool('nihongo.sfx', true))
  const [speed, setSpeed] = useState(readSpeed)
  const [speaking, setSpeaking] = useState(() => readBool('nihongo.speaking', true))
  const [writing, setWriting] = useState(() => readBool('nihongo.writing', true))
  const [theme, setTheme] = useState<Theme>(() => readStr('nihongo.theme', THEMES, 'system'))
  const [email, setEmail] = useState<string | null>(null)
  useEffect(() => { void session().then((s) => setEmail(s?.user.email ?? null), () => {}) }, [])

  return (
    <>
      <div className="page-head"><h2>Settings</h2></div>
      <div className="card form settings">
        <h3>Appearance</h3>
        <label>
          Theme
          <select value={theme} onChange={(e) => { const t = e.target.value as Theme; setTheme(t); writeStr('nihongo.theme', t); applyTheme(t) }}>
            <option value="system">Match my device</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </label>
      </div>
      <div className="card form settings">
        <h3>Reading aids</h3>
        <label>
          Furigana (readings over kanji)
          <select value={furigana} onChange={(e) => onFurigana(e.target.value as Furigana)}>
            {FURIGANA.map((f) => <option key={f} value={f}>{{ auto: 'Over kanji I haven’t learned yet', always: 'Always', never: 'Never' }[f]}</option>)}
          </select>
        </label>
        <label>
          Romaji next to Japanese
          <select value={romaji} onChange={(e) => onRomaji(e.target.value as Romaji)}>
            {ROMAJI.map((r) => <option key={r} value={r}>{{ auto: 'Until I’ve learned the kana', always: 'Always', never: 'Never' }[r]}</option>)}
          </select>
        </label>
      </div>
      <div className="card form settings">
        <h3>Sound</h3>
        <label>
          Speech speed
          <select value={speed} onChange={(e) => { setSpeed(Number(e.target.value)); writeInt('nihongo.rate', Number(e.target.value)) }}>
            {SPEEDS.map((r) => <option key={r} value={r}>{{ 100: 'Normal', 80: 'A little slower', 60: 'Slow' }[r]}</option>)}
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={autoplay} onChange={(e) => onAutoplay(e.target.checked)} />
          Play audio automatically
        </label>
        <label className="check">
          <input type="checkbox" checked={sounds} onChange={(e) => { setSounds(e.target.checked); writeBool('nihongo.sfx', e.target.checked) }} />
          Sound effects and vibration
        </label>
      </div>
      <div className="card form settings">
        <h3>Exercises</h3>
        <label className="check">
          <input type="checkbox" checked={writing} onChange={(e) => { setWriting(e.target.checked); writeBool('nihongo.writing', e.target.checked) }} />
          <span>Writing exercises for kana and kanji <small>With a finger, pencil or mouse.</small></span>
        </label>
        {canRecognise() && (
          <label className="check">
            <input type="checkbox" checked={speaking} onChange={(e) => { setSpeaking(e.target.checked); writeBool('nihongo.speaking', e.target.checked) }} />
            <span>Speaking exercises <small>Your browser sends the recording to its speech service, e.g. Google or Apple.</small></span>
          </label>
        )}
        <label className="check">
          <input type="checkbox" checked={skipAhead} onChange={(e) => { setSkipAhead(e.target.checked); writeBool('nihongo.skipAhead', e.target.checked) }} />
          Let me choose any lesson on the path
        </label>
      </div>
      <div className="card form sync-row">
        <p>{email ? <>Syncing as <strong>{email}</strong></> : 'Sync across devices'}</p>
        <button onClick={onAccount}>{email ? 'Account' : 'Sign in'}</button>
      </div>
      <Backup db={db} onRestored={() => {}} />
    </>
  )
}
