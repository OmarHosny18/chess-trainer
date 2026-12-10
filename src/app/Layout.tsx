import { NavLink, Outlet } from 'react-router'
import { SettingsButton } from './SettingsDialog'
import { SettingsProvider } from './SettingsProvider'

export function Layout() {
  return (
    <SettingsProvider>
      <header className="topbar">
        <span className="brand">Chess Trainer</span>
        <nav>
          <NavLink to="/" end>
            Analysis
          </NavLink>
          <NavLink to="/games">Games</NavLink>
          <NavLink to="/openings">Openings</NavLink>
          <NavLink to="/puzzles">Puzzles</NavLink>
        </nav>
        <div className="topbar-end">
          <SettingsButton />
        </div>
      </header>
      <main className="page">
        <Outlet />
      </main>
    </SettingsProvider>
  )
}
