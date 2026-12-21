export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ')
}

export const tipStyle = {
  background: 'var(--surface)', border: '1px solid var(--border-2)', borderRadius: 8, fontSize: 12,
  color: 'var(--text)',
}
