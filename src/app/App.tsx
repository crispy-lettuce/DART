import { useEffect } from 'react';
import { Navigate, RouterProvider, createHashRouter } from 'react-router';
import { accountSyncer, startAccountSync } from '../data/accounts';
import { startSync, syncer } from '../data/sync';
import { requestPersistentStorage } from '../device/device';
import { GameScreen } from '../ui/game/GameScreen';
import { HomeScreen } from '../ui/screens/HomeScreen';
import { MoreScreen } from '../ui/screens/MoreScreen';
import { CompareScreen } from '../ui/screens/CompareScreen';
import { ProfileScreen } from '../ui/screens/ProfileScreen';
import { PeopleScreen } from '../ui/screens/PeopleScreen';
import { DashboardScreen } from '../ui/screens/DashboardScreen';
import { HeatmapScreen } from '../ui/screens/HeatmapScreen';
import { RecordsScreen } from '../ui/screens/RecordsScreen';
import { HistoryScreen } from '../ui/history/HistoryScreen';
import { MatchReport } from '../ui/history/MatchReport';
import { Placeholder } from '../ui/screens/Placeholder';
import { KillerSetup } from '../ui/practice/KillerSetup';
import { PracticeHub } from '../ui/practice/PracticeHub';
import { PracticeSetup } from '../ui/practice/PracticeSetup';
import { SetupScreen } from '../ui/screens/SetupScreen';
import { RemoteRoom } from '../ui/remote/RemoteRoom';
import { RemoteScreen } from '../ui/remote/RemoteScreen';
import { ErrorBoundary, RouteError, UnhandledErrors } from './ErrorBoundary';
import { Layout } from './Layout';
import { UpdatePrompt, useUpdatedNote } from './UpdatePrompt';
import { startPageTrail } from '../ui/help/report';
import { ToastHost } from '../ui/components/Toast';
import { useDisplayPrefs, useTheme } from './useTheme';

// Hash URLs (#/play) so deep links work on GitHub Pages without a 404 workaround.
const router = createHashRouter([
  {
    path: '/',
    element: <Layout />,
    errorElement: <RouteError />,
    children: [
      { index: true, element: <HomeScreen /> },
      { path: 'play', element: <SetupScreen /> },
      { path: 'play/killer', element: <KillerSetup /> },
      { path: 'play/practice', element: <PracticeHub /> },
      { path: 'play/practice/:game', element: <PracticeSetup /> },
      { path: 'remote', element: <RemoteScreen /> },
      { path: 'remote/:code', element: <RemoteRoom /> },
      { path: 'stats', element: <DashboardScreen /> },
      { path: 'stats/matches', element: <HistoryScreen /> },
      { path: 'stats/records', element: <RecordsScreen /> },
      { path: 'stats/heatmap', element: <HeatmapScreen /> },
      { path: 'stats/compare', element: <CompareScreen /> },
      { path: 'stats/:id', element: <MatchReport /> },
      { path: 'more', element: <Navigate to="/more/players" replace /> },
      { path: 'more/people', element: <PeopleScreen /> },
      { path: 'more/:tab', element: <MoreScreen /> },
      { path: 'more/players/:id', element: <ProfileScreen /> },
    ],
  },
  { path: '/game/:id', element: <GameScreen />, errorElement: <RouteError /> },
  { path: '*', element: <Placeholder title="Not found" text="That page doesn't exist." /> },
]);

export function App() {
  useTheme();
  useDisplayPrefs();
  useUpdatedNote();
  useEffect(() => startPageTrail(), []);
  useEffect(() => {
    void requestPersistentStorage();
  }, []);
  useEffect(() => startSync(syncer), []);
  useEffect(() => startAccountSync(accountSyncer), []);
  return (
    <>
      <ErrorBoundary>
        <RouterProvider router={router} />
      </ErrorBoundary>
      <ToastHost />
      <UpdatePrompt />
      <UnhandledErrors />
    </>
  );
}
