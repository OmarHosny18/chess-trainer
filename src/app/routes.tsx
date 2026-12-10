import { createBrowserRouter } from 'react-router'
import { Layout } from './Layout'

/** Each page is its own chunk, loaded on first visit (keeps the first load small). */
export const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { index: true, lazy: () => import('../pages/Home').then((m) => ({ Component: m.Home })) },
      { path: 'analysis', lazy: () => import('../pages/Analysis').then((m) => ({ Component: m.Analysis })) },
      { path: 'mistakes', lazy: () => import('../pages/Mistakes').then((m) => ({ Component: m.Mistakes })) },
      { path: 'blunder-check', lazy: () => import('../pages/BlunderCheck').then((m) => ({ Component: m.BlunderCheck })) },
      { path: 'games', lazy: () => import('../pages/Games').then((m) => ({ Component: m.Games })) },
      { path: 'puzzles', lazy: () => import('../pages/Puzzles').then((m) => ({ Component: m.Puzzles })) },
      { path: 'openings', lazy: () => import('../pages/Openings').then((m) => ({ Component: m.Openings })) },
      { path: 'openings/:courseId', lazy: () => import('../pages/Course').then((m) => ({ Component: m.Course })) },
      { path: 'openings/:courseId/train', lazy: () => import('../pages/OpeningTrainer').then((m) => ({ Component: m.OpeningTrainerPage })) },
    ],
  },
])
