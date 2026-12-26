import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { AppVersion } from '../settings/AppVersion'

describe('AppVersion', () => {
  it('names the day and the commit, and links to that code', () => {
    const commit = 'ea5b9a2'.padEnd(40, '0')
    render(<AppVersion date="2026.12.26" commit={commit} />)
    const link = screen.getByRole('link', { name: 'バージョン 2026.12.26（ea5b9a2）' })
    expect(link.getAttribute('href')).toBe(`https://github.com/indiepj/kagero-notes/tree/${commit}`)
  })

  it('shows nothing where the version is not known', () => {
    const { container } = render(<AppVersion date="" commit="" />)
    expect(container.innerHTML).toBe('')
  })
})
