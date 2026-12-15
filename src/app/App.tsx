import { useEffect } from 'react';
import { RouterProvider, createHashRouter } from 'react-router';
import { accountSyncer, startAccountSync } from '../data/accounts';
import { startSync, syncer } from '../data/sync';
import { requestPersistentStorage } from '../device/device';
import { GameScreen } from '../ui/game/GameScreen';
import { HomeScreen } from '../ui/screens/HomeScreen';
import { MoreScreen } from '../ui/screens/MoreScreen';
import { CompareScreen } from '../ui/screens/CompareScreen';
import { ProfileScreen } from '../ui/screens/ProfileScreen';
import { PeopleScreen } from '../ui/screens/PeopleScreen';
import { PlayersScreen } from '../ui/screens/PlayersScreen';
import { DashboardScreen } from '../ui/screens/DashboardScreen';
import { HeatmapScreen } from '../ui/screens/HeatmapScreen';
import { RecordsScreen } from '../ui/screens/RecordsScreen';
import { HistoryScreen } from '../ui/history/HistoryScreen';
import { MatchReport } from '../ui/history/MatchReport';
import { Placeholder } from '../ui/screens/Placeholder';
import { KillerSetup } from '../ui/practice/KillerSetup';
import { PracticeHub } from '../ui/practice/PracticeHub';
import { PracticeSetup } from '../ui/practice/PracticeSetup';
import { PlayHub } from '../ui/screens/PlayHub';
import { SetupScreen } from '../ui/screens/SetupScreen';
import { RemoteRoom } from '../ui/remote/RemoteRoom';
import { RemoteScreen } from '../ui/remote/RemoteScreen';
import { ErrorBoundary, RouteError, UnhandledErrors } from './ErrorBoundary';
import { Layout } from './Layout';
import { UpdatePrompt } from './UpdatePrompt';
import { useDisplayPrefs, useTheme } from './useTheme';

// Hash URLs (#/play) so deep links work on GitHub Pages without a 404 workaround.
const router = createHashRouter([
  {
    path: '/',
    element: <Layout />,
    errorElement: <RouteError />,
    children: [
      { index: true, element: <HomeScreen /> },
      { path: 'play', element: <PlayHub /> },
      { path: 'play/x01', element: <SetupScreen key="x01" kind="x01" /> },
      { path: 'play/cricket', element: <SetupScreen key="cricket" kind="cricket" /> },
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
      { path: 'more', element: <MoreScreen /> },
      { path: 'more/people', element: <PeopleScreen /> },
      { path: 'more/players', element: <PlayersScreen /> },
      { path: 'more/players/:id', element: <ProfileScreen /> },
    ],
  },
  { path: '/game/:id', element: <GameScreen />, errorElement: <RouteError /> },
  { path: '*', element: <Placeholder title="Not found" text="That page doesn't exist." /> },
]);

export function App() {
  useTheme();
  useDisplayPrefs();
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
      <UpdatePrompt />
      <UnhandledErrors />
    </>
  );
}
