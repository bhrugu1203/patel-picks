import { toPng } from 'html-to-image'
import { useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { Card, CardHead, Empty, Field, Loading, PageHead, Segmented } from '../components/ui'
import { useData } from '../lib/data'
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
  const [busy, setBusy] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const today = todayET()
  const picks = useMemo(() => (slate.data?.picks ?? []).filter((p) => p.day != null && p.day >= today && p.price != null), [slate.data, today])
  const pick = picks.find((p) => p.id === sp.get('pick')) ?? picks[0]
  const [w, h] = DIM[size]
  const scale = Math.min(460 / w, 640 / h)

  const download = async () => {
    if (!ref.current) return
    setBusy(true)
    try {
      const url = await toPng(ref.current, { width: w, height: h, pixelRatio: 1, cacheBust: true })
      const a = document.createElement('a')
      a.href = url
      a.download = `patel-picks-${kind}-${size}-${today}.png`
      a.click()
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHead title="Pick Cards" sub="Shareable images for Instagram posts and stories. Every card carries the 21+ and 1-800-GAMBLER notice." />
      {slate.loading || record.loading ? <div className="card"><Loading /></div> : (
        <div className="grid items-start gap-3 lg:grid-cols-[340px_minmax(0,1fr)] [&>*]:min-w-0">
          <Card>
            <CardHead title="Card" />
            <div className="grid gap-3 p-4">
              <Field label="Type"><Segmented value={kind} onChange={setKind} options={[{ value: 'pick', label: 'Single pick' }, { value: 'top', label: 'Top 5' }, { value: 'record', label: 'Record' }]} /></Field>
              <Field label="Size"><Segmented value={size} onChange={setSize} options={[{ value: 'square', label: 'Post 1080²' }, { value: 'story', label: 'Story 1080×1920' }]} /></Field>
              {kind === 'pick' && (
                <Field label="Pick">
                  <select className="input" value={pick?.id ?? ''} onChange={(e) => setSp({ pick: e.target.value }, { replace: true })}>
                    {picks.slice(0, 60).map((p) => <option key={p.id} value={p.id}>{p.player} {p.side} {p.line} {p.label} ({signedPct(p.ev)})</option>)}
                  </select>
                </Field>
              )}
              <button className="btn btn-primary" onClick={download} disabled={busy || (kind !== 'record' && !pick)}>{busy ? 'Rendering…' : 'Download PNG'}</button>
              <p className="text-[11.5px] text-muted">Record cards always show the real live numbers, including losses.</p>
            </div>
          </Card>
          <Card>
            <CardHead title="Preview" sub={`${w}×${h}`} />
            <div className="grid place-items-center overflow-hidden p-4">
              {kind !== 'record' && !pick ? <Empty title="No upcoming priced picks to share." /> : (
                <div style={{ width: w * scale, height: h * scale }}>
                  <div style={{ transform: `scale(${scale})`, transformOrigin: 'top left', width: w, height: h }}>
                    <div ref={ref} style={{ width: w, height: h }}>
                      <ShareCard kind={kind} size={size} pick={pick} top={picks.slice(0, 5)} record={record.data} />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </Card>
        </div>
      )}
    </>
  )
}

const C = { bg: '#0a0b0d', panel: '#14161a', line: '#262a31', text: '#f3f4f6', muted: '#8b929c', brand: '#5b8cff', pos: '#22c55e', neg: '#ef4444' }

function ShareCard({ kind, size, pick, top, record }: { kind: Kind; size: Size; pick?: Pick; top: Pick[]; record?: RecordData }) {
  const story = size === 'story'
  return (
    <div style={{
      width: '100%', height: '100%', background: `radial-gradient(1200px 800px at 85% -10%, rgba(91,140,255,.22), transparent 60%), ${C.bg}`,
      color: C.text, fontFamily: '"Inter Variable", Inter, system-ui, sans-serif', padding: story ? '120px 80px' : 72,
      display: 'flex', flexDirection: 'column', gap: story ? 56 : 40, boxSizing: 'border-box',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
        <div style={{ width: 64, height: 64, borderRadius: 16, background: 'linear-gradient(135deg,#5b8cff,#8b5cf6)', display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: 26 }}>PP</div>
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
        <span>Analysis, not advice · 21+ · PA only</span>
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
        {p.side === 'over' ? 'Over' : 'Under'} {p.line} {p.label} <span style={{ color: C.muted, fontWeight: 500 }}>{fmtOdds(p.price)} {p.book}</span>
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
      <div style={{ fontSize: story ? 80 : 68, fontWeight: 750, letterSpacing: '-0.035em' }}>Top edges today</div>
      <div style={{ display: 'grid', gap: story ? 20 : 14 }}>
        {picks.map((p, i) => (
          <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 24, background: C.panel, border: `1px solid ${C.line}`, borderRadius: 18, padding: story ? '28px 30px' : '18px 26px' }}>
            <div style={{ fontSize: 30, color: C.muted, width: 30, fontWeight: 700 }}>{i + 1}</div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 32, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.player}</div>
              <div style={{ fontSize: 23, color: C.muted }}>{p.side === 'over' ? 'Over' : 'Under'} {p.line} {p.label} · {fmtOdds(p.price)}</div>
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
    ['Record', `${o.wins}–${o.losses}`], ['Units', units(o.units), (o.units ?? 0) >= 0 ? C.pos : C.neg],
    ['ROI', pct(o.roi), (o.roi ?? 0) >= 0 ? C.pos : C.neg], ['Beat the close', pct(o.clv_beat, 0)],
  ]
  return (
    <>
      <div style={{ fontSize: story ? 80 : 68, fontWeight: 750, letterSpacing: '-0.035em' }}>Season record</div>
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
