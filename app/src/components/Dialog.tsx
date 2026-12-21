import { type ReactNode, useLayoutEffect, useRef } from 'react'

/** Native modal focus management, Escape handling and focus return on close. */
export function Dialog({ label, onClose, children, className = '' }: {
  label: string; onClose: () => void; children: ReactNode; className?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const el = ref.current!
    const scroll = document.documentElement.style.overflow
    el.showModal()
    document.documentElement.style.overflow = 'hidden'
    return () => {
      el.close()
      document.documentElement.style.overflow = scroll
    }
  }, [])
  return (
    <dialog ref={ref} aria-label={label}
      onCancel={(e) => { e.preventDefault(); onClose() }}
      onClick={(e) => {
        if (e.target !== e.currentTarget) return
        const { left, top, right, bottom } = e.currentTarget.getBoundingClientRect()
        if (e.clientX < left || e.clientX > right || e.clientY < top || e.clientY > bottom) onClose()
      }}
      className={'terminal-dialog m-auto max-h-[90dvh] overflow-y-auto overscroll-contain rounded-xl border border-line bg-surface text-ink ' + className}>
      {children}
    </dialog>
  )
}
