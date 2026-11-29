import { useState } from 'react';
import { Link, useNavigate } from '../lib/router';
import api from '../lib/api';
import { RECENT_BUSES_KEY, readJson } from '../lib/bus';
import AppNavbar from '../components/AppNavbar';
import {
  ArrowRightIcon,
  BusIcon,
  ClockIcon,
  MapPinIcon,
  RadarIcon,
  RouteIcon,
  SearchIcon,
  SwapIcon
} from '../components/UiIcons';

const popularRoutes = [
  { from: 'Rewari Stand', to: 'Gurgaon Bus Stand' },
  { from: 'Rewari Stand', to: 'Dharuhera' },
  { from: 'Dharuhera', to: 'Manesar' }
];

export default function PassengerPage() {
  const navigate = useNavigate();
  const [busNumber, setBusNumber] = useState('');
  const [fromStop, setFromStop] = useState('');
  const [toStop, setToStop] = useState('');
  const [nearbyStops, setNearbyStops] = useState([]);
  const [nearbyStatus, setNearbyStatus] = useState('');
  const [isLocating, setIsLocating] = useState(false);
  const [recentBuses] = useState(() => readJson(RECENT_BUSES_KEY, []));

  function submitBusSearch(event) {
    event.preventDefault();
    if (busNumber.trim()) {
      navigate(`/search-results?query=${encodeURIComponent(busNumber.trim())}`);
    }
  }

  function submitRouteSearch(event) {
    event.preventDefault();
    const params = new URLSearchParams();
    if (fromStop.trim()) {
      params.set('from', fromStop.trim());
    }
    if (toStop.trim()) {
      params.set('to', toStop.trim());
    }

    if ([...params.keys()].length > 0) {
      navigate(`/search-results?${params.toString()}`);
    }
  }

  function swapStations() {
    setFromStop(toStop);
    setToStop(fromStop);
  }

  function loadNearbyStops() {
    if (!navigator.geolocation) {
      setNearbyStatus('GPS unavailable.');
      return;
    }

    setIsLocating(true);
    setNearbyStatus('Scanning GPS...');
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        try {
          const response = await api.get('/api/search/nearby-stops', {
            params: {
              latitude: position.coords.latitude,
              longitude: position.coords.longitude
            }
          });
          const found = response.data.results || [];
          setNearbyStops(found);
          setNearbyStatus(found.length === 0 ? 'No nearby stations found.' : '');
        } catch (error) {
          console.error(error);
          setNearbyStatus('Could not load nearby stations.');
        } finally {
          setIsLocating(false);
        }
      },
      (error) => {
        setIsLocating(false);
        setNearbyStatus(error.message || 'Location permission denied.');
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }
    );
  }

  return (
    <div className="min-h-screen bg-ink text-mist">
      <AppNavbar
        roleLabel="Passenger"
        roleAccent="text-tide"
        actions={
          <Link to="/search-results" className="btn-secondary text-xs">
            <BusIcon className="h-4 w-4 text-tide" />
            <span>All Buses</span>
          </Link>
        }
      />

      <main className="mx-auto grid max-w-6xl gap-7 px-4 py-8 sm:px-6 lg:px-8">
        {/* Clean Minimal Title */}
        <section className="flex items-end justify-between gap-4">
          <h1 className="font-display text-3xl font-semibold text-[#f5f5f7] sm:text-4xl">
            Where to?
          </h1>
          <button
            type="button"
            onClick={loadNearbyStops}
            disabled={isLocating}
            className="btn-secondary text-xs"
          >
            <RadarIcon className={`h-4 w-4 text-tide ${isLocating ? 'animate-spin' : ''}`} />
            <span>{isLocating ? 'Locating...' : 'Nearby Stops'}</span>
          </button>
        </section>

        {/* Main Search Console Grid */}
        <section className="grid gap-6 lg:grid-cols-[1.25fr_0.75fr]">
          {/* Station-to-Station Visual Card */}
          <div className="surface-card relative overflow-hidden p-6">
            <div className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-tide/45 to-transparent" />

            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-white/[0.05] text-tide">
                  <RouteIcon className="h-4 w-4" />
                </span>
                <h2 className="font-display text-base font-semibold text-[#f5f5f7]">
                  Route Planner
                </h2>
              </div>
              <button
                type="button"
                onClick={swapStations}
                title="Swap Origin and Destination"
                aria-label="Swap Origin and Destination"
                className="btn-secondary px-3 py-1.5 text-xs"
              >
                <SwapIcon className="h-3.5 w-3.5 text-tide" />
                <span>Swap</span>
              </button>
            </div>

            <form onSubmit={submitRouteSearch} className="mt-5">
              <div className="grid gap-3 sm:grid-cols-[1fr_auto_1fr] sm:items-center">
                <div className="relative">
                  <MapPinIcon className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-moss" />
                  <input
                    value={fromStop}
                    onChange={(event) => setFromStop(event.target.value)}
                    placeholder="From: Rewari Stand"
                    aria-label="From Station"
                    className="input-field pl-10"
                  />
                </div>

                <div className="hidden text-[#6e6e73] sm:block" aria-hidden="true">
                  <ArrowRightIcon className="h-4 w-4" />
                </div>

                <div className="relative">
                  <MapPinIcon className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-tide" />
                  <input
                    value={toStop}
                    onChange={(event) => setToStop(event.target.value)}
                    placeholder="To: Gurgaon Bus Stand"
                    aria-label="To Station"
                    className="input-field pl-10"
                  />
                </div>
              </div>

              <button type="submit" className="btn-primary-tide mt-4 w-full py-3.5">
                <SearchIcon className="h-4 w-4" />
                <span>Find Buses</span>
              </button>
            </form>

            {/* Visual Corridor Chips */}
            <div className="mt-5 grid gap-2.5 border-t border-white/[0.07] pt-5 sm:grid-cols-3">
              {popularRoutes.map((route) => (
                <button
                  key={`${route.from}-${route.to}`}
                  type="button"
                  onClick={() =>
                    navigate(
                      `/search-results?from=${encodeURIComponent(route.from)}&to=${encodeURIComponent(route.to)}`
                    )
                  }
                  className="group flex items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3.5 py-2.5 text-left transition hover:border-tide/40 hover:bg-tide/10"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-[#f5f5f7]">{route.from}</p>
                    <p className="truncate text-[11px] text-[#98989f]">→ {route.to}</p>
                  </div>
                  <ArrowRightIcon className="h-3.5 w-3.5 shrink-0 text-[#6e6e73] transition group-hover:translate-x-0.5 group-hover:text-tide" />
                </button>
              ))}
            </div>
          </div>

          {/* Direct Bus Lookup & Recent Chips */}
          <div className="surface-card flex flex-col justify-between p-6">
            <div>
              <div className="flex items-center gap-2.5">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-white/[0.05] text-tide">
                  <BusIcon className="h-4 w-4" />
                </span>
                <h2 className="font-display text-base font-semibold text-[#f5f5f7]">
                  Bus Number
                </h2>
              </div>

              <form onSubmit={submitBusSearch} className="mt-5 flex gap-2">
                <div className="relative flex-1">
                  <SearchIcon className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-[#98989f]" />
                  <input
                    value={busNumber}
                    onChange={(event) => setBusNumber(event.target.value)}
                    placeholder="HR47-1001"
                    aria-label="Bus Number"
                    className="input-field pl-10"
                  />
                </div>
                <button type="submit" className="btn-primary-tide shrink-0 px-4">
                  <ArrowRightIcon className="h-4 w-4" />
                </button>
              </form>
            </div>

            {recentBuses.length > 0 ? (
              <div className="mt-6 border-t border-white/[0.07] pt-4">
                <p className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-[#98989f]">
                  <ClockIcon className="h-3.5 w-3.5 text-tide" />
                  Recent
                </p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {recentBuses.map((item) => (
                    <Link
                      key={item}
                      to={`/search-results?query=${encodeURIComponent(item)}`}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-[#e5e5ea] transition hover:border-tide/40 hover:bg-tide/10"
                    >
                      <BusIcon className="h-3.5 w-3.5 text-tide" />
                      {item}
                    </Link>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </section>

        {/* Nearby Stops Output (Shown cleanly when scanned) */}
        {(nearbyStatus || nearbyStops.length > 0) ? (
          <section className="surface-card p-5">
            {nearbyStatus ? (
              <p className="text-xs text-[#c7c7cc]">{nearbyStatus}</p>
            ) : null}

            {nearbyStops.length > 0 ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {nearbyStops.map((stop) => (
                  <button
                    type="button"
                    key={stop._id}
                    onClick={() => navigate(`/search-results?from=${encodeURIComponent(stop.stopName)}`)}
                    className="group flex items-center justify-between rounded-xl border border-white/[0.08] bg-white/[0.03] px-4 py-3 text-left transition hover:border-tide/40 hover:bg-tide/10"
                  >
                    <div className="flex items-center gap-3">
                      <MapPinIcon className="h-4 w-4 text-tide" />
                      <span className="text-sm font-medium text-[#f5f5f7]">{stop.stopName}</span>
                    </div>
                    <span className="rounded-full border border-moss/30 bg-moss/10 px-2.5 py-0.5 font-mono text-xs text-[#d8ebe0]">
                      {stop.distanceKm} km
                    </span>
                  </button>
                ))}
              </div>
            ) : null}
          </section>
        ) : null}
      </main>
    </div>
  );
}
