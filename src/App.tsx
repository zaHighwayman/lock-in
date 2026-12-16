import { useLiveQuery } from 'dexie-react-hooks';
import { HashRouter, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { db } from './db/schema';
import { Component, useEffect, type ReactNode } from 'react';
import { Icon, type IconName } from './ui/icons';
import { Button, cx, Page } from './ui/kit';
import { Toaster } from './ui/toast';
import TodayPage from './pages/Today';
import TrainPage from './pages/Train';
import WorkoutPage from './pages/Workout';
import DayPage from './pages/Day';
import PlanPage from './pages/Plan';
import { autoReview } from './app/review';
import ExercisesPage from './pages/Exercises';
import EvidencePage from './pages/Evidence';
import RunsPage from './pages/Runs';
import FoodPage from './pages/Food';
import RecipePage from './pages/Recipe';
import ProgressPage from './pages/Progress';
import CoachPage from './pages/Coach';
import SettingsPage from './pages/Settings';
import ImportPage from './pages/Import';
import LoginPage from './pages/Login';
import ProfilePage from './pages/Profile';
import HealthSetupPage from './pages/HealthSetup';
import RecipeEditorPage from './pages/RecipeEditor';

const TABS: { to: string; label: string; icon: IconName }[] = [
  { to: '/', label: 'Today', icon: 'today' },
  { to: '/train', label: 'Train', icon: 'train' },
  { to: '/food', label: 'Food', icon: 'food' },
  { to: '/progress', label: 'Progress', icon: 'progress' },
  { to: '/coach', label: 'Coach', icon: 'coach' },
];

/** Follow the phone's light/dark setting unless the person picked one. */
function Theme() {
  const theme = useLiveQuery(async () => (await db.settings.get('settings'))?.theme, []);
  useEffect(() => {
    const el = document.documentElement;
    if (theme === 'light' || theme === 'dark') el.dataset.theme = theme;
    else delete el.dataset.theme;
    // the phone's status bar takes its colour from here
    const paint = () => document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', getComputedStyle(el).getPropertyValue('--bg').trim()));
    paint();
    const dark = matchMedia('(prefers-color-scheme: dark)');
    dark.addEventListener('change', paint);
    return () => dark.removeEventListener('change', paint);
  }, [theme]);
  return null;
}

/** The weekly review writes itself when the app is opened after the week is over. */
function AutoReview() {
  useEffect(() => {
    const go = () => document.visibilityState === 'visible' && void autoReview();
    const t = setTimeout(go, 4000);
    document.addEventListener('visibilitychange', go);
    return () => {
      clearTimeout(t);
      document.removeEventListener('visibilitychange', go);
    };
  }, []);
  return null;
}

/** Every screen starts at the top. */
function ScrollTop() {
  const { pathname } = useLocation();
  // braces matter: some browsers return a promise from scrollTo, and an effect must return nothing
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

/** New people fill in their profile before anything else. Reads the database on each move, never a stale value. */
function ProfileGate() {
  const { pathname } = useLocation();
  const nav = useNavigate();
  useEffect(() => {
    if (['/profile', '/login'].includes(pathname)) return;
    let here = true;
    void db.settings.get('settings').then((s) => {
      if (here && s && !s.profileDone) nav('/profile', { replace: true });
    });
    return () => {
      here = false;
    };
  }, [pathname, nav]);
  return null;
}

function TabBar() {
  const loc = useLocation();
  const ready = useLiveQuery(async () => (await db.settings.get('settings'))?.profileDone, []);
  if (!ready || loc.pathname.startsWith('/workout/') || ['/login', '/welcome'].includes(loc.pathname)) return null;
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 bg-surface safe-bottom">
      <div className="mx-auto flex max-w-xl">
        {TABS.map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            end={t.to === '/'}
            className={({ isActive }) => cx('flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 py-1.5 text-xs', isActive ? 'font-semibold text-ink' : 'text-faint')}
          >
            <Icon name={t.icon} className="h-6 w-6" />
            {t.label}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}

/** If one screen breaks, the rest of the app stays reachable. */
class Safe extends Component<{ children: ReactNode; at: string }, { broken: string | null }> {
  state = { broken: null as string | null };
  static getDerivedStateFromError = (e: unknown) => ({ broken: e instanceof Error ? e.message : String(e) });
  componentDidUpdate(prev: { at: string }) {
    if (prev.at !== this.props.at && this.state.broken) this.setState({ broken: null });
  }
  render() {
    if (!this.state.broken) return this.props.children;
    return (
      <Page title="This screen hit a problem" sub="Your data is safe. Try again, or open another tab.">
        <Button variant="primary" onClick={() => location.reload()}>
          Reload
        </Button>
        <p className="mt-4 text-sm text-faint">{this.state.broken}</p>
      </Page>
    );
  }
}
function SafeRoutes({ children }: { children: ReactNode }) {
  return <Safe at={useLocation().pathname}>{children}</Safe>;
}

export default function App() {
  return (
    <HashRouter>
      <Theme />
      <ScrollTop />
      <AutoReview />
      <ProfileGate />
      <SafeRoutes>
      <Routes>
        <Route path="/" element={<TodayPage />} />
        <Route path="/train" element={<TrainPage />} />
        <Route path="/workout/:id" element={<WorkoutPage />} />
        <Route path="/train/day/:id" element={<DayPage />} />
        <Route path="/program" element={<Navigate to="/train" replace />} />
        <Route path="/exercises" element={<ExercisesPage />} />
        <Route path="/research" element={<EvidencePage />} />
        <Route path="/runs" element={<RunsPage />} />
        <Route path="/food" element={<FoodPage />} />
        <Route path="/food/recipe/new" element={<RecipeEditorPage />} />
        <Route path="/food/recipe/:id/edit" element={<RecipeEditorPage />} />
        <Route path="/food/recipe/:id" element={<RecipePage />} />
        <Route path="/progress" element={<ProgressPage />} />
        <Route path="/coach" element={<CoachPage />} />
        <Route path="/plan" element={<PlanPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/settings/:section" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
        <Route path="/import" element={<ImportPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/health-setup" element={<HealthSetupPage />} />
      </Routes>
      </SafeRoutes>
      <TabBar />
      <Toaster />
    </HashRouter>
  );
}
