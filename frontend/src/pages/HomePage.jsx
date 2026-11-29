import { useEffect, useState } from 'react';
import { Link, useNavigate } from '../lib/router';
import api from '../lib/api';
import AppNavbar from '../components/AppNavbar';
import { HeroTransitVisual, RoleCardArtwork } from '../components/LuxuryVisuals';
import {
  ArrowRightIcon,
  LiveDot,
  MapPinIcon,
  RadarIcon,
  SearchIcon,
  ShieldIcon,
  SteeringIcon
} from '../components/UiIcons';

const roles = [
  {
    title: 'Passenger',
    variant: 'passenger',
    tags: ['Live ETA', 'Seats', 'Map'],
    to: '/passenger',
    icon: RadarIcon,
    accent: 'text-tide'
  },
  {
    title: 'Driver',
    variant: 'driver',
    tags: ['GPS Stream', 'Check-In', 'Counter'],
    to: '/driver',
    icon: SteeringIcon,
    accent: 'text-moss'
  },
  {
    title: 'Authority',
    variant: 'authority',
    tags: ['Fleet Radar', 'Routes', 'Audit'],
    to: '/authority',
    icon: ShieldIcon,
    accent: 'text-ember'
  }
];

export default function HomePage() {
  const navigate = useNavigate();
  const [quickQuery, setQuickQuery] = useState('');
  const [systemStatus, setSystemStatus] = useState({
    backend: 'checking',
    mongo: 'checking',
    message: 'Checking...'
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
          message: response.data.mongoState === 1 ? 'Systems Ready' : 'DB Offline'
        });
      } catch {
        if (!isMounted) {
          return;
        }

        setSystemStatus({
          backend: 'offline',
          mongo: 'unknown',
          message: 'API Offline'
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
        <div className="mx-auto grid max-w-7xl gap-12 px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
          {/* Minimal Apple-Style Hero + Visual Radar Artwork */}
          <section className="grid items-center gap-10 lg:grid-cols-[1.08fr_0.92fr]">
            <div>
              <h1 className="font-display text-4xl font-semibold tracking-tight text-[#f5f5f7] sm:text-6xl lg:text-[3.75rem] lg:leading-[1.08]">
                Live Transit.
                <span className="block text-[#d6c7b2]">Effortless Clarity.</span>
              </h1>

              {/* Instant Bus & Station Finder */}
              <form
                onSubmit={handleQuickSearch}
                className="mt-8 flex flex-col gap-2.5 rounded-2xl border border-white/[0.1] bg-[#141418]/90 p-2 shadow-glow backdrop-blur-xl sm:flex-row sm:items-center"
              >
                <div className="relative flex flex-1 items-center">
                  <SearchIcon className="pointer-events-none absolute left-3.5 h-4 w-4 text-[#98989f]" />
                  <input
                    value={quickQuery}
                    onChange={(event) => setQuickQuery(event.target.value)}
                    placeholder="Bus number or station (e.g. HR47-1001)"
                    aria-label="Quick search bus number or station"
                    className="w-full rounded-xl bg-transparent py-2.5 pl-10 pr-4 text-sm text-[#f5f5f7] outline-none placeholder:text-[#6e6e73]"
                  />
                </div>
                <button type="submit" className="btn-primary-tide w-full shrink-0 sm:w-auto">
                  <span>Track</span>
                  <ArrowRightIcon className="h-4 w-4" />
                </button>
              </form>

              {/* Minimal Station Chips */}
              <div className="mt-4 flex flex-wrap items-center gap-2">
                {['Rewari Stand', 'Dharuhera', 'Manesar', 'Gurgaon Bus Stand'].map((stop) => (
                  <button
                    key={stop}
                    type="button"
                    onClick={() => navigate(`/search-results?query=${encodeURIComponent(stop)}`)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-3 py-1.5 text-xs text-[#c7c7cc] transition hover:border-[#d6c7b2]/40 hover:bg-[#d6c7b2]/10 hover:text-[#f5f5f7]"
                  >
                    <MapPinIcon className="h-3 w-3 text-tide" />
                    {stop}
                  </button>
                ))}
              </div>
            </div>

            {/* Bespoke Visual Transit Radar Showcase */}
            <HeroTransitVisual
              statusLabel={systemStatus.message}
              online={backendOnline && mongoOnline}
            />
          </section>

          {/* Visual Role Workspace Cards (Minimal Text, Visual Artwork First) */}
          <section aria-label="Role Workspaces">
            <div className="grid gap-6 lg:grid-cols-3">
              {roles.map((role) => {
                const Icon = role.icon;
                return (
                  <Link
                    key={role.title}
                    to={role.to}
                    className="group surface-card-interactive relative flex flex-col justify-between overflow-hidden p-5"
                  >
                    <div className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-tide/45 to-transparent" />

                    {/* Bespoke SVG Mini-Illustration */}
                    <div className="rounded-xl border border-white/[0.05] bg-[#0e0e12]/70 p-2 transition group-hover:border-tide/25">
                      <RoleCardArtwork variant={role.variant} />
                    </div>

                    {/* Minimal Title + Icon + Tags + Arrow */}
                    <div className="mt-5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <span className={`grid h-10 w-10 place-items-center rounded-xl border border-white/[0.08] bg-white/[0.04] ${role.accent}`}>
                          <Icon className="h-5 w-5" />
                        </span>
                        <div>
                          <h2 className="font-display text-xl font-semibold text-[#f5f5f7]">
                            {role.title}
                          </h2>
                          <div className="mt-1 flex flex-wrap gap-1.5">
                            {role.tags.map((tag) => (
                              <span
                                key={tag}
                                className="rounded-md bg-white/[0.05] px-2 py-0.5 text-[10px] font-medium text-[#98989f]"
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>

                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-white/[0.08] bg-white/[0.04] text-[#c7c7cc] transition group-hover:bg-[#f5f2eb] group-hover:text-[#111113]">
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
