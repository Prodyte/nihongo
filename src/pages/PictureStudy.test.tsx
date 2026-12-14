// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it } from 'vitest'
import { PictureStudy } from './PictureStudy'

afterEach(cleanup)

it('explores a word, then asks for all three in a recall round and allows a retry', async () => {
  const user = userEvent.setup()
  render(<PictureStudy onExit={() => {}} />)
  const river = screen.getByRole('button', { name: 'Point 2, river' })
  await user.click(river)
  expect(river.getAttribute('aria-pressed')).toBe('true')
  expect(screen.getByText('river', { selector: 'strong' })).toBeTruthy()
  await user.click(screen.getByRole('button', { name: 'Test my recall' }))
  const seen = new Set<string>()
  for (let i = 0; i < 3; i++) {
    const word = document.querySelector('.picture-prompt strong')!.textContent!.slice(0, 1)
    seen.add(word)
    const names: Record<string, string> = { 山: 'Point 1, mountain', 木: 'Point 3, tree', 川: 'Point 2, river' }
    const button = screen.getByRole('button', { name: i === 2 ? 'Finish' : 'Next word' })
    await user.click(screen.getByRole('button', { name: names[word === '山' ? '川' : '山'] }))
    expect(screen.getByRole('status').textContent).toContain('Try another point.')
    await user.click(button)
    expect(document.querySelector('.picture-prompt strong')!.textContent!.slice(0, 1)).toBe(word)
    await user.click(screen.getByRole('button', { name: names[word] }))
    await user.click(button)
  }
  expect(seen.size).toBe(3)
  expect(screen.getByRole('status').textContent).toBe('You found all three words.')
  await user.click(screen.getByRole('button', { name: 'Practise again' }))
  expect(screen.getByText('Word 1 of 3')).toBeTruthy()
})
