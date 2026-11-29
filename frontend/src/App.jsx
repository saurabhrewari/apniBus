import { lazy, Suspense } from 'react';
import { Link, matchPath, RouteParamsProvider, useLocation } from './lib/router';
import AppNavbar from './components/AppNavbar';
import { AlertIcon, ArrowRightIcon, BusIcon, RadarIcon, ShieldIcon, SteeringIcon } from './components/UiIcons';

const HomePage = lazy(() => import('./pages/HomePage'));
const DriverPage = lazy(() => import('./pages/DriverPage'));
const PassengerPage = lazy(() => import('./pages/PassengerPage'));
const SearchResultsPage = lazy(() => import('./pages/SearchResultsPage'));
const LiveStatusPage = lazy(() => import('./pages/LiveStatusPage'));
const AuthorityPage = lazy(() => import('./pages/AuthorityPage'));
const AuthorityBusStatusPage = lazy(() => import('./pages/AuthorityBusStatusPage'));

const routes = [
  { path: '/', element: <HomePage /> },
  { path: '/driver', element: <DriverPage /> },
  { path: '/passenger', element: <PassengerPage /> },
  { path: '/search-results', element: <SearchResultsPage /> },
  { path: '/live-status', element: <LiveStatusPage /> },
  { path: '/authority', element: <AuthorityPage /> },
  { path: '/authority/bus/:busNumber', element: <AuthorityBusStatusPage /> }
];

function PageLoader() {
  return (
    <main className="bg-grid-pattern grid min-h-screen place-items-center bg-ink px-4 text-mist">
      <div className="surface-card flex items-center gap-3.5 px-6 py-4 text-sm font-medium text-slate-200">
        <span className="relative flex h-3 w-3">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-tide opacity-75" />
          <span className="relative inline-flex h-3 w-3 rounded-full bg-tide" />
        </span>
        <span>Loading ApniBus Workspace...</span>
      </div>
    </main>
  );
}

function NotFoundPage({ pathname }) {
  return (
    <div className="min-h-screen bg-ink text-mist">
      <AppNavbar roleLabel="404 Page Not Found" roleAccent="text-rose-400" />
      <main className="bg-grid-pattern mx-auto grid min-h-[calc(100vh-4.5rem)] max-w-2xl content-center px-4 py-12">
        <section className="surface-card relative overflow-hidden p-8 text-center">
          <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-rose-500 via-ember to-tide" />
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl border border-rose-400/30 bg-rose-500/10 text-rose-300">
            <AlertIcon className="h-7 w-7" />
          </span>
          <p className="mt-4 text-xs font-semibold uppercase tracking-[0.28em] text-rose-300">
            Error 404 · Route Not Found
          </p>
          <h1 className="mt-2 font-display text-3xl font-bold text-white sm:text-4xl">
            This transit stop doesn&rsquo;t exist
          </h1>
          <p className="mx-auto mt-3 max-w-md text-sm text-slate-400">
            No workspace matched <code className="rounded bg-white/10 px-2 py-0.5 text-slate-200">{pathname}</code>. Choose one of the active portals below to continue.
          </p>

          <div className="mt-7 grid gap-3 sm:grid-cols-3">
            <Link to="/passenger" className="btn-secondary justify-center text-xs">
              <RadarIcon className="h-4 w-4 text-tide" />
              <span>Passenger</span>
            </Link>
            <Link to="/driver" className="btn-secondary justify-center text-xs">
              <SteeringIcon className="h-4 w-4 text-moss" />
              <span>Driver</span>
            </Link>
            <Link to="/authority" className="btn-secondary justify-center text-xs">
              <ShieldIcon className="h-4 w-4 text-ember" />
              <span>Authority</span>
            </Link>
          </div>

          <div className="mt-6 border-t border-white/10 pt-5">
            <Link to="/" className="btn-primary-tide text-xs">
              <BusIcon className="h-4 w-4" />
              <span>Return to Role Gateway</span>
              <ArrowRightIcon className="h-4 w-4" />
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}

export default function App() {
  const location = useLocation();
  const matchedRoute = routes
    .map((route) => ({ route, match: matchPath(route.path, location.pathname) }))
    .find((item) => item.match);

  if (!matchedRoute) {
    return <NotFoundPage pathname={location.pathname} />;
  }

  return (
    <Suspense fallback={<PageLoader />}>
      <RouteParamsProvider params={matchedRoute.match.params}>
        {matchedRoute.route.element}
      </RouteParamsProvider>
    </Suspense>
  );
}
