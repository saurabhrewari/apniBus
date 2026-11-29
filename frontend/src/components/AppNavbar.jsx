import { Link, useLocation } from '../lib/router';
import { BusIcon, LiveDot, RadarIcon, ShieldIcon, SteeringIcon } from './UiIcons';

const navLinks = [
  { to: '/passenger', label: 'Passenger', icon: RadarIcon, accent: 'text-tide' },
  { to: '/driver', label: 'Driver', icon: SteeringIcon, accent: 'text-moss' },
  { to: '/authority', label: 'Authority', icon: ShieldIcon, accent: 'text-ember' }
];

export default function AppNavbar({
  roleLabel,
  roleAccent = 'text-tide',
  connectionState,
  connectionLabel,
  actions
}) {
  const location = useLocation();

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-ink/80 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3">
          <Link
            to="/"
            className="group flex items-center gap-3 rounded-xl py-1 pr-2 transition"
          >
            <span className="grid h-10 w-10 place-items-center rounded-xl border border-tide/30 bg-gradient-to-br from-tide/25 via-sky-500/10 to-ember/20 text-tide shadow-sm transition group-hover:border-tide/60">
              <BusIcon className="h-5 w-5" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-display text-lg font-bold tracking-tight text-white">
                  ApniBus
                </span>
                <span className="hidden rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-300 sm:inline-block">
                  Live Transit
                </span>
              </div>
              {roleLabel ? (
                <p className={`text-[11px] font-semibold uppercase tracking-[0.2em] ${roleAccent}`}>
                  {roleLabel}
                </p>
              ) : (
                <p className="text-[11px] text-slate-400">
                  Real-time Fleet &amp; Route Intelligence
                </p>
              )}
            </div>
          </Link>
        </div>

        <nav aria-label="Role workspaces" className="hidden items-center gap-1 rounded-xl border border-white/10 bg-slate-950/80 p-1 md:flex">
          {navLinks.map((item) => {
            const Icon = item.icon;
            const isActive =
              location.pathname === item.to ||
              (item.to === '/passenger' &&
                (location.pathname === '/search-results' || location.pathname === '/live-status')) ||
              (item.to === '/authority' && location.pathname.startsWith('/authority'));

            return (
              <Link
                key={item.to}
                to={item.to}
                aria-current={isActive ? 'page' : undefined}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                  isActive
                    ? 'bg-white/12 text-white shadow-sm'
                    : 'text-slate-400 hover:bg-white/5 hover:text-slate-200'
                }`}
              >
                <Icon className={`h-4 w-4 ${isActive ? item.accent : 'text-slate-400'}`} />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex flex-wrap items-center gap-2">
          {connectionState ? (
            <LiveDot
              state={connectionState}
              label={connectionLabel || `Live ${connectionState}`}
            />
          ) : null}
          {actions}
        </div>
      </div>

      {/* Mobile Role Switcher Bar */}
      <nav
        aria-label="Mobile role workspaces"
        className="flex items-center justify-around border-t border-white/10 bg-slate-950/90 px-2 py-1.5 md:hidden"
      >
        {navLinks.map((item) => {
          const Icon = item.icon;
          const isActive =
            location.pathname === item.to ||
            (item.to === '/passenger' &&
              (location.pathname === '/search-results' || location.pathname === '/live-status')) ||
            (item.to === '/authority' && location.pathname.startsWith('/authority'));

          return (
            <Link
              key={item.to}
              to={item.to}
              aria-current={isActive ? 'page' : undefined}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                isActive
                  ? 'bg-white/12 text-white'
                  : 'text-slate-400 hover:bg-white/5 hover:text-slate-200'
              }`}
            >
              <Icon className={`h-3.5 w-3.5 ${isActive ? item.accent : 'text-slate-400'}`} />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
