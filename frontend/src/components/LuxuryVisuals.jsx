/**
 * Bespoke Apple Natural Titanium & Luxury Hospitality SVG visuals
 * Replaces heavy descriptive text with scannable graphical illustrations & gauges.
 */

export function HeroTransitVisual({ statusLabel = 'Live', online = true }) {
  return (
    <div className="surface-card relative overflow-hidden p-5 sm:p-6">
      {/* Top subtle specular rim */}
      <div className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-[#d6c7b2]/50 to-transparent" />

      {/* Minimal top status bar */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="relative flex h-2 w-2">
            {online ? (
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#8fb9a3] opacity-60" />
            ) : null}
            <span className={`relative inline-flex h-2 w-2 rounded-full ${online ? 'bg-[#8fb9a3]' : 'bg-[#6e6e73]'}`} />
          </span>
          <span className="text-xs font-medium tracking-wide text-[#e5e5ea]">
            {statusLabel}
          </span>
        </div>
        <span className="rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-0.5 font-mono text-[10px] text-[#98989f]">
          LIVE TELEMETRY
        </span>
      </div>

      {/* Stylized Titanium Transit Radar & Corridor Artwork */}
      <div className="relative mt-4 overflow-hidden rounded-2xl border border-white/[0.07] bg-[#0e0e12]">
        <svg
          viewBox="0 0 420 220"
          fill="none"
          className="h-auto w-full"
          aria-hidden="true"
        >
          <defs>
            <radialGradient id="heroRadarGlow" cx="62%" cy="46%" r="48%">
              <stop offset="0%" stopColor="#d6c7b2" stopOpacity="0.22" />
              <stop offset="55%" stopColor="#c8a27e" stopOpacity="0.06" />
              <stop offset="100%" stopColor="#0e0e12" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="routeCurve" x1="36" y1="168" x2="378" y2="54" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#8fb9a3" />
              <stop offset="58%" stopColor="#d6c7b2" />
              <stop offset="100%" stopColor="#f5f2eb" stopOpacity="0.35" />
            </linearGradient>
          </defs>

          {/* Soft ambient glow */}
          <rect width="420" height="220" fill="url(#heroRadarGlow)" />

          {/* Subtle architectural contour arcs */}
          <circle cx="260" cy="102" r="34" stroke="#d6c7b2" strokeOpacity="0.18" strokeDasharray="3 4" />
          <circle cx="260" cy="102" r="66" stroke="#d6c7b2" strokeOpacity="0.11" />
          <circle cx="260" cy="102" r="102" stroke="#d6c7b2" strokeOpacity="0.06" />

          {/* Secondary muted city arteries */}
          <path d="M18 82 Q 125 60, 210 112 T 404 166" stroke="#ffffff" strokeOpacity="0.05" strokeWidth="1.5" />
          <path d="M40 202 Q 160 175, 255 128 T 396 28" stroke="#ffffff" strokeOpacity="0.04" strokeWidth="1.2" />

          {/* Primary Transit Corridor Path */}
          <path
            d="M 48 168 C 118 168, 134 118, 194 114 C 242 111, 252 102, 260 102 C 304 102, 326 60, 372 58"
            stroke="url(#routeCurve)"
            strokeWidth="3.2"
            strokeLinecap="round"
          />

          {/* Origin Station Node */}
          <circle cx="48" cy="168" r="6" fill="#0e0e12" stroke="#8fb9a3" strokeWidth="2.5" />
          <text x="48" y="191" textAnchor="middle" fill="#98989f" fontSize="9.5" fontFamily="Plus Jakarta Sans, sans-serif">
            Rewari
          </text>

          {/* Mid Passed Station */}
          <circle cx="156" cy="128" r="4.5" fill="#8fb9a3" />
          <text x="156" y="149" textAnchor="middle" fill="#98989f" fontSize="9" fontFamily="Plus Jakarta Sans, sans-serif">
            Dharuhera
          </text>

          {/* Live Active Bus Beacon */}
          <circle cx="260" cy="102" r="16" fill="#d6c7b2" fillOpacity="0.18" />
          <circle cx="260" cy="102" r="9.5" fill="#f5f2eb" />
          <circle cx="260" cy="102" r="3.5" fill="#111113" />

          {/* Floating ETA Pill near Bus */}
          <g transform="translate(274, 72)">
            <rect width="74" height="24" rx="12" fill="#1a1a20" stroke="#d6c7b2" strokeOpacity="0.4" />
            <circle cx="13" cy="12" r="3" fill="#8fb9a3" />
            <text x="23" y="15.5" fill="#f5f2eb" fontSize="10" fontWeight="600" fontFamily="Space Grotesk, sans-serif">
              ETA 8m
            </text>
          </g>

          {/* Terminal Station Node */}
          <circle cx="372" cy="58" r="6" fill="#0e0e12" stroke="#d6c7b2" strokeOpacity="0.65" strokeWidth="2" />
          <text x="366" y="42" textAnchor="middle" fill="#c7c7cc" fontSize="9.5" fontFamily="Plus Jakarta Sans, sans-serif">
            Gurgaon
          </text>
        </svg>
      </div>

      {/* Visual Telemetry Micro-Meters (Zero filler paragraphs) */}
      <div className="mt-4 grid grid-cols-3 gap-2.5">
        <div className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
          <div>
            <p className="text-[10px] uppercase tracking-wider text-[#98989f]">ETA</p>
            <p className="font-display text-base font-semibold text-[#f5f5f7]">8 min</p>
          </div>
          <span className="h-2 w-2 rounded-full bg-[#8fb9a3]" />
        </div>

        <div className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
          <div>
            <p className="text-[10px] uppercase tracking-wider text-[#98989f]">Seats</p>
            <p className="font-display text-base font-semibold text-[#f5f5f7]">71%</p>
          </div>
          <div
            className="occupancy-ring h-7 w-7 shrink-0"
            style={{ '--ring-color': '#d6c7b2', '--ring-percent': '71%' }}
            aria-hidden="true"
          />
        </div>

        <div className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
          <div>
            <p className="text-[10px] uppercase tracking-wider text-[#98989f]">Speed</p>
            <p className="font-display text-base font-semibold text-[#f5f5f7]">44 km/h</p>
          </div>
          <span className="h-1.5 w-6 overflow-hidden rounded-full bg-white/10">
            <span className="block h-full w-3/4 rounded-full bg-[#d6c7b2]" />
          </span>
        </div>
      </div>
    </div>
  );
}

export function RoleCardArtwork({ variant = 'passenger' }) {
  if (variant === 'driver') {
    return (
      <svg viewBox="0 0 240 88" fill="none" className="h-20 w-full" aria-hidden="true">
        {/* Stylized Minimal Cockpit Speed Arc */}
        <path
          d="M 46 72 A 48 48 0 0 1 142 72"
          stroke="#ffffff"
          strokeOpacity="0.1"
          strokeWidth="6"
          strokeLinecap="round"
        />
        <path
          d="M 46 72 A 48 48 0 0 1 124 34"
          stroke="#8fb9a3"
          strokeWidth="6"
          strokeLinecap="round"
        />
        <text x="94" y="64" textAnchor="middle" fill="#f5f5f7" fontSize="15" fontWeight="700" fontFamily="Space Grotesk, sans-serif">
          48
        </text>
        <text x="94" y="77" textAnchor="middle" fill="#98989f" fontSize="8" fontFamily="Plus Jakarta Sans, sans-serif">
          KM/H
        </text>
        {/* Tactile seat pill graphic */}
        <rect x="160" y="24" width="60" height="44" rx="12" fill="#18181d" stroke="#ffffff" strokeOpacity="0.09" />
        <rect x="170" y="38" width="40" height="5" rx="2.5" fill="#ffffff" fillOpacity="0.1" />
        <rect x="170" y="38" width="26" height="5" rx="2.5" fill="#d6c7b2" />
        <circle cx="177" cy="54" r="5" fill="#ffffff" fillOpacity="0.08" />
        <circle cx="203" cy="54" r="5" fill="#8fb9a3" fillOpacity="0.35" />
      </svg>
    );
  }

  if (variant === 'authority') {
    return (
      <svg viewBox="0 0 240 88" fill="none" className="h-20 w-full" aria-hidden="true">
        {/* Stylized Fleet Command Radar & Bars */}
        <rect x="14" y="14" width="110" height="60" rx="12" fill="#18181d" stroke="#ffffff" strokeOpacity="0.08" />
        <circle cx="52" cy="44" r="18" stroke="#c8a27e" strokeOpacity="0.28" strokeDasharray="3 3" />
        <circle cx="52" cy="44" r="5" fill="#c8a27e" />
        <circle cx="88" cy="34" r="4" fill="#8fb9a3" />
        <circle cx="96" cy="54" r="3.5" fill="#d6c7b2" />
        {/* Mini fleet bar chart */}
        <rect x="142" y="48" width="12" height="26" rx="4" fill="#ffffff" fillOpacity="0.1" />
        <rect x="160" y="32" width="12" height="42" rx="4" fill="#d6c7b2" fillOpacity="0.65" />
        <rect x="178" y="22" width="12" height="52" rx="4" fill="#8fb9a3" fillOpacity="0.75" />
        <rect x="196" y="38" width="12" height="36" rx="4" fill="#c8a27e" fillOpacity="0.7" />
      </svg>
    );
  }

  // Default: Passenger route line graphic
  return (
    <svg viewBox="0 0 240 88" fill="none" className="h-20 w-full" aria-hidden="true">
      <rect x="14" y="16" width="212" height="56" rx="14" fill="#18181d" stroke="#ffffff" strokeOpacity="0.08" />
      <path d="M 38 44 H 202" stroke="#ffffff" strokeOpacity="0.12" strokeWidth="3" strokeLinecap="round" />
      <path d="M 38 44 H 136" stroke="#d6c7b2" strokeWidth="3" strokeLinecap="round" />
      <circle cx="38" cy="44" r="5" fill="#8fb9a3" />
      <circle cx="92" cy="44" r="4" fill="#d6c7b2" />
      <circle cx="136" cy="44" r="8" fill="#d6c7b2" fillOpacity="0.22" />
      <circle cx="136" cy="44" r="4.5" fill="#f5f2eb" />
      <circle cx="202" cy="44" r="5" fill="#18181d" stroke="#98989f" strokeWidth="2" />
    </svg>
  );
}

export function SpeedGaugeArc({ speedKmph }) {
  const numericSpeed = Number.isFinite(speedKmph) ? Math.max(0, speedKmph) : 0;
  const maxSpeed = 80;
  const clamped = Math.min(numericSpeed / maxSpeed, 1);
  const arcLength = 157; // Half-circle circumference for r=50
  const dashOffset = arcLength * (1 - clamped);

  return (
    <div className="flex items-center gap-4">
      <svg viewBox="0 0 120 72" fill="none" className="h-16 w-28 shrink-0" aria-hidden="true">
        <path
          d="M 10 62 A 50 50 0 0 1 110 62"
          stroke="rgba(255,255,255,0.09)"
          strokeWidth="8"
          strokeLinecap="round"
        />
        <path
          d="M 10 62 A 50 50 0 0 1 110 62"
          stroke="#d6c7b2"
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={arcLength}
          strokeDashoffset={dashOffset}
          style={{ transition: 'stroke-dashoffset 400ms ease' }}
        />
        <text
          x="60"
          y="55"
          textAnchor="middle"
          fill="#f5f5f7"
          fontSize="18"
          fontWeight="700"
          fontFamily="Space Grotesk, sans-serif"
        >
          {Number.isFinite(speedKmph) ? speedKmph.toFixed(0) : '—'}
        </text>
        <text
          x="60"
          y="68"
          textAnchor="middle"
          fill="#98989f"
          fontSize="9"
          fontFamily="Plus Jakarta Sans, sans-serif"
        >
          KM/H
        </text>
      </svg>
      <div>
        <p className="text-[11px] font-medium uppercase tracking-wider text-[#98989f]">
          Speed
        </p>
        <p className="mt-0.5 text-xs text-[#c7c7cc]">
          {Number.isFinite(speedKmph) ? 'Live GPS' : 'Standby'}
        </p>
      </div>
    </div>
  );
}
