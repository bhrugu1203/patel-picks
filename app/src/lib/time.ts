import { useEffect, useState } from 'react'
import { todayET } from './format'

/** Update on the minute, including after a laptop wakes up or the tab regains focus. */
export function useNow() {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    let timer: number
    function tick() {
      const time = Date.now()
      setNow(time)
      window.clearTimeout(timer)
      timer = window.setTimeout(tick, 60000 - time % 60000)
    }
    tick()
    window.addEventListener('focus', tick)
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('focus', tick)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [])
  return now
}

export function useToday() {
  return todayET(new Date(useNow()))
}

export function weekStart(day: string) {
  const d = new Date(day + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7))
  return d.toISOString().slice(0, 10)
}
