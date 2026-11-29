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
  { from: 'Rewari Stand', to: 'Gurgaon Bus Stand', tag: 'Express Corridor' },
  { from: 'Rewari Stand', to: 'Dharuhera', tag: 'Commuter Shuttle' },
  { from: 'Dharuhera', to: 'Manesar', tag: 'Industrial Belt' }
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
      setNearbyStatus('GPS is not supported in this browser.');
      return;
    }

    setIsLocating(true);
    setNearbyStatus('Scanning GPS for nearby boarding stations...');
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
          setNearbyStatus(found.length === 0 ? 'No stations registered near your current coordinates.' : '');
        } catch (error) {
          console.error(error);
          setNearbyStatus('Could not load nearby stations from the backend.');
        } finally {
          setIsLocating(false);
        }
      },
      (error) => {
        setIsLocating(false);
        setNearbyStatus(error.message || 'Location permission was denied.');
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }
    );
  }

  return (
    <div className="min-h-screen bg-ink text-mist">
      <AppNavbar
        roleLabel="Passenger Portal"
        roleAccent="text-tide"
        actions={
          <Link to="/search-results" className="btn-secondary text-xs">
            <BusIcon className="h-4 w-4 text-tide" />
            <span>Browse All Buses</span>
          </Link>
        }
      />

      <main className="mx-auto grid max-w-7xl gap-8 px-4 py-8 sm:px-6 lg:px-8">
        {/* Hero Header */}
        <section className="flex flex-col justify-between gap-4 border-b border-white/10 pb-6 lg:flex-row lg:items-end">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-tide/30 bg-tide/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.2em] text-tide">
              <RadarIcon className="h-3.5 w-3.5" />
              Passenger Trip Planner
            </span>
            <h1 className="mt-3 font-display text-3xl font-bold text-white sm:text-5xl">
              Find your bus &amp; live arrival time
            </h1>
          </div>
          <p className="max-w-md text-sm text-slate-400">
            Search between boarding and destination stops or enter a bus number directly to view real-time GPS progress and available seats.
          </p>
        </section>

        {/* Main Search Console Grid */}
        <section className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
          {/* Station-to-Station Planner */}
          <div className="surface-card relative overflow-hidden p-6">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-moss/15 text-moss">
                  <RouteIcon className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="font-display text-lg font-bold text-white">
                    Station-to-Station Search
                  </h2>
                  <p className="text-xs text-slate-400">
                    Match active routes connecting your origin and destination
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={swapStations}
                title="Swap Origin and Destination"
                aria-label="Swap Origin and Destination"
                className="btn-secondary px-3 py-2 text-xs"
              >
                <SwapIcon className="h-4 w-4 text-tide" />
                <span>Swap</span>
              </button>
            </div>

            <form onSubmit={submitRouteSearch} className="mt-6">
              <div className="grid gap-4 sm:grid-cols-[1fr_auto_1fr] sm:items-end">
                <label className="grid gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
                  <span className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-moss" />
                    From Station
                  </span>
                  <div className="relative">
                    <MapPinIcon className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-moss" />
                    <input
                      value={fromStop}
                      onChange={(event) => setFromStop(event.target.value)}
                      placeholder="e.g. Rewari Stand"
                      className="input-field pl-10"
                    />
                  </div>
                </label>

                <div className="hidden pb-3 text-slate-500 sm:block" aria-hidden="true">
                  <ArrowRightIcon className="h-5 w-5" />
                </div>

                <label className="grid gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
                  <span className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-tide" />
                    To Station
                  </span>
                  <div className="relative">
                    <MapPinIcon className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-tide" />
                    <input
                      value={toStop}
                      onChange={(event) => setToStop(event.target.value)}
                      placeholder="e.g. Gurgaon Bus Stand"
                      className="input-field pl-10"
                    />
                  </div>
                </label>
              </div>

              <button type="submit" className="btn-primary-moss mt-5 w-full py-3.5">
                <SearchIcon className="h-4 w-4" />
                <span>Find Buses on This Route</span>
              </button>
            </form>

            {/* Quick Route Presets */}
            <div className="mt-6 border-t border-white/10 pt-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Popular Corridors
              </p>
              <div className="mt-3 grid gap-2 sm:grid-cols-3">
                {popularRoutes.map((route) => (
                  <button
                    key={`${route.from}-${route.to}`}
                    type="button"
                    onClick={() =>
                      navigate(
                        `/search-results?from=${encodeURIComponent(route.from)}&to=${encodeURIComponent(route.to)}`
                      )
                    }
                    className="group flex flex-col justify-between rounded-xl border border-white/10 bg-white/[0.03] p-3 text-left transition hover:border-moss/40 hover:bg-moss/10"
                  >
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-moss">
                      {route.tag}
                    </span>
                    <p className="mt-1.5 text-xs font-semibold text-white">
                      {route.from} → {route.to}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Direct Bus Number & Recent History */}
          <div className="surface-card flex flex-col justify-between p-6">
            <div>
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-tide/15 text-tide">
                  <BusIcon className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="font-display text-lg font-bold text-white">
                    Direct Bus Lookup
                  </h2>
                  <p className="text-xs text-slate-400">
                    Jump straight to a specific vehicle by plate or route ID
                  </p>
                </div>
              </div>

              <form onSubmit={submitBusSearch} className="mt-6">
                <label className="grid gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
                  <span>Bus Number or Route Code</span>
                  <div className="flex gap-2.5">
                    <div className="relative flex-1">
                      <SearchIcon className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-slate-400" />
                      <input
                        value={busNumber}
                        onChange={(event) => setBusNumber(event.target.value)}
                        placeholder="e.g. HR47-1001 or Route_101"
                        className="input-field pl-10"
                      />
                    </div>
                    <button type="submit" className="btn-primary-tide shrink-0">
                      <span>Search</span>
                      <ArrowRightIcon className="h-4 w-4" />
                    </button>
                  </div>
                </label>
              </form>
            </div>

            <div className="mt-6 border-t border-white/10 pt-4">
              <div className="flex items-center justify-between">
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  <ClockIcon className="h-3.5 w-3.5 text-tide" />
                  Recent Lookups
                </p>
                {recentBuses.length > 0 ? (
                  <span className="text-[11px] text-slate-500">{recentBuses.length} saved</span>
                ) : null}
              </div>

              {recentBuses.length > 0 ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {recentBuses.map((item) => (
                    <Link
                      key={item}
                      to={`/search-results?query=${encodeURIComponent(item)}`}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:border-tide/40 hover:bg-tide/15 hover:text-white"
                    >
                      <BusIcon className="h-3.5 w-3.5 text-tide" />
                      {item}
                    </Link>
                  ))}
                </div>
              ) : (
                <p className="mt-2 rounded-xl border border-dashed border-white/10 bg-black/20 px-3.5 py-3 text-xs text-slate-400">
                  Buses you inspect will appear here for 1-tap tracking.
                </p>
              )}
            </div>
          </div>
        </section>

        {/* Nearby Stations GPS Radar */}
        <section className="surface-card p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <span className="grid h-11 w-11 place-items-center rounded-2xl border border-tide/30 bg-tide/10 text-tide">
                <MapPinIcon className="h-5 w-5" />
              </span>
              <div>
                <h2 className="font-display text-lg font-bold text-white">
                  Nearby Boarding Stations
                </h2>
                <p className="text-xs text-slate-400">
                  Use device GPS to discover the closest bus stops and departing routes
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={loadNearbyStops}
              disabled={isLocating}
              className="btn-secondary"
            >
              <RadarIcon className={`h-4 w-4 text-tide ${isLocating ? 'animate-spin' : ''}`} />
              <span>{isLocating ? 'Scanning GPS...' : 'Detect Nearby Stops'}</span>
            </button>
          </div>

          {nearbyStatus ? (
            <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-xs text-slate-300">
              {nearbyStatus}
            </div>
          ) : null}

          {nearbyStops.length > 0 ? (
            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {nearbyStops.map((stop) => (
                <button
                  type="button"
                  key={stop._id}
                  onClick={() => navigate(`/search-results?from=${encodeURIComponent(stop.stopName)}`)}
                  className="group flex items-center justify-between rounded-xl border border-white/10 bg-slate-900/70 p-4 text-left transition hover:border-tide/50 hover:bg-slate-900"
                >
                  <div className="flex items-center gap-3">
                    <span className="grid h-9 w-9 place-items-center rounded-lg bg-tide/15 text-tide">
                      <MapPinIcon className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-white group-hover:text-tide">
                        {stop.stopName}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-400">
                        View departing buses
                      </p>
                    </div>
                  </div>
                  <span className="rounded-full border border-moss/30 bg-moss/10 px-2.5 py-1 font-mono text-xs font-semibold text-emerald-200">
                    {stop.distanceKm} km
                  </span>
                </button>
              ))}
            </div>
          ) : null}
        </section>
      </main>
    </div>
  );
}
