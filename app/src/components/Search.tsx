import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { useBoard, useData, useProps } from '../lib/data'
import { PROP_LEAGUES } from '../lib/markets'
import { useCompactLayout } from '../lib/media'
import { searchIndex, searchMatches, searchText } from '../lib/search'
import { cx } from '../lib/styles'
import { useNow } from '../lib/time'
import { Dialog } from './Dialog'
import { ISearch, IX } from './icons'

export function Search() {
  const compact = useCompactLayout()
  return <BoardSearch key={String(compact)} compact={compact} />
}

function BoardSearch({ compact }: { compact: boolean }) {
  const { meta } = useBoard()
  const now = useNow()
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [selected, setSelected] = useState('')
  const nav = useNavigate()
  const ref = useRef<HTMLInputElement>(null)
  const expanded = open && searchText(q).length >= 2
  // Browsing unrelated pages or opening the search box should not load every player log.
  const slate = useData(expanded ? 'slate' : null)
  const leagues = PROP_LEAGUES.filter((key) => meta?.leagues.some((l) => l.key === key && l.modeled))
  const props = useProps(expanded ? leagues : [])
  const index = useMemo(() => searchIndex(slate.data, props.data, now), [slate.data, props.data, now])
  const results = searchMatches(index, q)
  const active = Math.max(0, results.findIndex((r) => r.key === selected))
  const loading = slate.loading || props.loading

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!document.querySelector('dialog[open]') && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        if (compact) setOpen(true)
        else ref.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [compact])

  function close() {
    setQ('')
    setSelected('')
    setOpen(false)
    ref.current?.blur()
  }
  function choose(to: string) {
    close()
    nav(to)
  }

  const box = (
    <>
      <div className={cx('flex items-center gap-2 text-muted', compact ? 'border-b border-line px-3 py-2' :
        'rounded-md border border-line bg-surface px-2.5 text-[12.5px] focus-within:border-brand')}>
        <ISearch width={compact ? 18 : 14} height={compact ? 18 : 14} />
        <input ref={ref} role="combobox" aria-label="Search players and teams" aria-controls={expanded ? 'search-results' : undefined}
          aria-expanded={expanded} aria-autocomplete="list" autoComplete="off" autoCorrect="off" enterKeyHint="search"
          aria-activedescendant={expanded && results.length ? 'search-option-' + active : undefined}
          value={q} onChange={(e) => { setQ(e.target.value); setSelected(''); setOpen(true) }} onFocus={() => setOpen(true)}
          onBlur={() => { if (!compact) setOpen(false) }} placeholder="Search players, teams"
          className="h-8 min-w-0 flex-1 bg-transparent text-ink outline-none placeholder:text-muted max-md:text-base"
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return
            if (e.key === 'Escape') { e.preventDefault(); close(); return }
            if (!results.length || !expanded) return
            if (e.key === 'Enter') { e.preventDefault(); choose(results[active].to) }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              const next = (active + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length
              setSelected(results[next].key)
              document.getElementById('search-option-' + next)?.scrollIntoView({ block: 'nearest' })
            }
          }} />
        {compact ? <button className="btn h-9 w-9 p-0" aria-label="Close search" onClick={close}><IX /></button> :
          <kbd className="rounded border border-line-2 px-1 text-[10.5px]">{/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl K'}</kbd>}
      </div>
      {expanded ? (
        <div id="search-results" role="listbox" aria-label="Matching players and games" aria-busy={loading}
          className={cx('overflow-y-auto overscroll-contain', compact ? 'max-h-[52dvh]' :
            'card absolute right-0 top-10 z-30 max-h-[65dvh] w-[360px]')}>
          {results.map((r, i) => (
            <div key={r.key} id={'search-option-' + i} role="option" aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()} onClick={() => choose(r.to)}
              className="grid w-full cursor-pointer gap-0.5 px-3.5 py-2.5 text-left hover:bg-surface-3 aria-selected:bg-surface-3">
              <span className="truncate text-[13px] font-medium">{r.label}</span>
              <span className="truncate text-[11.5px] text-muted">{r.sub}</span>
            </div>
          ))}
          {!results.length && <div role="option" aria-disabled="true" className="p-3 text-[13px] text-muted">
            {loading ? 'Searching the board…' : slate.error || props.error ? 'Some results are unavailable.' : 'No matches on this board'}
          </div>}
        </div>
      ) : compact && <p className="px-4 py-5 text-[13px] text-muted">Type at least two letters to find a player or team.</p>}
    </>
  )

  return compact ? (
    <>
      <button className="btn ml-auto h-8 w-8 p-0" aria-label="Search players and teams"
        aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}><ISearch /></button>
      {open && <Dialog label="Search the board" onClose={close} className="mt-[8dvh] w-[min(94vw,460px)]">{box}</Dialog>}
    </>
  ) : <div className="relative ml-auto w-[300px]">{box}</div>
}
