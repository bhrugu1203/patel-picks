import { Component, type ReactNode } from 'react'
import { Link } from 'react-router'

/** An interrupted deploy or a failed lazy import should leave navigation and settings usable. */
export class PageBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="card p-6" role="alert">
        <h1 className="text-[18px] font-semibold">This page couldn’t open</h1>
        <p className="mt-1 text-[13px] text-muted">Reload to get the latest files. Your saved settings and log will stay in this browser.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button className="btn btn-primary" onClick={() => window.location.reload()}>Reload page</button>
          <Link className="btn" to="/">Market board</Link>
          <Link className="btn" to="/settings?section=limits">Break and limits</Link>
        </div>
      </div>
    )
  }
}
