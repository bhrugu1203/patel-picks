import { lazy, Suspense } from 'react'
import { HashRouter, Route, Routes } from 'react-router'
import { Shell } from './components/Shell'
import { Loading } from './components/ui'
import { DataProvider } from './components/DataProvider'
import Slate from './pages/Slate'

const Props = lazy(() => import('./pages/Props'))
const Player = lazy(() => import('./pages/Player'))
const Games = lazy(() => import('./pages/Games'))
const GamePage = lazy(() => import('./pages/Game'))
const LinesPage = lazy(() => import('./pages/Lines'))
const Parlays = lazy(() => import('./pages/Parlays'))
const RecordPage = lazy(() => import('./pages/Record'))
const Bankroll = lazy(() => import('./pages/Bankroll'))
const ModelLab = lazy(() => import('./pages/ModelLab'))
const HealthPage = lazy(() => import('./pages/Health'))
const Cards = lazy(() => import('./pages/Cards'))
const SettingsPage = lazy(() => import('./pages/Settings'))
const NotFound = lazy(() => import('./pages/NotFound'))

export default function App() {
  return (
    <HashRouter>
      <DataProvider>
        <Shell>
          <Suspense fallback={<div className="card"><Loading /></div>}>
            <Routes>
              <Route path="/" element={<Slate />} />
              <Route path="/props" element={<Props />} />
              <Route path="/player/:league/:pid" element={<Player />} />
              <Route path="/games" element={<Games />} />
              <Route path="/game/:gid" element={<GamePage />} />
              <Route path="/lines" element={<LinesPage />} />
              <Route path="/parlays" element={<Parlays />} />
              <Route path="/record" element={<RecordPage />} />
              <Route path="/bankroll" element={<Bankroll />} />
              <Route path="/lab" element={<ModelLab />} />
              <Route path="/health" element={<HealthPage />} />
              <Route path="/cards" element={<Cards />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </Shell>
      </DataProvider>
    </HashRouter>
  )
}
