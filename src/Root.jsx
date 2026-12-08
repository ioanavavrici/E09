import { lazy, Suspense } from 'react'
import App from './App.jsx'
import Rover from './Rover.jsx'

const Museum = lazy(() => import('./Museum.jsx'))
const path = window.location.pathname.replace(/\/+$/, '')

export default function Root() {
  if (path === '/rover') return <Rover />
  if (path === '/museum') {
    return (
      <Suspense fallback={<main className="museum-page">Se încarcă muzeul 3D…</main>}>
        <Museum onBack={() => window.location.assign('/')} />
      </Suspense>
    )
  }
  return <App />
}
