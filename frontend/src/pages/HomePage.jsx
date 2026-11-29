import { useEffect, useState } from 'react';
import { Link, useNavigate } from '../lib/router';
import api from '../lib/api';
import AppNavbar from '../components/AppNavbar';
import {
  ArrowRightIcon,
  BusIcon,
  ClockIcon,
  LiveDot,
  MapPinIcon,
  RadarIcon,
  RouteIcon,
  SearchIcon,
  SeatIcon,
  ShieldIcon,
  SteeringIcon
} from '../components/UiIcons';

const roles = [
  {
    title: 'Passenger',
    label: 'Live Transit Concierge',
    summary: 'Track approaching coaches, live stop progression, and real-time seat availability in calm clarity.',
    features: ['Station-to-station search', 'Live ETA & schedule status', 'Seat occupancy meter'],
    to: '/passenger',
    icon: RadarIcon,
    accent: 'text-tide',
    iconBg: 'border-white/10 bg-white/[0.04] text-tide',
    border: 'hover:border-tide/40',
    topBar: 'from-transparent via-tide/45 to-transparent',
    ctaClass: 'group-hover:bg-[#f5f2eb] group-hover:text-[#111113]'
  },
  {
    title: 'Driver',
    label: 'Operator Cockpit',
    summary: 'Stream high-accuracy GPS telemetry, confirm station arrivals, and sync passenger count.',
    features: ['1-tap trip streaming', 'Manual stop check-in', 'Tactile seat counter'],
    to: '/driver',
    icon: SteeringIcon,
    accent: 'text-tide',
    iconBg: 'border-white/10 bg-white/[0.04] text-moss',
    border: 'hover:border-tide/40',
    topBar: 'from-transparent via-moss/45 to-transparent',
    ctaClass: 'group-hover:bg-[#f5f2eb] group-hover:text-[#111113]'
  },
  {
    title: 'Authority',
    label: 'Fleet Command Atelier',
    summary: 'Curate routes, stations, and timetables while monitoring active fleet telemetry on one radar.',
    features: ['Live fleet radar map', 'Route & timetable studio', 'Data quality & audit logs'],
    to: '/authority',
    icon: ShieldIcon,
    accent: 'text-tide',
    iconBg: 'border-white/10 bg-white/[0.04] text-ember',
    border: 'hover:border-tide/40',
    topBar: 'from-transparent via-ember/45 to-transparent',
    ctaClass: 'group-hover:bg-[#f5f2eb] group-hover:text-[#111113]'
  }
];

const quickHighlights = [
  { icon: RadarIcon, label: 'WebSocket Telemetry', detail: 'Sub-second GPS updates', color: 'text-tide' },
  { icon: ClockIcon, label: 'Haversine ETA', detail: 'Dynamic speed-based arrival', color: 'text-moss' },
  { icon: SeatIcon, label: 'Live Occupancy', detail: 'Real-time seat capacity', color: 'text-ember' },
  { icon: RouteIcon, label: 'Offline App Shell', detail: 'Cached route resilience', color: 'text-tide' }
];

export default function HomePage() {
  const navigate = useNavigate();
  const [quickQuery, setQuickQuery] = useState('');
  const [systemStatus, setSystemStatus] = useState({
    backend: 'checking',
    mongo: 'checking',
    message: 'Checking system status...'
  });

  useEffect(() => {
    let isMounted = true;

    async function loadStatus() {
      try {
        const response = await api.get('/api/health');
        if (!isMounted) {
          return;
        }

        setSystemStatus({
          backend: 'online',
          mongo: response.data.mongoStatus || 'unknown',
          message:
            response.data.mongoState === 1
              ? 'All services operational'
              : 'API online · DB disconnected'
        });
      } catch {
        if (!isMounted) {
          return;
        }

        setSystemStatus({
          backend: 'offline',
          mongo: 'unknown',
          message: 'Backend unreachable'
        });
      }
    }

    loadStatus();
    const intervalId = window.setInterval(loadStatus, 15000);

    return () => {
      isMounted = false;
      window.clearInterval(intervalId);
    };
  }, []);

  const backendOnline = systemStatus.backend === 'online';
  const mongoOnline = systemStatus.mongo === 'connected';

  function handleQuickSearch(event) {
    event.preventDefault();
    if (quickQuery.trim()) {
      navigate(`/search-results?query=${encodeURIComponent(quickQuery.trim())}`);
    } else {
      navigate('/passenger');
    }
  }

  return (
    <div className="min-h-screen bg-ink text-mist">
      <AppNavbar
        actions={
          <div className="flex flex-wrap items-center gap-2" title={systemStatus.message}>
            <LiveDot
              state={backendOnline ? 'online' : systemStatus.backend}
              label={`API ${backendOnline ? 'Online' : systemStatus.backend}`}
            />
            <LiveDot
              state={mongoOnline ? 'connected' : 'checking'}
              label={`DB ${mongoOnline ? 'Ready' : systemStatus.mongo}`}
            />
          </div>
        }
      />

      <main className="bg-grid-pattern">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
          {/* Hero + Instant Bus Finder */}
          <section className="grid items-center gap-8 lg:grid-cols-[1.15fr_0.85fr]">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-tide/30 bg-tide/10 px-3.5 py-1.5 text-xs font-semibold uppercase tracking-[0.22em] text-tide">
                <BusIcon className="h-3.5 w-3.5" />
                Unified Transit Platform
              </div>
              <h1 className="mt-4 font-display text-4xl font-bold tracking-tight text-white sm:text-5xl lg:text-6xl">
                Real-time bus tracking built for clarity and speed.
              </h1>
              <p className="mt-4 max-w-2xl text-base leading-relaxed text-slate-300 sm:text-lg">
                Track approaching buses with live Haversine ETAs, stream driver GPS telemetry, and command your entire transit network from one visual workspace.
              </p>

              {/* Quick Instant Search Bar */}
              <form
                onSubmit={handleQuickSearch}
                className="mt-7 flex flex-col gap-3 rounded-2xl border border-white/15 bg-slate-950/85 p-2.5 shadow-glow sm:flex-row sm:items-center"
              >
                <div className="relative flex flex-1 items-center">
                  <SearchIcon className="pointer-events-none absolute left-3.5 h-5 w-5 text-slate-400" />
                  <input
                    value={quickQuery}
                    onChange={(event) => setQuickQuery(event.target.value)}
                    placeholder="Quick track: enter bus number (e.g. HR47-1001) or station..."
                    aria-label="Quick search bus number or station"
                    className="w-full rounded-xl bg-transparent py-2.5 pl-11 pr-4 text-sm text-white outline-none placeholder:text-slate-400"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <button type="submit" className="btn-primary-tide w-full sm:w-auto">
                    <span>Track Bus</span>
                    <ArrowRightIcon className="h-4 w-4" />
                  </button>
                </div>
              </form>

              <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                <span className="font-medium text-slate-300">Quick routes:</span>
                {['Rewari Stand', 'Dharuhera', 'Manesar', 'Gurgaon Bus Stand'].map((stop) => (
                  <button
                    key={stop}
                    type="button"
                    onClick={() => navigate(`/search-results?query=${encodeURIComponent(stop)}`)}
                    className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-slate-300 transition hover:border-tide/40 hover:bg-tide/10 hover:text-white"
                  >
                    <MapPinIcon className="h-3 w-3 text-tide" />
                    {stop}
                  </button>
                ))}
              </div>
            </div>

            {/* Visual Telemetry Preview Card */}
            <div className="surface-card relative overflow-hidden p-6">
              <div className="flex items-center justify-between border-b border-white/10 pb-4">
                <div className="flex items-center gap-3">
                  <span className="grid h-10 w-10 place-items-center rounded-xl bg-tide/15 text-tide">
                    <RouteIcon className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-tide">
                      Live Telemetry Architecture
                    </p>
                    <p className="text-sm font-semibold text-white">{systemStatus.message}</p>
                  </div>
                </div>
                <span className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 font-mono text-xs text-slate-300">
                  Socket.io v4
                </span>
              </div>

              {/* Visual Mini Route Diagram */}
              <div className="mt-5 rounded-xl border border-white/10 bg-slate-900/70 p-4">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Origin</span>
                  <span className="inline-flex items-center gap-1.5 font-semibold text-moss">
                    <span className="h-2 w-2 rounded-full bg-moss" />
                    Active Stream
                  </span>
                  <span>Destination</span>
                </div>
                <div className="mt-3 flex items-center gap-2">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-moss bg-moss/20 text-xs font-bold text-moss">
                    A
                  </span>
                  <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                    <div className="h-full w-2/3 rounded-full bg-gradient-to-r from-moss to-tide" />
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-tide/50 bg-tide/20 px-3 py-1 text-xs font-bold text-tide">
                    <BusIcon className="h-3.5 w-3.5" />
                    ETA 8m
                  </span>
                  <div className="h-1.5 flex-1 rounded-full bg-white/10" />
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-white/20 bg-slate-800 text-xs font-bold text-slate-300">
                    B
                  </span>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3">
                {quickHighlights.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.label}
                      className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5"
                    >
                      <Icon className={`h-5 w-5 ${item.color}`} />
                      <p className="mt-2 text-xs font-semibold text-white">{item.label}</p>
                      <p className="mt-0.5 text-[11px] text-slate-400">{item.detail}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Role Cards */}
          <section aria-labelledby="role-portals-heading">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.28em] text-tide">
                  Role Workspaces
                </p>
                <h2 id="role-portals-heading" className="mt-1 font-display text-2xl font-bold text-white sm:text-3xl">
                  Select your workspace portal
                </h2>
              </div>
              <p className="text-sm text-slate-400">
                Dedicated interfaces tailored for riders, drivers, and operations managers
              </p>
            </div>

            <div className="mt-6 grid gap-6 lg:grid-cols-3">
              {roles.map((role) => {
                const Icon = role.icon;
                return (
                  <Link
                    key={role.title}
                    to={role.to}
                    className={`group surface-card relative flex flex-col justify-between overflow-hidden p-6 transition duration-200 hover:-translate-y-1 hover:bg-slate-900/90 ${role.border}`}
                  >
                    <div className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${role.topBar}`} />

                    <div>
                      <div className="flex items-center justify-between gap-3">
                        <span className={`grid h-12 w-12 place-items-center rounded-2xl border ${role.iconBg}`}>
                          <Icon className="h-6 w-6" />
                        </span>
                        <span className={`rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[11px] font-semibold uppercase tracking-wider ${role.accent}`}>
                          {role.label}
                        </span>
                      </div>

                      <h3 className="mt-5 font-display text-2xl font-bold text-white">
                        {role.title}
                      </h3>
                      <p className="mt-2 text-sm leading-relaxed text-slate-300">
                        {role.summary}
                      </p>

                      <ul className="mt-5 space-y-2 border-t border-white/10 pt-4">
                        {role.features.map((feature) => (
                          <li key={feature} className="flex items-center gap-2 text-xs text-slate-300">
                            <span className={`h-1.5 w-1.5 rounded-full bg-current ${role.accent}`} />
                            {feature}
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="mt-6 flex items-center justify-between border-t border-white/10 pt-4">
                      <span className="text-sm font-semibold text-white">
                        Launch {role.title} Portal
                      </span>
                      <span className={`grid h-8 w-8 place-items-center rounded-lg border border-white/10 bg-white/5 text-slate-200 transition ${role.ctaClass}`}>
                        <ArrowRightIcon className="h-4 w-4" />
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
