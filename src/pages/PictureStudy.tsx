import { useEffect, useRef, useState } from 'react'
import landscape from '../assets/fuji-river.webp'
import { speak, useJaVoice } from '../audio'
import { ExitButton, Icon } from '../icons'
import { ITEMS } from '../path/course'
import { shuffle } from '../modes/choices'
import { Ruby } from '../path/ui/Ruby'
import { useRomaji } from '../path/ui/furigana'

const SPOTS = [
  { word: '山', x: 37, y: 35 },
  { word: '川', x: 36, y: 86 },
  { word: '木', x: 84, y: 40 },
].map(({ word, x, y }) => {
  const item = ITEMS.get(`w:${word}`)!
  return { word, x, y, reading: item.jp, romaji: item.romaji, meaning: item.gloss.split(',')[0] }
})

/** A first look at three course words. Exploring and testing recall both work offline. */
export function PictureStudy({ onExit }: { onExit?: () => void }) {
  const [selected, setSelected] = useState(0)
  const [round, setRound] = useState<number[]>([])
  const [question, setQuestion] = useState(0)
  const [picked, setPicked] = useState<number | null>(null)
  const action = useRef<HTMLButtonElement>(null)
  const prompt = useRef<HTMLParagraphElement>(null)
  const hasVoice = useJaVoice()
  const romaji = useRomaji()
  const testing = question < round.length
  const finished = round.length > 0 && !testing
  const current = testing ? round[question] : selected
  const word = SPOTS[current]
  const correct = testing && picked === current
  useEffect(() => {
    if (correct) action.current?.focus()
    else if (testing) prompt.current?.focus()
  }, [correct, testing, question])
  const begin = () => {
    setRound(shuffle(SPOTS.map((_, i) => i), Math.random))
    setQuestion(0)
    setPicked(null)
  }
  const pick = (i: number) => {
    if (!testing) { setSelected(i); return }
    if (correct) return
    setPicked(i)
  }
  const advance = () => {
    setQuestion(question + 1)
    setPicked(null)
  }
  const sound = hasVoice && <button className="icon-btn picture-sound" aria-label="Hear the word" onClick={() => speak(word.reading)}><Icon name="speaker" size={20} /></button>
  return (
    <>
      {onExit && <><div className="bar"><ExitButton onClick={onExit} /></div><div className="page-head"><h2>Picture study</h2><p>Explore three words, then find them from memory.</p></div></>}
      <section className="picture-study" aria-label="Landscape vocabulary">
        <div className="picture-heading">
          <strong><Icon name="picture" size={18} />{onExit ? 'Mount Fuji' : 'Picture study'}</strong>
          <span>{testing ? `Word ${question + 1} of ${round.length}` : 'Select a point'}</span>
        </div>
        {testing && <div className="picture-prompt"><p ref={prompt} tabIndex={-1}>Find <strong lang="ja"><Ruby text={word.word} reading={word.reading} /></strong> in the picture.</p>{sound}</div>}
        <div className="picture-print">
          <img src={landscape} width="1120" height="747" alt="A pine tree above a winding river, with Mount Fuji in the distance." />
          {SPOTS.map((spot, i) => (
            <button type="button" key={spot.word}
              className="picture-pin" style={{ left: `${spot.x}%`, top: `${spot.y}%` }}
              aria-label={`Point ${i + 1}, ${spot.meaning}`} aria-pressed={testing ? undefined : selected === i}
              data-active={testing ? correct && i === current : selected === i}
              onClick={() => pick(i)}><span>{i + 1}</span></button>
          ))}
        </div>
        {!testing && <div className="picture-caption">
          <div className="picture-entry" aria-live="polite" aria-atomic="true">
            <span className="picture-glyph" lang="ja">{word.word}</span>
            <div className="picture-word">
              <small><span lang="ja">{word.reading}</span>{romaji && <> · {word.romaji}</>}</small>
              <strong>{word.meaning}</strong>
            </div>
          </div>
          {sound}
        </div>}
        {onExit && <div className="picture-practice">
          <p role="status">{finished ? 'You found all three words.' : correct ? `Correct! ${word.word} means ${word.meaning}.` : testing && picked !== null ? `That’s the ${SPOTS[picked].meaning}. Try another point.` : testing ? 'Select a numbered point.' : 'Select a point to see its word.'}</p>
          <button ref={action} className="primary" aria-disabled={testing && !correct}
            onClick={testing ? () => { if (correct) advance() } : begin}>{testing ? (question + 1 === round.length ? 'Finish' : 'Next word') : finished ? 'Practise again' : 'Test my recall'}</button>
        </div>}
      </section>
    </>
  )
}
