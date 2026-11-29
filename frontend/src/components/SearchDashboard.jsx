import { useState } from 'react';
import { getSeatSummary } from '../lib/bus';
import {
  AlertIcon,
  BusIcon,
  ClockIcon,
  LiveDot,
  MapPinIcon,
  RouteIcon,
  SearchIcon,
  SeatOccupancyBar,
  SwapIcon
} from './UiIcons';

export default function SearchDashboard({
  onSearch,
  onSelectBus,
  results,
  recentBuses,
  status,
  error,
  connectionState,
  isLoading
}) {
  const [fromStop, setFromStop] = useState('');
  const [toStop, setToStop] = useState('');
  const [busNumber, setBusNumber] = useState('');

  function searchByStops(event) {
    event.preventDefault();
    onSearch({ from: fromStop, to: toStop, query: '' });
  }

  function searchByBus(event) {
    event.preventDefault();
    onSearch({ query: busNumber, from: '', to: '' });
  }

  function swapStops() {
    setFromStop(toStop);
    setToStop(fromStop);
  }

  return (
    <section className="grid gap-5">
      <div className="surface-card p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.28em] text-tide">
              Passenger Search
            </p>
            <h1 className="mt-1.5 font-display text-3xl font-bold text-white sm:text-4xl">
              Where is my bus?
            </h1>
          </div>
          <LiveDot state={connectionState} label={`Socket ${connectionState}`} />
        </div>

        <p className="mt-3 text-sm text-slate-300">{status}</p>
        {error ? (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-rose-400/30 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-100">
            <AlertIcon className="h-4 w-4 shrink-0 text-rose-300" />
            <span>{error}</span>
          </div>
        ) : null}
      </div>

      <form onSubmit={searchByStops} className="surface-card p-5">
        <div className="flex items-center justify-between gap-2">
          <p className="inline-flex items-center gap-2 text-sm font-semibold text-white">
            <RouteIcon className="h-4 w-4 text-moss" />
            Find buses by stops
          </p>
          <button
            type="button"
            onClick={swapStops}
            className="btn-secondary px-2.5 py-1 text-xs"
          >
            <SwapIcon className="h-3.5 w-3.5 text-tide" />
            <span>Swap</span>
          </button>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
            <span>From Stop</span>
            <div className="relative">
              <MapPinIcon className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-moss" />
              <input
                value={fromStop}
                onChange={(event) => setFromStop(event.target.value)}
                placeholder="Rewari"
                className="input-field pl-10"
              />
            </div>
          </label>
          <label className="grid gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
            <span>To Stop</span>
            <div className="relative">
              <MapPinIcon className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-tide" />
              <input
                value={toStop}
                onChange={(event) => setToStop(event.target.value)}
                placeholder="Gurugram"
                className="input-field pl-10"
              />
            </div>
          </label>
        </div>
        <button
          type="submit"
          disabled={isLoading || (!fromStop && !toStop)}
          className="btn-primary-moss mt-4 w-full"
        >
          <SearchIcon className="h-4 w-4" />
          <span>Search Route</span>
        </button>
      </form>

      <form onSubmit={searchByBus} className="surface-card p-5">
        <p className="inline-flex items-center gap-2 text-sm font-semibold text-white">
          <BusIcon className="h-4 w-4 text-tide" />
          Search by bus number
        </p>
        <div className="mt-4 flex gap-2.5">
          <div className="relative flex-1">
            <SearchIcon className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-slate-400" />
            <input
              value={busNumber}
              onChange={(event) => setBusNumber(event.target.value)}
              placeholder="e.g. HR47-1001"
              className="input-field pl-10"
            />
          </div>
          <button
            type="submit"
            disabled={isLoading || !busNumber}
            className="btn-primary-tide"
          >
            Search
          </button>
        </div>
      </form>

      {recentBuses.length > 0 ? (
        <div className="surface-card p-5">
          <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
            <ClockIcon className="h-3.5 w-3.5 text-tide" />
            Recent buses
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {recentBuses.map((item) => (
              <button
                type="button"
                key={item}
                onClick={() => onSearch({ query: item, from: '', to: '' })}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:border-tide/40 hover:bg-tide/15"
              >
                <BusIcon className="h-3.5 w-3.5 text-tide" />
                {item}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <div className="surface-card p-5">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-semibold text-white">Matching Buses</p>
          <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-xs font-semibold text-slate-300">
            {results.length} found
          </span>
        </div>

        <div className="custom-scrollbar mt-4 grid max-h-[34rem] gap-3 overflow-y-auto pr-1">
          {results.length > 0 ? (
            results.map((bus) => {
              const seats = getSeatSummary(bus);
              return (
                <button
                  type="button"
                  key={bus._id || bus.busNumber}
                  onClick={() => onSelectBus(bus)}
                  className="rounded-xl border border-white/10 bg-slate-900/70 p-4 text-left transition hover:border-tide/50 hover:bg-slate-900"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-display text-lg font-bold text-white">
                        {bus.busNumber}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-slate-300">
                        {bus.routeName || bus.routeNumber || bus.routeId || 'Route not set'}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                        bus.seatStatus === 'Full'
                          ? 'bg-rose-500/15 text-rose-200'
                          : 'bg-moss/15 text-emerald-200'
                      }`}
                    >
                      {bus.seatStatus || 'Available'}
                    </span>
                  </div>

                  <div className="mt-3 flex items-center gap-2 text-xs text-slate-400">
                    <span className="font-medium text-slate-200">{bus.origin || 'Origin'}</span>
                    <span>→</span>
                    <span className="font-medium text-slate-200">{bus.destination || 'Destination'}</span>
                  </div>

                  <div className="mt-3">
                    <SeatOccupancyBar
                      occupied={seats.occupiedSeats}
                      total={seats.totalSeats}
                      compact
                    />
                  </div>

                  {bus.eta ? (
                    <p
                      className={`mt-3 text-xs font-semibold ${
                        bus.eta.status === 'Delayed' ? 'text-rose-200' : 'text-emerald-200'
                      }`}
                    >
                      Next: {bus.eta.nextStopName} in {bus.eta.etaMinutes} min
                      {bus.eta.delayMinutes > 0
                        ? ` (${bus.eta.delayMinutes}m delay)`
                        : ''}
                    </p>
                  ) : null}
                </button>
              );
            })
          ) : (
            <div className="rounded-xl border border-dashed border-white/10 bg-black/20 px-4 py-8 text-center text-sm text-slate-400">
              Search for a stop or bus number to see matching routes.
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
