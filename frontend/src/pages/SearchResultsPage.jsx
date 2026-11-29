import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from '../lib/router';
import api from '../lib/api';
import {
  cacheRoute,
  getSeatSummary,
  isBusOnline,
  normalizeBus,
  saveRecentBus,
  stopLabel
} from '../lib/bus';
import AppNavbar from '../components/AppNavbar';
import {
  AlertIcon,
  ArrowRightIcon,
  BusIcon,
  ClockIcon,
  LiveDot,
  MapPinIcon,
  RefreshIcon,
  RouteIcon,
  SearchIcon,
  SeatOccupancyBar
} from '../components/UiIcons';

function landmarkForBus(bus) {
  if (bus.landmark) {
    return bus.landmark;
  }

  const index = Math.max((Number(bus.currentStopIndex) || 0) - 1, 0);
  const stop = bus.stops?.[index];
  if (!stop) {
    return 'Awaiting first GPS check-in';
  }

  return `Recently passed ${stopLabel(stop)}`;
}

export default function SearchResultsPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [results, setResults] = useState([]);
  const [status, setStatus] = useState('Loading matching buses...');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [filterMode, setFilterMode] = useState('all');
  const [sortBy, setSortBy] = useState('recommended');

  const query = searchParams.get('query') || '';
  const from = searchParams.get('from') || '';
  const to = searchParams.get('to') || '';
  const [quickInput, setQuickInput] = useState(query);

  async function loadResults() {
    setIsLoading(true);
    try {
      const response = await api.get('/api/search', { params: { query, from, to } });
      const nextResults = (response.data.results || []).map(normalizeBus);
      setResults(nextResults);
      setStatus(
        nextResults.length > 0
          ? `${nextResults.length} active bus${nextResults.length === 1 ? '' : 'es'} matched`
          : 'No buses matched this query.'
      );
      setError('');
    } catch (loadError) {
      console.error(loadError);
      setError('Could not load search results. Start the backend and try again.');
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    setQuickInput(query);
    loadResults();
  }, [query, from, to]);

  const heading = useMemo(() => {
    if (from || to) {
      return `${from || 'Any Station'} → ${to || 'Any Station'}`;
    }

    return query ? `Results for "${query}"` : 'All Active Fleet Buses';
  }, [from, query, to]);

  const filteredResults = useMemo(() => {
    const filtered = results.filter((bus) => {
      const online = isBusOnline(bus);
      const seats = getSeatSummary(bus);
      const eta = bus.eta;

      if (filterMode === 'online') {
        return online;
      }
      if (filterMode === 'seats') {
        return seats.seatsAvailable > 0 && bus.seatStatus !== 'Full';
      }
      if (filterMode === 'ontime') {
        return online && eta?.status !== 'Delayed';
      }
      return true;
    });

    return [...filtered].sort((first, second) => {
      if (sortBy === 'eta') {
        const firstEta = isBusOnline(first) && Number.isFinite(Number(first.eta?.etaMinutes))
          ? Number(first.eta.etaMinutes)
          : 9999;
        const secondEta = isBusOnline(second) && Number.isFinite(Number(second.eta?.etaMinutes))
          ? Number(second.eta.etaMinutes)
          : 9999;
        return firstEta - secondEta;
      }

      if (sortBy === 'seats') {
        return getSeatSummary(second).seatsAvailable - getSeatSummary(first).seatsAvailable;
      }

      if (sortBy === 'number') {
        return String(first.busNumber || '').localeCompare(String(second.busNumber || ''));
      }

      // Default: online first, then available seats
      const onlineDiff = Number(isBusOnline(second)) - Number(isBusOnline(first));
      if (onlineDiff !== 0) {
        return onlineDiff;
      }
      return getSeatSummary(second).seatsAvailable - getSeatSummary(first).seatsAvailable;
    });
  }, [results, filterMode, sortBy]);

  function handleQuickFilterSearch(event) {
    event.preventDefault();
    if (quickInput.trim()) {
      navigate(`/search-results?query=${encodeURIComponent(quickInput.trim())}`);
    } else {
      navigate('/search-results');
    }
  }

  return (
    <div className="min-h-screen bg-ink text-mist">
      <AppNavbar
        roleLabel="Passenger Results"
        roleAccent="text-tide"
        actions={
          <>
            <button type="button" onClick={loadResults} className="btn-secondary text-xs">
              <RefreshIcon className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <Link to="/passenger" className="btn-secondary text-xs">
              <span>Route Planner</span>
            </Link>
          </>
        }
      />

      <main className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:px-6 lg:px-8">
        {/* Header & Inline Search Bar */}
        <section className="surface-card p-6">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full border border-tide/30 bg-tide/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-tide">
                  Live Corridor Match
                </span>
                <span className="text-xs text-slate-400">{status}</span>
              </div>
              <h1 className="mt-2 font-display text-3xl font-bold text-white sm:text-4xl">
                {heading}
              </h1>
            </div>

            <form onSubmit={handleQuickFilterSearch} className="flex w-full gap-2 lg:w-96">
              <div className="relative flex-1">
                <SearchIcon className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-slate-400" />
                <input
                  value={quickInput}
                  onChange={(event) => setQuickInput(event.target.value)}
                  placeholder="Search bus or stop..."
                  aria-label="Search bus or stop"
                  className="input-field py-2.5 pl-10 text-xs"
                />
              </div>
              <button type="submit" className="btn-primary-tide px-4 py-2.5 text-xs">
                Search
              </button>
            </form>
          </div>

          {/* Filter Pills */}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
            <div className="flex flex-wrap gap-2" role="group" aria-label="Filter buses">
              {[
                ['all', `All (${results.length})`],
                ['online', 'Live GPS Online'],
                ['seats', 'Seats Available'],
                ['ontime', 'On Time']
              ].map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilterMode(key)}
                  aria-pressed={filterMode === key}
                  className={`rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition ${
                    filterMode === key
                      ? 'border-tide bg-tide/15 text-tide'
                      : 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.08]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-xs text-slate-400">
                <span>Sort by:</span>
                <select
                  value={sortBy}
                  onChange={(event) => setSortBy(event.target.value)}
                  aria-label="Sort bus results"
                  className="rounded-xl border border-white/10 bg-slate-900 px-3 py-1.5 text-xs font-medium text-white outline-none focus:border-tide/60"
                >
                  <option value="recommended">Live &amp; Recommended</option>
                  <option value="eta">Fastest ETA</option>
                  <option value="seats">Most Seats Free</option>
                  <option value="number">Bus Number (A–Z)</option>
                </select>
              </label>

              {(from || to || query) ? (
                <Link
                  to="/search-results"
                  className="text-xs font-medium text-slate-400 underline decoration-white/20 underline-offset-4 hover:text-white"
                >
                  Clear search filters
                </Link>
              ) : null}
            </div>
          </div>
        </section>

        {error ? (
          <div className="flex items-center gap-3 rounded-2xl border border-rose-400/30 bg-rose-500/10 px-4 py-3.5 text-sm text-rose-100">
            <AlertIcon className="h-5 w-5 shrink-0 text-rose-300" />
            <span>{error}</span>
          </div>
        ) : null}

        {/* Visual Bus Result Cards */}
        <section className="grid gap-4">
          {isLoading ? (
            [1, 2, 3].map((skeleton) => (
              <div
                key={skeleton}
                className="surface-card animate-pulse p-6"
                aria-hidden="true"
              >
                <div className="grid gap-5 lg:grid-cols-[0.9fr_1.4fr_0.9fr]">
                  <div className="flex items-center gap-4">
                    <div className="h-12 w-12 rounded-2xl bg-white/10" />
                    <div className="space-y-2">
                      <div className="h-5 w-28 rounded bg-white/10" />
                      <div className="h-3.5 w-36 rounded bg-white/5" />
                    </div>
                  </div>
                  <div className="h-20 rounded-xl bg-white/5" />
                  <div className="space-y-3">
                    <div className="h-5 w-full rounded bg-white/10" />
                    <div className="h-3 w-full rounded bg-white/5" />
                  </div>
                </div>
              </div>
            ))
          ) : filteredResults.length > 0 ? (
            filteredResults.map((bus) => {
              const eta = bus.eta;
              const online = isBusOnline(bus);
              const isDelayed = online && eta?.status === 'Delayed';
              const statusLabel = online
                ? eta?.status || 'Live GPS'
                : bus.liveStatus === 'inactive'
                  ? 'Inactive'
                  : 'Offline';
              const seats = getSeatSummary(bus);
              const stopCount = bus.stops?.length || 0;
              const originLabel =
                bus.origin || (stopCount > 0 ? stopLabel(bus.stops[0]) : 'Origin');
              const destinationLabel =
                bus.destination ||
                (stopCount > 1 ? stopLabel(bus.stops[stopCount - 1]) : 'Destination');
              const nextStopName =
                eta?.nextStopName ||
                (stopCount > 0
                  ? stopLabel(bus.stops[Math.min(Number(bus.currentStopIndex) || 0, stopCount - 1)])
                  : 'Route pending');

              return (
                <Link
                  key={bus._id || bus.busNumber}
                  to={`/live-status?bus=${encodeURIComponent(bus.busNumber)}`}
                  onClick={() => {
                    saveRecentBus(bus.busNumber);
                    cacheRoute(bus);
                  }}
                  className="group surface-card-interactive relative overflow-hidden p-5 sm:p-6"
                >
                  <div className="grid gap-5 lg:grid-cols-[0.9fr_1.4fr_0.9fr] lg:items-center">
                    {/* Column 1: Bus Identity */}
                    <div className="flex items-start gap-4">
                      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-tide/30 bg-gradient-to-br from-tide/20 to-slate-900 text-tide shadow-sm">
                        <BusIcon className="h-6 w-6" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="font-display text-2xl font-bold text-white group-hover:text-tide">
                            {bus.busNumber}
                          </h2>
                          <span className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] font-medium text-slate-300">
                            {bus.busType || 'Standard'}
                          </span>
                        </div>
                        <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-medium text-slate-300">
                          <RouteIcon className="h-3.5 w-3.5 text-tide" />
                          {bus.routeName || bus.routeNumber || bus.routeId || 'Route not assigned'}
                        </p>
                        <div className="mt-2.5">
                          <LiveDot
                            state={isDelayed ? 'delayed' : online ? 'online' : 'offline'}
                            label={statusLabel}
                          />
                        </div>
                      </div>
                    </div>

                    {/* Column 2: Visual Route Progression */}
                    <div className="rounded-xl border border-white/10 bg-slate-900/70 p-4">
                      <div className="flex items-center justify-between gap-2 text-xs font-semibold text-white">
                        <span className="truncate">{originLabel}</span>
                        <span className="shrink-0 rounded-full bg-white/5 px-2.5 py-0.5 text-[11px] font-normal text-slate-400">
                          {stopCount > 0 ? `${stopCount} stops` : 'Direct'}
                        </span>
                        <span className="truncate text-right">{destinationLabel}</span>
                      </div>

                      <div className="mt-3 flex items-center gap-2">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full border-2 border-moss bg-slate-950" />
                        <div className="h-1 flex-1 rounded-full bg-gradient-to-r from-moss/80 to-tide/80" />
                        <span className="inline-flex max-w-[13rem] items-center gap-1.5 truncate rounded-full border border-tide/40 bg-tide/15 px-3 py-1 text-[11px] font-semibold text-tide">
                          <MapPinIcon className="h-3 w-3 shrink-0" />
                          <span className="truncate">Next: {nextStopName}</span>
                        </span>
                        <div className="h-1 flex-1 rounded-full bg-white/10" />
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full border-2 border-slate-500 bg-slate-950" />
                      </div>

                      <p className="mt-2.5 text-xs text-slate-400">
                        {landmarkForBus(bus)}
                      </p>
                    </div>

                    {/* Column 3: ETA Callout + Seat Occupancy Meter */}
                    <div className="flex flex-col justify-between gap-4 border-t border-white/10 pt-4 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
                      <div className="flex items-baseline justify-between">
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400">
                          <ClockIcon className="h-3.5 w-3.5 text-tide" />
                          Next Stop ETA
                        </span>
                        {online && eta?.etaMinutes !== undefined ? (
                          <span className="font-display text-2xl font-bold text-white">
                            {eta.etaMinutes} <span className="text-xs font-normal text-slate-400">min</span>
                          </span>
                        ) : (
                          <span className="text-xs font-semibold text-slate-400">
                            {online ? 'Calculating...' : 'Offline'}
                          </span>
                        )}
                      </div>

                      <SeatOccupancyBar
                        occupied={seats.occupiedSeats}
                        total={seats.totalSeats}
                      />

                      <div className="flex items-center justify-end gap-1.5 text-xs font-semibold text-tide">
                        <span>Open Live Tracker</span>
                        <ArrowRightIcon className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
                      </div>
                    </div>
                  </div>
                </Link>
              );
            })
          ) : (
            <div className="surface-card p-10 text-center">
              <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-white/10 bg-white/5 text-slate-400">
                <BusIcon className="h-6 w-6" />
              </span>
              <h2 className="mt-4 font-display text-xl font-bold text-white">
                No matching buses found
              </h2>
              <p className="mx-auto mt-2 max-w-md text-sm text-slate-400">
                Try searching a different station name, switching the filter above to &ldquo;All&rdquo;, or adding routes and buses in the Authority portal.
              </p>
              <div className="mt-5 flex justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setFilterMode('all')}
                  className="btn-secondary text-xs"
                >
                  Show All Results
                </button>
                <Link to="/passenger" className="btn-primary-tide text-xs">
                  Back to Trip Planner
                </Link>
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
