// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toBlob } from 'html-to-image'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DataProvider } from '../components/DataProvider'
import { todayET } from '../lib/format'
import Cards from './Cards'

vi.mock('html-to-image', () => ({ toBlob: vi.fn() }))
const makeBlob = vi.mocked(toBlob)
const day = todayET()
const generated = '2026-12-21T02:00:00Z'
const sample = {
  player: 'Example Player', id: '1', day, start: '2090-12-21T23:00:00Z', league: 'nba',
  team: 'Home', opp: 'Away', book: 'DraftKings', label: 'Points', line: 20.5,
  grade: 'A', price: -120, ev: 0.0575, p: 0.5768, p_nv: 0.5101, side: 'under', why: { pro: [], con: [] },
}
const revoke = vi.fn()
const png = () => new Blob(['PNG'], { type: 'image/png' })

function mount(path = '/cards') {
  render(<MemoryRouter initialEntries={[path]}><DataProvider><Cards /></DataProvider></MemoryRouter>)
  return userEvent.setup()
}
const download = () => screen.findByRole('link', { name: 'Download PNG' })

beforeEach(() => {
  const slate = { generated, games: [], picks: [sample, { ...sample, id: 'bad', ev: 0.1 }], likely: [], game_edges: [] }
  const record = { overall: { wins: 1, losses: 2, units: -1.2 }, plays: {}, by_day: [], recent: [] }
  vi.stubGlobal('fetch', async (url: string) =>
    Response.json(url.includes('meta.json') ? { generated, leagues: [] } : url.includes('slate.json') ? slate : record))
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  Object.defineProperty(document, 'fonts', { value: { ready: Promise.resolve() }, configurable: true })
  let i = 0
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL() { return 'blob:test-' + ++i }
    static revokeObjectURL = revoke
  })
  vi.stubGlobal('Image', class {
    naturalWidth = 1080
    naturalHeight = makeBlob.mock.calls.at(-1)?.[1]?.height
    async decode() {}
  })
  makeBlob.mockResolvedValue(png())
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

describe('shareable PNG rendering', () => {
  it('serves only the decoded preview, with the correct dimensions, filename and notice', async () => {
    const user = mount()
    const post = await download()
    expect(post.getAttribute('download')).toBe('patel-picks-top-square-' + day + '.png')
    expect(screen.getByRole('img').getAttribute('src')).toBe(post.getAttribute('href'))
    const [target, options] = makeBlob.mock.calls[0]
    expect(target.textContent).toContain('21+')
    expect(target.textContent).toContain('1-800-GAMBLER')
    expect(target.textContent).toContain('+5.8%')
    expect(target.textContent).not.toContain('+10.0%')
    expect(options).toMatchObject({ width: 1080, height: 1080, pixelRatio: 1 })
    await user.click(screen.getByRole('button', { name: /Story/ }))
    expect(screen.queryByRole('link', { name: 'Download PNG' })).toBeNull()
    expect((await download()).getAttribute('download')).toContain('top-story')
    expect(makeBlob.mock.calls.at(-1)?.[1]).toMatchObject({ width: 1080, height: 1920 })
    expect(revoke).toHaveBeenCalledWith('blob:test-1')
  })

  it('does not resurrect a revoked preview after quickly switching back', async () => {
    const user = mount()
    const url = (await download()).getAttribute('href')
    await user.click(screen.getByRole('button', { name: 'Record' }))
    await user.click(screen.getByRole('button', { name: 'Top 1' }))
    expect((await download()).getAttribute('href')).not.toBe(url)
    expect(revoke).toHaveBeenCalledWith(url)
  })

  it('does not replace a stale link with an unrelated pick', async () => {
    mount('/cards?pick=bad')
    expect(await screen.findByText('This pick is no longer available.')).toBeTruthy()
    expect(makeBlob).not.toHaveBeenCalled()
    expect(screen.queryByRole('link', { name: 'Download PNG' })).toBeNull()
  })

  it('recovers from an empty export and includes losses in the record', async () => {
    makeBlob.mockResolvedValueOnce(null)
    const user = mount()
    await user.click(screen.getByRole('button', { name: 'Record' }))
    const retry = await screen.findByRole('button', { name: 'Retry rendering' })
    expect(screen.queryByRole('link', { name: 'Download PNG' })).toBeNull()
    await user.click(retry)
    expect((await download()).getAttribute('download')).toContain('record-square')
    expect(makeBlob.mock.calls.at(-1)?.[0].textContent).toContain('−1.2u')
  })
})
