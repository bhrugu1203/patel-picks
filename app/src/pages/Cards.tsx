import { toBlob } from 'html-to-image'
import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { Card, CardHead, Empty, ErrorNote, Field, Loading, PageHead, Segmented } from '../components/ui'
import { bookAbbr, bookName, eligiblePick } from '../lib/markets'
import { useNow } from '../lib/time'
import { useBoard, useData } from '../lib/data'
import { dayLabel, fmtOdds, LEAGUE_NAME, longDate, pct, signedPct, timeET, todayET, units } from '../lib/format'
import type { Pick, RecordData } from '../lib/types'

type Size = 'square' | 'story'
type Kind = 'pick' | 'top' | 'record'
const DIM: Record<Size, [number, number]> = { square: [1080, 1080], story: [1080, 1920] }

export default function Cards() {
  const slate = useData('slate')
  const record = useData('record')
  const [sp, setSp] = useSearchParams()
  const [size, setSize] = useState<Size>('square')
  const [kind, setKind] = useState<Kind>(sp.get('pick') ? 'pick' : 'top')
  const { meta } = useBoard()
  const [attempt, setAttempt] = useState(0)
  const ref = useRef<HTMLDivElement>(null)
  const now = useNow()
  const today = todayET(new Date(now))
  const picks = useMemo(() => (slate.data?.picks ?? []).filter((p) => eligiblePick(p, now)), [slate.data, now])
  const pick = kind === 'pick' && sp.has('pick') ? picks.find((p) => p.id === sp.get('pick')) : picks[0]
  const top = picks.filter((p) => p.day === today).slice(0, 5)
  const available = kind === 'top' ? top.length > 0 : kind === 'pick' ? !!pick : !!record.data
  const [w, h] = DIM[size]

  const source = kind === 'record' ? record : slate
  const selection = [meta?.generated, today, kind, size, attempt, kind === 'top' ? top.map((p) => p.id).join(',') : kind === 'pick' ? pick?.id : ''].join('|')
  // A retry can return the same timestamp. A → B → A may also revisit a revoked URL.
  const key = useMemo(() => ({ selection, file: source.data }), [selection, source.data])
  const [render, setRender] = useState<{ key: typeof key; url?: string }>()
  const png = render?.key === key ? render.url : undefined
  const filename = `patel-picks-${kind}-${size}-${today}.png`

  // Render the actual file in advance. The save link is a direct user gesture on mobile too.
  useEffect(() => {
    const target = ref.current
    if (!target || !available) return
    let active = true
    let url: string | undefined
    async function prepare(canvas: HTMLDivElement) {
      try {
        await document.fonts.ready
        if (!active) return
        const blob = await toBlob(canvas, { width: w, height: h, pixelRatio: 1, preferredFontFormat: 'woff2' })
        if (!active) return
        if (!blob || !blob.size || blob.type !== 'image/png') throw new Error('Missing PNG')
        url = URL.createObjectURL(blob)
        const image = new Image()
        image.src = url
        await image.decode()
        if (image.naturalWidth !== w || image.naturalHeight !== h) throw new Error('Unexpected dimensions')
        if (active) setRender({ key, url })
      } catch {
        if (active) setRender({ key })
      }
    }
    const timer = setTimeout(() => prepare(target), 100)
    return () => {
      active = false
      clearTimeout(timer)
      if (url) URL.revokeObjectURL(url)
    }
  }, [available, key, w, h])

  return (
    <>
      <PageHead title="Pick Cards" sub="Shareable images for Instagram posts and stories. Every card carries the 21+ and 1-800-GAMBLER notice." />
        <div className="grid items-start gap-3 lg:grid-cols-[340px_minmax(0,1fr)] [&>*]:min-w-0">
          <Card>
            <CardHead title="Card" />
            <fieldset className="grid min-w-0 gap-3 p-4 [&>*]:min-w-0">
              <div className="grid gap-1"><span className="text-xs text-muted">Type</span><Segmented value={kind} onChange={setKind} options={[{ value: 'pick', label: 'Single pick' }, { value: 'top', label: top.length ? 'Top ' + top.length : 'Today' }, { value: 'record', label: 'Record' }]} /></div>
              <div className="grid gap-1"><span className="text-xs text-muted">Size</span><Segmented value={size} onChange={setSize} options={[{ value: 'square', label: 'Post 1080²' }, { value: 'story', label: 'Story 1080×1920' }]} /></div>
              {kind === 'pick' && (
                <Field label="Pick">
                  <select aria-label="Pick" className="input min-w-0 max-w-full" value={pick?.id ?? ''} onChange={(e) => setSp({ pick: e.target.value }, { replace: true })}>
                    {!pick && <option value="">Select a current pick</option>}
                    {picks.map((p) => <option key={p.id} value={p.id}>{p.player} {p.side} {p.line} {p.label} ({signedPct(p.ev)})</option>)}
                  </select>
                </Field>
              )}
              {png && available ? <a className="btn btn-primary" href={png} download={filename}>Download PNG</a> :
                render?.key === key && available ? (
                  <div role="alert" className="grid gap-2 text-xs text-muted">
                    Couldn’t create this PNG. Check your connection and try again.
                    <button className="btn" onClick={() => setAttempt((n) => n + 1)}>Retry rendering</button>
                  </div>
                ) : <button className="btn" disabled>{available ? 'Rendering PNG…' : 'Download PNG'}</button>}
              <p className="text-[11.5px] text-muted">Pick cards use upcoming lines within the 6% EV cap. Records include losses.</p>
            </fieldset>
          </Card>
          <Card>
            <CardHead title="Preview" sub={`${w}×${h}`} />
            <div className="min-w-0 overflow-hidden p-4">
              {source.error ? <ErrorNote error={source.error} /> : source.loading ? <Loading /> :
                !available ? <Empty title={kind === 'pick' && sp.has('pick') ? 'This pick is no longer available.' : 'No qualifying picks to share.'}>
                  Choose another pick or switch to the record card.
                </Empty> : (
                  <ScaledPreview w={w} h={h}>
                    <div ref={ref} aria-hidden={!!png} style={{ width: w, height: h, display: png ? 'none' : undefined }}>
                      <ShareCard kind={kind} size={size} pick={pick} top={top} record={record.data} />
                    </div>
                    {png && <img src={png} width={w} height={h} alt={`${kind === 'record' ? 'Best-bet record' : kind === 'top' ? 'Top picks' : pick?.player} · ${w} by ${h} PNG preview`} />}
                  </ScaledPreview>
                )}
            </div>
          </Card>
        </div>
    </>
  )
}

// Scale only the preview wrapper. PNG export always targets the unscaled canvas.
function ScaledPreview({ w, h, children }: { w: number; h: number; children: ReactNode }) {
  const viewport = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(viewport.current!)
    return () => observer.disconnect()
  }, [])
  const scale = Math.min(width / w, 460 / w, 640 / h)
  return (
    <div ref={viewport} className="w-full">
      <div className="mx-auto overflow-hidden" style={{ width: w * scale, height: h * scale }}>
        <div style={{ transform: `scale(${scale})`, transformOrigin: 'top left', width: w, height: h }}>{children}</div>
      </div>
    </div>
  )
}

const C = { bg: '#09090B', panel: '#121215', line: 'rgba(255,255,255,.08)', text: '#f3f4f6', muted: '#8b929c', brand: '#d4d4d8', pos: '#10B981', neg: '#ef4444' }

function ShareCard({ kind, size, pick, top, record }: { kind: Kind; size: Size; pick?: Pick; top: Pick[]; record?: RecordData }) {
  const story = size === 'story'
  return (
    <div style={{
      width: '100%', height: '100%', background: C.bg, fontVariantNumeric: 'tabular-nums', lineHeight: 1.25,
      color: C.text, fontFamily: '"Inter Variable", Inter, system-ui, sans-serif', padding: story ? '120px 80px' : 72,
      display: 'flex', flexDirection: 'column', gap: story ? 56 : 40, boxSizing: 'border-box',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
        <div style={{ width: 64, height: 64, borderRadius: 16, background: C.panel, display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: 26 }}>PP</div>
        <div>
          <div style={{ fontWeight: 700, fontSize: 30, letterSpacing: '-0.02em' }}>Patel Picks</div>
          <div style={{ color: C.muted, fontSize: 22 }}>{longDate(todayET())}</div>
        </div>
      </div>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 32 }}>
        {kind === 'pick' && pick && <SinglePick p={pick} story={story} />}
        {kind === 'top' && <TopList picks={top} story={story} />}
        {kind === 'record' && record && <RecordBody r={record} story={story} />}
      </div>
      <div style={{ borderTop: `1px solid ${C.line}`, paddingTop: 24, color: C.muted, fontSize: 20, display: 'flex', justifyContent: 'space-between' }}>
        <span>Analysis only · 21+ · PA only</span>
        <span>Gambling problem? 1-800-GAMBLER</span>
      </div>
    </div>
  )
}

function SinglePick({ p, story }: { p: Pick; story: boolean }) {
  const stats: [string, string][] = [['Model', pct(p.p)], ['Market', pct(p.p_nv)], ['EV', signedPct(p.ev)], ['Grade', p.grade]]
  return (
    <>
      <div style={{ color: C.brand, fontSize: 26, fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase' }}>{LEAGUE_NAME[p.league]} · {dayLabel(p.day)} {timeET(p.start)} ET</div>
      <div style={{ fontSize: story ? 96 : 84, fontWeight: 750, letterSpacing: '-0.035em', lineHeight: 1 }}>{p.player}</div>
      <div style={{ fontSize: story ? 56 : 50, fontWeight: 600, letterSpacing: '-0.02em' }}>
        {p.side === 'over' ? 'Over' : 'Under'} {p.line} {p.label} <span style={{ color: C.muted, fontWeight: 500 }}>{fmtOdds(p.price)} {bookName(p.book)}</span>
      </div>
      <div style={{ color: C.muted, fontSize: 26 }}>{p.team} vs {p.opp}</div>
      <div style={{ display: 'grid', gridTemplateColumns: story ? '1fr 1fr' : 'repeat(4,1fr)', gap: 16, marginTop: 12 }}>
        {stats.map(([k, v]) => (
          <div key={k} style={{ background: C.panel, border: `1px solid ${C.line}`, borderRadius: 20, padding: '24px 28px' }}>
            <div style={{ color: C.muted, fontSize: 22 }}>{k}</div>
            <div style={{ fontSize: 44, fontWeight: 700, color: k === 'EV' ? C.pos : C.text, fontFamily: '"JetBrains Mono Variable", monospace' }}>{v}</div>
          </div>
        ))}
      </div>
      {p.why.pro[0] && <div style={{ fontSize: 26, color: C.text, opacity: 0.85 }}>• {p.why.pro[0]}</div>}
    </>
  )
}

function TopList({ picks, story }: { picks: Pick[]; story: boolean }) {
  return (
    <>
      <div style={{ fontSize: story ? 68 : 60, fontWeight: 750, letterSpacing: '-0.035em' }}>Today’s model estimates</div>
      <div style={{ display: 'grid', gap: story ? 20 : 14 }}>
        {picks.map((p, i) => (
          <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 24, background: C.panel, border: `1px solid ${C.line}`, borderRadius: 18, padding: story ? '28px 30px' : '18px 26px' }}>
            <div style={{ fontSize: 30, color: C.muted, width: 30, fontWeight: 700 }}>{i + 1}</div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 32, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.player}</div>
              <div style={{ fontSize: 23, color: C.muted }}>{p.side === 'over' ? 'Over' : 'Under'} {p.line} {p.label} · {fmtOdds(p.price)} {bookAbbr(p.book)}</div>
            </div>
            <div style={{ fontSize: 34, fontWeight: 700, color: C.pos, fontFamily: '"JetBrains Mono Variable", monospace' }}>{signedPct(p.ev)}</div>
          </div>
        ))}
      </div>
    </>
  )
}

function RecordBody({ r, story }: { r: RecordData; story: boolean }) {
  const o = r.overall
  const cells: [string, string, string?][] = [
    ['Record', `${o.wins ?? 0}–${o.losses ?? 0}`], ['Units', units(o.units), (o.units ?? 0) >= 0 ? C.pos : C.neg],
    ['ROI', pct(o.roi), (o.roi ?? 0) >= 0 ? C.pos : C.neg], ['Beat the close', pct(o.clv_beat, 0)],
  ]
  return (
    <>
      <div style={{ fontSize: story ? 68 : 60, fontWeight: 750, letterSpacing: '-0.035em' }}>Best-bet record</div>
      <div style={{ color: C.muted, fontSize: 26 }}>Every best bet, 1 unit each, graded from box scores. Wins and losses.</div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18 }}>
        {cells.map(([k, v, c]) => (
          <div key={k} style={{ background: C.panel, border: `1px solid ${C.line}`, borderRadius: 20, padding: '30px 32px' }}>
            <div style={{ color: C.muted, fontSize: 24 }}>{k}</div>
            <div style={{ fontSize: 64, fontWeight: 700, color: c ?? C.text, fontFamily: '"JetBrains Mono Variable", monospace' }}>{v}</div>
          </div>
        ))}
      </div>
    </>
  )
}
