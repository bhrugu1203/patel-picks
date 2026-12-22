// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { StrictMode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DataProvider } from '../components/DataProvider'
import { ErrorNote } from '../components/ui'
import { requestFile, useBoard, useData, useProps } from './data'

const generated = '2026-12-21T02:00:00Z'
const response = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }))
const meta = () => response({ generated, leagues: [] })
const slate = () => response({ generated, games: [], picks: [], likely: [], game_edges: [] })
const props = (league: string) => response({ league, games: [], players: [] })

function Sample() {
  const file = useData('slate')
  const board = useBoard()
  if (file.error) return <ErrorNote error={file.error} />
  return <><span>{file.loading ? 'Loading' : file.data?.generated}</span><span>{board.error}</span></>
}
function Leagues({ names }: { names: string[] }) {
  const files = useProps(names)
  return <>{files.error && <ErrorNote error={files.error} />}<span>{files.loading ? 'Loading' : files.data.map((x) => x.league).join(',')}</span></>
}

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('static file loader', () => {
  it('shares metadata and file requests across strict mode and multiple consumers', async () => {
    const fetcher = vi.fn().mockImplementationOnce(meta).mockImplementationOnce(slate)
    vi.stubGlobal('fetch', fetcher)
    render(<StrictMode><DataProvider><Sample /><Sample /></DataProvider></StrictMode>)
    expect(await screen.findAllByText(generated)).toHaveLength(2)
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('exits loading after HTTP failure and recovers on Retry', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementationOnce(() => response({}, 503)).mockImplementationOnce(meta).mockImplementationOnce(slate))
    render(<DataProvider><Sample /></DataProvider>)
    expect((await screen.findByRole('alert')).textContent).toContain('503')
    expect(screen.queryByText('Loading')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByText(generated)).toBeTruthy()
  })

  it('keeps a previously loaded board on failed metadata refresh', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementationOnce(meta).mockImplementationOnce(slate).mockImplementationOnce(() => response({}, 502)))
    render(<DataProvider><Sample /></DataProvider>)
    await screen.findByText(generated)
    fireEvent(window, new Event('online'))
    await screen.findByText('HTTP 502')
    expect(screen.getByText(generated)).toBeTruthy()
  })

  it('does not show data under the wrong league after changing filters or a late response', async () => {
    let finish!: (r: Response) => void
    const pending = new Promise<Response>((resolve) => { finish = resolve })
    const fetcher = vi.fn().mockImplementationOnce(meta).mockImplementationOnce(() => props('nba'))
      .mockReturnValueOnce(pending).mockImplementationOnce(() => props('mlb'))
    vi.stubGlobal('fetch', fetcher)
    const tree = (name: string) => <DataProvider><Leagues names={[name]} /></DataProvider>
    const { rerender } = render(tree('nba'))
    await screen.findByText('nba')
    rerender(tree('nfl'))
    expect(screen.queryByText('nba')).toBeNull()
    expect(screen.getByText('Loading')).toBeTruthy()
    rerender(tree('mlb'))
    await screen.findByText('mlb')
    await act(async () => finish(await props('nfl')))
    expect(screen.getByText('mlb')).toBeTruthy()
  })

  it('retains successful leagues and identifies a failed file, even if the publication has not changed', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementationOnce(meta).mockImplementationOnce(() => props('nba'))
      .mockImplementationOnce(() => response({}, 404)).mockImplementationOnce(meta)
      .mockImplementationOnce(() => props('nba')).mockImplementationOnce(() => props('nfl')))
    render(<DataProvider><Leagues names={['nba', 'nfl']} /></DataProvider>)
    await screen.findByText('nba')
    expect(screen.getByRole('alert').textContent).toContain('NFL')
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await screen.findByText('nba,nfl')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('rejects wrong and incomplete files, including mismatched versions', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementationOnce(() => response({ generated: 'bad' }))
      .mockImplementationOnce(() => props('nfl')).mockImplementationOnce(slate))
    await expect(requestFile('meta')).rejects.toThrow('Incomplete')
    await expect(requestFile('props/nba')).rejects.toThrow('Incomplete')
    await expect(requestFile('slate', 'older')).rejects.toThrow('update in progress')
  })

  it('prevents invalid league paths from leaving the browser', async () => {
    const fetcher = vi.fn()
    vi.stubGlobal('fetch', fetcher)
    await expect(requestFile('props/../../bad')).rejects.toThrow('Unsupported')
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('cancels a hanging request and reports a timeout', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', vi.fn((_: string, { signal }: { signal: AbortSignal }) =>
      new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('Aborted'))))))
    const finished = expect(requestFile('meta')).rejects.toThrow('timed out')
    await vi.advanceTimersByTimeAsync(15000)
    await finished
  })

  it('picks up a newly published version while the tab is open', async () => {
    const next = '2026-12-21T02:30:00Z'
    vi.stubGlobal('fetch', vi.fn().mockImplementationOnce(meta).mockImplementationOnce(slate)
      .mockImplementationOnce(() => response({ generated: next, leagues: [] }))
      .mockImplementationOnce(() => response({ generated: next, games: [], picks: [], likely: [], game_edges: [] })))
    render(<DataProvider><Sample /></DataProvider>)
    await screen.findByText(generated)
    fireEvent(document, new Event('visibilitychange'))
    await waitFor(() => expect(screen.getByText(next)).toBeTruthy())
  })
})
