import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from '../lib/router';
import { LiveDot, RadarIcon, ShieldIcon, SteeringIcon } from './UiIcons';
import InstallAppButton from './InstallAppButton';

const navLinks = [
  { to: '/passenger', label: 'Passenger', icon: RadarIcon, accent: 'text-tide' },
  { to: '/driver', label: 'Driver', icon: SteeringIcon, accent: 'text-moss' },
  { to: '/authority', label: 'Authority', icon: ShieldIcon, accent: 'text-ember' }
];

function BrandJewelEmblem({ pulseCount }) {
  return (
    <span className="logo-jewel-shell relative grid h-11 w-11 place-items-center rounded-[13px] border border-[#d6c7b2]/35 bg-gradient-to-b from-[#232329] via-[#17171c] to-[#101014] text-[#f5f2eb] shadow-md">
      {/* Subtle inner champagne ring */}
      <span className="pointer-events-none absolute inset-[2px] rounded-[10px] border border-white/[0.07]" />

      {/* Interactive ripple on hover / click */}
      <span
        key={pulseCount}
        className="pointer-events-none absolute inset-0 rounded-[13px] border border-[#d6c7b2]/50 opacity-0 group-hover:animate-ping"
        style={{ animationDuration: '1.8s' }}
      />

      {/* Custom Precision Transit Crest SVG */}
      <svg
        viewBox="0 0 28 28"
        fill="none"
        className="h-6 w-6 transition-transform duration-300 group-hover:scale-110"
        aria-hidden="true"
      >
        {/* Outer precision orbit */}
        <circle
          cx="14"
          cy="14"
          r="11"
          stroke="url(#champagneGrad)"
          strokeWidth="1.2"
          strokeDasharray="3 2.5"
          className="origin-center transition-transform duration-700 group-hover:rotate-45"
        />
        {/* Sleek luxury coach silhouette */}
        <rect
          x="7.5"
          y="7"
          width="13"
          height="11.5"
          rx="3"
          stroke="#f5f2eb"
          strokeWidth="1.5"
        />
        <path d="M7.5 13h13" stroke="#d6c7b2" strokeWidth="1.3" />
        <path d="M11 9.6h6" stroke="#d6c7b2" strokeWidth="1.3" strokeLinecap="round" />
        <circle cx="10.3" cy="15.8" r="1" fill="#d6c7b2" />
        <circle cx="17.7" cy="15.8" r="1" fill="#d6c7b2" />
        <path
          d="M9.5 18.5v2M18.5 18.5v2"
          stroke="#f5f2eb"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <defs>
          <linearGradient id="champagneGrad" x1="3" y1="3" x2="25" y2="25" gradientUnits="userSpaceOnUse">
            <stop stopColor="#f5f2eb" />
            <stop offset="0.5" stopColor="#d6c7b2" />
            <stop offset="1" stopColor="#8fb9a3" />
          </linearGradient>
        </defs>
      </svg>
    </span>
  );
}

export default function AppNavbar({
  roleLabel,
  roleAccent = 'text-tide',
  connectionState,
  connectionLabel,
  actions
}) {
  const location = useLocation();
  const logoRef = useRef(null);
  const [pulseCount, setPulseCount] = useState(0);
  const [velocityActive, setVelocityActive] = useState(false);

  // Mouse-roll velocity-aware ambient champagne spotlight
  useEffect(() => {
    const root = document.documentElement;
    let lastX = window.innerWidth * 0.5;
    let lastY = window.innerHeight * 0.35;
    let lastTime = performance.now();
    let calmTimeoutId = null;

    function handlePointerMove(event) {
      const now = performance.now();
      const dt = Math.max(now - lastTime, 8);
      const dx = event.clientX - lastX;
      const dy = event.clientY - lastY;
      const distance = Math.hypot(dx, dy);
      // Speed in px per ms
      const speed = distance / dt;

      lastX = event.clientX;
      lastY = event.clientY;
      lastTime = now;

      const xPercent = (event.clientX / Math.max(window.innerWidth, 1)) * 100;
      const yPercent = (event.clientY / Math.max(window.innerHeight, 1)) * 100;

      root.style.setProperty('--mouse-x', `${xPercent.toFixed(2)}%`);
      root.style.setProperty('--mouse-y', `${yPercent.toFixed(2)}%`);

      // When user rolls the mouse quickly, smoothly expand the champagne silk spotlight
      const boost = Math.min(speed * 65, 160);
      const innerPx = Math.round(90 + boost * 0.85);
      const outerPx = Math.round(320 + boost * 1.75);
      const opacity = Math.min(0.45 + speed * 0.18, 0.92);

      root.style.setProperty('--inner-size', `${innerPx}px`);
      root.style.setProperty('--outer-size', `${outerPx}px`);
      root.style.setProperty('--velocity-opacity', opacity.toFixed(2));

      if (speed > 1.6) {
        setVelocityActive(true);
      }

      if (calmTimeoutId) {
        window.clearTimeout(calmTimeoutId);
      }
      calmTimeoutId = window.setTimeout(() => {
        root.style.setProperty('--inner-size', '90px');
        root.style.setProperty('--outer-size', '320px');
        root.style.setProperty('--velocity-opacity', '0.45');
        setVelocityActive(false);
      }, 240);
    }

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      if (calmTimeoutId) {
        window.clearTimeout(calmTimeoutId);
      }
    };
  }, []);

  function handleLogoPointerMove(event) {
    const el = logoRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const relX = (event.clientX - rect.left) / Math.max(rect.width, 1) - 0.5;
    const relY = (event.clientY - rect.top) / Math.max(rect.height, 1) - 0.5;
    const angle = Math.round((Math.atan2(relY, relX) * 180) / Math.PI + 180);

    el.style.setProperty('--logo-tilt-x', `${(relX * 16).toFixed(1)}deg`);
    el.style.setProperty('--logo-tilt-y', `${(-relY * 16).toFixed(1)}deg`);
    el.style.setProperty('--logo-angle', `${angle}deg`);
  }

  function handleLogoPointerLeave() {
    const el = logoRef.current;
    if (!el) return;
    el.style.setProperty('--logo-tilt-x', '0deg');
    el.style.setProperty('--logo-tilt-y', '0deg');
  }

  return (
    <>
      {/* Non-intrusive Velocity-Aware Champagne Silk Spotlight Layer */}
      <div className="ambient-reveal-layer" aria-hidden="true" />

      <header className="sticky top-0 z-40 border-b border-white/[0.07] bg-[#0b0b0e]/80 backdrop-blur-2xl">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <Link
              ref={logoRef}
              to="/"
              onPointerMove={handleLogoPointerMove}
              onPointerLeave={handleLogoPointerLeave}
              onClick={() => setPulseCount((c) => c + 1)}
              className="group flex items-center gap-3.5 rounded-2xl py-1 pr-2.5 transition"
            >
              <BrandJewelEmblem pulseCount={pulseCount} />

              <div>
                <div className="flex items-center gap-2">
                  <span className="font-display text-lg font-semibold tracking-tight text-[#f5f5f7] transition group-hover:text-[#d6c7b2]">
                    ApniBus
                  </span>
                  <span
                    className={`hidden items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.16em] transition sm:inline-flex ${
                      velocityActive
                        ? 'border-[#d6c7b2]/50 bg-[#d6c7b2]/15 text-[#f5f2eb]'
                        : 'border-white/[0.08] bg-white/[0.03] text-[#98989f]'
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full transition ${
                        velocityActive ? 'bg-[#d6c7b2] scale-125' : 'bg-[#8fb9a3]'
                      }`}
                    />
                    Atelier Transit
                  </span>
                </div>
                {roleLabel ? (
                  <p className={`text-[11px] font-medium uppercase tracking-[0.18em] ${roleAccent}`}>
                    {roleLabel}
                  </p>
                ) : (
                  <p className="text-[11px] text-[#98989f]">
                    Precision Fleet &amp; Route Concierge
                  </p>
                )}
              </div>
            </Link>
          </div>

          <nav
            aria-label="Role workspaces"
            className="hidden items-center gap-1 rounded-2xl border border-white/[0.08] bg-[#141418]/90 p-1 md:flex"
          >
            {navLinks.map((item) => {
              const Icon = item.icon;
              const isActive =
                location.pathname === item.to ||
                (item.to === '/passenger' &&
                  (location.pathname === '/search-results' ||
                    location.pathname === '/live-status')) ||
                (item.to === '/authority' && location.pathname.startsWith('/authority'));

              return (
                <Link
                  key={item.to}
                  to={item.to}
                  aria-current={isActive ? 'page' : undefined}
                  className={`inline-flex items-center gap-2 rounded-xl px-4 py-1.5 text-xs font-medium transition ${
                    isActive
                      ? 'bg-[#f5f2eb] text-[#111113] shadow-sm'
                      : 'text-[#98989f] hover:bg-white/[0.05] hover:text-[#f5f5f7]'
                  }`}
                >
                  <Icon className={`h-3.5 w-3.5 ${isActive ? 'text-[#111113]' : item.accent}`} />
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex flex-wrap items-center gap-2">
            <InstallAppButton />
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
          className="flex items-center justify-around border-t border-white/[0.06] bg-[#101013]/95 px-2 py-1.5 md:hidden"
        >
          {navLinks.map((item) => {
            const Icon = item.icon;
            const isActive =
              location.pathname === item.to ||
              (item.to === '/passenger' &&
                (location.pathname === '/search-results' ||
                  location.pathname === '/live-status')) ||
              (item.to === '/authority' && location.pathname.startsWith('/authority'));

            return (
              <Link
                key={item.to}
                to={item.to}
                aria-current={isActive ? 'page' : undefined}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-medium transition ${
                  isActive
                    ? 'bg-[#f5f2eb] text-[#111113]'
                    : 'text-[#98989f] hover:bg-white/[0.05] hover:text-[#f5f5f7]'
                }`}
              >
                <Icon className={`h-3.5 w-3.5 ${isActive ? 'text-[#111113]' : item.accent}`} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </header>
    </>
  );
}
