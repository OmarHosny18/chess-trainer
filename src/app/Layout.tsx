import { Link, NavLink, Outlet } from 'react-router'
import { OfflineChip, UpdateBar } from './PwaUi'
import { SettingsButton } from './SettingsDialog'
import { SettingsProvider } from './SettingsProvider'

export function Layout() {
  return (
    <SettingsProvider>
      <header className="topbar">
        <Link to="/" className="brand" aria-label="Chess Trainer — home">
          Chess Trainer
        </Link>
        <nav>
          <NavLink to="/" end>
            Home
          </NavLink>
          <NavLink to="/analysis">Analysis</NavLink>
          <NavLink to="/games">Games</NavLink>
          <NavLink to="/openings">Openings</NavLink>
          <NavLink to="/puzzles">Puzzles</NavLink>
          <NavLink to="/mistakes">My mistakes</NavLink>
          <NavLink to="/blunder-check">Blunder check</NavLink>
        </nav>
        <div className="topbar-end">
          <OfflineChip />
          <SettingsButton />
        </div>
      </header>
      <UpdateBar />
      <main className="page">
        <Outlet />
      </main>
    </SettingsProvider>
  )
}
