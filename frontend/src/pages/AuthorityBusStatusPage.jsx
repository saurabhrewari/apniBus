import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from '../lib/router';
import { io } from 'socket.io-client';
import api from '../lib/api';
import { getSeatSummary, isBusOnline, mergeLiveBus, normalizeBus, stopLabel } from '../lib/bus';
import { SOCKET_URL } from '../config';
import AppNavbar from '../components/AppNavbar';
import {
  AlertIcon,
  BusIcon,
  CheckCircleIcon,
  ClockIcon,
  LiveDot,
  MapPinIcon,
  RefreshIcon,
  RouteIcon,
  SeatIcon,
  SeatOccupancyBar,
  ShieldIcon
} from '../components/UiIcons';

function isStopPassed(index, bus) {
  const currentIndex = Number(bus?.currentStopIndex) || 0;
  return index < currentIndex;
}

function getProgressPercent(bus) {
  const stopCount = bus?.stops?.length || 0;
  if (stopCount <= 1) {
    return 0;
  }

  const currentIndex = Math.min(Number(bus?.currentStopIndex) || 0, stopCount - 1);
  return Math.round((currentIndex / (stopCount - 1)) * 100);
}

function formatLocation(bus) {
  const latitude = Number(bus?.currentLocation?.latitude);
  const longitude = Number(bus?.currentLocation?.longitude);

  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return 'No GPS fix';
  }

  return `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
}

function formatTime(value) {
  if (!value) {
    return 'Not available';
  }

  return new Date(value).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export default function AuthorityBusStatusPage() {
  const { busNumber = '' } = useParams();
  const decodedBusNumber = decodeURIComponent(busNumber);
  const [bus, setBus] = useState(null);
  const [status, setStatus] = useState('Loading vehicle telemetry...');
  const [connectionState, setConnectionState] = useState('connecting');
  const [error, setError] = useState('');

  async function loadBus() {
    try {
      const response = await api.get('/api/search', { params: { query: decodedBusNumber } });
      const selected =
        (response.data.results || [])
          .map(normalizeBus)
          .find((item) => item.busNumber === decodedBusNumber) || null;

      if (!selected) {
        setBus(null);
        setStatus('Bus not found.');
        return;
      }

      setBus(selected);
      setStatus('Telemetry synchronized.');
      setError('');
    } catch (loadError) {
      console.error(loadError);
      setError('Could not load this bus. Make sure the backend is running.');
    }
  }

  useEffect(() => {
    loadBus();
  }, [decodedBusNumber]);

  useEffect(() => {
    const socket = io(SOCKET_URL, {
      transports: ['websocket', 'polling']
    });

    socket.on('connect', () => {
      setConnectionState('online');
      setError('');
      const routeKey = bus?.routeNumber || bus?.routeId;
      if (routeKey) {
        socket.emit('join-route', routeKey);
      }
    });

    socket.on('disconnect', () => {
      setConnectionState('offline');
    });

    socket.on('connect_error', () => {
      setConnectionState('offline');
      setError('Socket connection failed.');
    });

    const applyUpdate = (payload) => {
      if (payload?.busNumber !== decodedBusNumber) {
        return;
      }

      setBus((current) => mergeLiveBus(current, payload));
      setStatus(`Live update received at ${new Date().toLocaleTimeString()}`);
    };

    socket.on('route-location', applyUpdate);
    socket.on('bus-state', applyUpdate);
    socket.on('fleet-state', applyUpdate);
    socket.on('broadcast-location', applyUpdate);
    socket.on('update-location', applyUpdate);

    return () => socket.disconnect();
  }, [bus?.routeNumber, bus?.routeId, decodedBusNumber]);

  const online = isBusOnline(bus);
  const eta = online ? bus?.eta || bus?.lastEta : null;
  const seats = getSeatSummary(bus);
  const progressPercent = useMemo(() => getProgressPercent(bus), [bus]);
  const nextStopIndex = Math.min(
    Number(bus?.currentStopIndex) || 0,
    Math.max((bus?.stops?.length || 1) - 1, 0)
  );

  return (
    <div className="min-h-screen bg-ink text-mist">
      <AppNavbar
        roleLabel={`Authority Inspector · ${decodedBusNumber}`}
        roleAccent="text-ember"
        connectionState={connectionState}
        connectionLabel={`Socket ${connectionState}`}
        actions={
          <>
            <button type="button" onClick={loadBus} className="btn-secondary text-xs">
              <RefreshIcon className="h-3.5 w-3.5" />
              <span>Refresh</span>
            </button>
            <Link to="/authority" className="btn-secondary text-xs">
              <ShieldIcon className="h-3.5 w-3.5 text-ember" />
              <span>Command Center</span>
            </Link>
          </>
        }
      />

      <main className="mx-auto grid max-w-6xl gap-6 px-4 py-6 sm:px-6 lg:px-8">
        {error ? (
          <div className="flex items-center gap-3 rounded-2xl border border-rose-400/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-100">
            <AlertIcon className="h-5 w-5 shrink-0 text-rose-300" />
            <span>{error}</span>
          </div>
        ) : null}

        {bus ? (
          <>
            {/* Vehicle Telemetry Summary Card */}
            <section className="surface-card relative overflow-hidden p-6">
              <div className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-tide/50 to-transparent" />

              <div className="flex flex-col justify-between gap-4 border-b border-white/10 pb-5 lg:flex-row lg:items-center">
                <div className="flex items-center gap-4">
                  <span className="grid h-14 w-14 place-items-center rounded-2xl border border-ember/30 bg-ember/15 text-ember">
                    <BusIcon className="h-7 w-7" />
                  </span>
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h1 className="font-display text-3xl font-bold text-white sm:text-4xl">
                        {decodedBusNumber}
                      </h1>
                      <LiveDot
                        state={bus.liveStatus || 'offline'}
                        label={bus.liveStatus || 'offline'}
                      />
                    </div>
                    <p className="mt-1 text-xs text-slate-400">
                      {status} · Last active {formatTime(bus.lastActiveAt)}
                    </p>
                  </div>
                </div>

                <div className="w-full max-w-xs">
                  <SeatOccupancyBar
                    occupied={seats.occupiedSeats}
                    total={seats.totalSeats}
                  />
                </div>
              </div>

              <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl border border-white/10 bg-slate-900/70 p-4">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span className="font-semibold uppercase tracking-wider">Assigned Route</span>
                    <RouteIcon className="h-4 w-4 text-tide" />
                  </div>
                  <p className="mt-2 font-display text-lg font-bold text-white">
                    {bus.routeNumber || bus.routeId || 'Not assigned'}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Driver: {bus.assignedDriverId || 'Unassigned'}
                  </p>
                </div>

                <div className="rounded-xl border border-white/10 bg-slate-900/70 p-4">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span className="font-semibold uppercase tracking-wider">Next Stop ETA</span>
                    <ClockIcon className="h-4 w-4 text-moss" />
                  </div>
                  <p className="mt-2 font-display text-lg font-bold text-white">
                    {online
                      ? eta?.etaMinutes !== undefined
                        ? `${eta.etaMinutes} min`
                        : 'Waiting for GPS'
                      : 'Bus Offline'}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-400">
                    {online
                      ? eta?.delayMinutes > 0
                        ? `+${eta.delayMinutes} min late`
                        : eta?.status || 'On time'
                      : 'No active telemetry'}
                  </p>
                </div>

                <div className="rounded-xl border border-white/10 bg-slate-900/70 p-4">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span className="font-semibold uppercase tracking-wider">GPS Coordinates</span>
                    <MapPinIcon className="h-4 w-4 text-ember" />
                  </div>
                  <p className="mt-2 font-mono text-sm font-semibold text-white">
                    {formatLocation(bus)}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    Progress: {progressPercent}% complete
                  </p>
                </div>

                <div className="rounded-xl border border-white/10 bg-slate-900/70 p-4">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span className="font-semibold uppercase tracking-wider">Passenger Load</span>
                    <SeatIcon className="h-4 w-4 text-sky-300" />
                  </div>
                  <p className="mt-2 font-display text-lg font-bold text-white">
                    {seats.occupiedSeats}/{seats.totalSeats} occupied
                  </p>
                  <p className="mt-0.5 text-xs text-slate-400">
                    {seats.seatsAvailable} seats available
                  </p>
                </div>
              </div>
            </section>

            {/* Straight-Line Stop Progression */}
            <section className="surface-card p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-white">
                    Straight-Line Corridor Tracker
                  </h2>
                  <p className="text-xs text-slate-400">
                    Stop-by-stop vehicle progression without map overhead
                  </p>
                </div>
                <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-semibold text-slate-300">
                  {bus.stops?.length || 0} stops
                </span>
              </div>

              {bus.stops?.length ? (
                <div className="custom-scrollbar relative mt-6 max-h-[32rem] overflow-y-auto pl-11 pr-2">
                  <div className="absolute left-[1.35rem] top-3 h-[calc(100%-1.5rem)] w-1 rounded-full bg-white/10" />
                  <div
                    className="absolute left-[1.35rem] top-3 w-1 rounded-full bg-gradient-to-b from-moss to-tide transition-all duration-500"
                    style={{ height: `calc(${progressPercent}% - 0.75rem)` }}
                  />
                  {bus.stops.map((stop, index) => {
                    const passed = isStopPassed(index, bus);
                    const isNextStop = index === nextStopIndex;
                    const label = stopLabel(stop);
                    const estimatedText =
                      isNextStop && eta?.etaMinutes !== undefined
                        ? `ETA ${eta.etaMinutes} min`
                        : passed
                          ? 'Passed'
                          : 'Pending';

                    return (
                      <div key={stop._id || `${label}-${index}`} className="relative pb-4 last:pb-0">
                        <span
                          className={`absolute -left-[2.1rem] top-2.5 grid h-7 w-7 place-items-center rounded-full border text-[10px] font-bold ${
                            isNextStop
                              ? 'border-tide bg-tide text-slate-950 shadow-glow'
                              : passed
                                ? 'border-moss/60 bg-moss/20 text-moss'
                                : 'border-white/15 bg-slate-900 text-slate-400'
                          }`}
                        >
                          {isNextStop ? (
                            <BusIcon className="h-3.5 w-3.5" />
                          ) : passed ? (
                            <CheckCircleIcon className="h-3.5 w-3.5" />
                          ) : (
                            index + 1
                          )}
                        </span>

                        <div
                          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 ${
                            isNextStop
                              ? 'border-tide/50 bg-tide/10'
                              : passed
                                ? 'border-white/5 bg-white/[0.02] opacity-75'
                                : 'border-white/10 bg-slate-900/60'
                          }`}
                        >
                          <div>
                            <p className="text-sm font-semibold text-white">{label}</p>
                            <p className="text-xs text-slate-400">
                              {passed
                                ? 'Completed stop'
                                : isNextStop
                                  ? `Current target · ${eta?.status || 'En route'}`
                                  : 'Upcoming stop'}
                            </p>
                          </div>

                          <span
                            className={`rounded-full px-3 py-1 text-xs font-semibold ${
                              isNextStop
                                ? 'bg-tide text-slate-950'
                                : passed
                                  ? 'bg-moss/15 text-emerald-200'
                                  : 'bg-white/5 text-slate-400'
                            }`}
                          >
                            {estimatedText}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="mt-4 rounded-xl border border-dashed border-white/10 bg-black/20 p-6 text-center text-sm text-slate-400">
                  This bus does not have route stops assigned yet.
                </p>
              )}
            </section>
          </>
        ) : (
          <section className="surface-card p-10 text-center text-slate-400">
            No bus data available for {decodedBusNumber}.
          </section>
        )}
      </main>
    </div>
  );
}
