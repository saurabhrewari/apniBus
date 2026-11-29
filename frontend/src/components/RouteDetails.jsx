import { useMemo, useState } from 'react';
import { CircleMarker, MapContainer, Marker, Polyline, Popup, TileLayer } from 'react-leaflet';
import { busMarkerIcon } from './BusMarkerIcon';
import MapViewport from './MapViewport';
import { getSeatSummary, isBusOnline, stopLabel } from '../lib/bus';
import {
  BusIcon,
  CheckCircleIcon,
  ClockIcon,
  LiveDot,
  MapPinIcon,
  RadarIcon,
  RefreshIcon,
  RouteIcon,
  SeatIcon
} from './UiIcons';

const fallbackCenter = {
  latitude: 28.6139,
  longitude: 77.209
};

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

export default function RouteDetails({ bus, statusText, onRefresh }) {
  const [showMap, setShowMap] = useState(true);
  const mapFocus = bus?.currentLocation || fallbackCenter;
  const progressPercent = useMemo(() => getProgressPercent(bus), [bus]);

  if (!bus) {
    return (
      <section className="surface-card flex min-h-[28rem] flex-col items-center justify-center p-10 text-center">
        <span className="grid h-14 w-14 place-items-center rounded-2xl border border-white/10 bg-white/5 text-slate-400">
          <BusIcon className="h-7 w-7" />
        </span>
        <h2 className="mt-4 font-display text-xl font-bold text-white">
          No active bus selected
        </h2>
        <p className="mt-2 max-w-md text-sm text-slate-400">
          Select a bus from the search dashboard to view its live Haversine ETA, GPS map position, seat availability, and stop progression.
        </p>
      </section>
    );
  }

  const eta = bus.eta || bus.lastEta;
  const online = isBusOnline(bus);
  const liveEta = online ? eta : null;
  const isDelayed = liveEta?.status === 'Delayed';
  const seatSummary = getSeatSummary(bus);
  const stopCount = bus.stops?.length || 0;
  const currentStopIdx = Math.min(Number(bus.currentStopIndex) || 0, Math.max(stopCount - 1, 0));
  const originName = bus.origin || (stopCount > 0 ? stopLabel(bus.stops[0]) : 'Origin');
  const destinationName =
    bus.destination || (stopCount > 1 ? stopLabel(bus.stops[stopCount - 1]) : 'Destination');
  const nextStopName =
    liveEta?.nextStopName ||
    (stopCount > 0 ? stopLabel(bus.stops[currentStopIdx]) : 'Awaiting route');

  const occupancyRatio = Math.min(
    100,
    Math.round((seatSummary.occupiedSeats / Math.max(seatSummary.totalSeats, 1)) * 100)
  );
  const ringColor =
    occupancyRatio >= 95 ? '#d48b8b' : occupancyRatio >= 75 ? '#c8a27e' : '#d6c7b2';

  const routePositions = (bus.stops || [])
    .filter((stop) => stop.coordinates?.latitude && stop.coordinates?.longitude)
    .map((stop) => [
      Number(stop.coordinates.latitude),
      Number(stop.coordinates.longitude)
    ]);

  return (
    <section className="grid gap-6">
      {/* Top Bus Identity & Telemetry Summary Banner */}
      <div className="surface-card relative overflow-hidden p-6">
        <div className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-tide/50 to-transparent" />

        <div className="flex flex-col justify-between gap-4 border-b border-white/10 pb-5 lg:flex-row lg:items-center">
          <div className="flex items-start gap-4">
            <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl border border-tide/30 bg-gradient-to-br from-tide/20 to-slate-900 text-tide shadow-sm">
              <BusIcon className="h-7 w-7" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="font-display text-3xl font-bold text-white sm:text-4xl">
                  {bus.busNumber}
                </h1>
                <span className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-semibold text-slate-300">
                  {bus.busType || 'Standard'}
                </span>
                <LiveDot
                  state={isDelayed ? 'delayed' : online ? 'online' : 'offline'}
                  label={online ? liveEta?.status || 'Live GPS' : 'Offline'}
                />
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-300">
                <span className="inline-flex items-center gap-1 font-semibold text-tide">
                  <RouteIcon className="h-3.5 w-3.5" />
                  {bus.routeName || bus.routeNumber || bus.routeId || 'Route Pending'}
                </span>
                <span className="text-slate-600">•</span>
                <span>{originName} → {destinationName}</span>
                {statusText ? (
                  <>
                    <span className="text-slate-600">•</span>
                    <span className="text-slate-400">{statusText}</span>
                  </>
                ) : null}
              </div>
            </div>
          </div>

          {/* Route Completion Pill & Controls */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="rounded-xl border border-white/10 bg-slate-900/80 px-4 py-2">
              <div className="flex items-center justify-between gap-4 text-[11px] text-slate-400">
                <span>Journey Progress</span>
                <span className="font-mono font-bold text-white">{progressPercent}%</span>
              </div>
              <div className="mt-1.5 h-1.5 w-36 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-moss to-tide transition-all duration-500"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowMap((value) => !value)}
              className="btn-secondary text-xs"
            >
              <MapPinIcon className="h-3.5 w-3.5 text-tide" />
              <span>{showMap ? 'Hide Map' : 'Show Map'}</span>
            </button>
            {onRefresh ? (
              <button type="button" onClick={onRefresh} className="btn-secondary text-xs">
                <RefreshIcon className="h-3.5 w-3.5" />
                <span>Refresh</span>
              </button>
            ) : null}
          </div>
        </div>

        {/* 4 Visual KPI Cards */}
        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {/* Card 1: Next Stop */}
          <div className="rounded-xl border border-white/10 bg-slate-900/65 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="font-semibold uppercase tracking-wider">Approaching Stop</span>
              <MapPinIcon className="h-4 w-4 text-tide" />
            </div>
            <p className="mt-2 truncate font-display text-xl font-bold text-white">
              {nextStopName}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              {stopCount > 0 ? `Stop ${currentStopIdx + 1} of ${stopCount}` : 'No stops configured'}
            </p>
          </div>

          {/* Card 2: ETA Countdown */}
          <div className="rounded-xl border border-white/10 bg-slate-900/65 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="font-semibold uppercase tracking-wider">Estimated Arrival</span>
              <ClockIcon className="h-4 w-4 text-moss" />
            </div>
            <p className="mt-2 font-display text-2xl font-bold text-white">
              {online ? (
                liveEta?.etaMinutes !== undefined ? (
                  <>
                    {liveEta.etaMinutes} <span className="text-sm font-normal text-slate-400">min</span>
                  </>
                ) : (
                  <span className="text-base text-slate-300">Awaiting GPS</span>
                )
              ) : (
                <span className="text-base text-slate-400">Bus Offline</span>
              )}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              {liveEta?.distanceKm ? `${liveEta.distanceKm} km to target stop` : 'Live Haversine calculation'}
            </p>
          </div>

          {/* Card 3: Schedule Adherence */}
          <div className="rounded-xl border border-white/10 bg-slate-900/65 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="font-semibold uppercase tracking-wider">Schedule Status</span>
              <RadarIcon className={`h-4 w-4 ${isDelayed ? 'text-rose-400' : 'text-moss'}`} />
            </div>
            <p
              className={`mt-2 font-display text-xl font-bold ${
                isDelayed ? 'text-rose-300' : online ? 'text-emerald-300' : 'text-slate-400'
              }`}
            >
              {online
                ? liveEta?.delayMinutes > 0
                  ? `+${liveEta.delayMinutes} min late`
                  : liveEta
                    ? 'On Schedule'
                    : 'Monitoring'
                : 'No Active Signal'}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              {bus.currentLocation
                ? `GPS: ${Number(bus.currentLocation.latitude).toFixed(4)}, ${Number(bus.currentLocation.longitude).toFixed(4)}`
                : 'Waiting for driver stream'}
            </p>
          </div>

          {/* Card 4: Visual Conic Seat Occupancy */}
          <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-slate-900/65 p-4">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <SeatIcon className="h-4 w-4 text-ember" />
                <span>Seat Capacity</span>
              </div>
              <p className="mt-2 font-display text-xl font-bold text-white">
                {seatSummary.seatsAvailable} <span className="text-xs font-normal text-slate-400">free</span>
              </p>
              <p className="mt-1 text-xs text-slate-400">
                {seatSummary.occupiedSeats}/{seatSummary.totalSeats} occupied
              </p>
            </div>

            <div
              className="occupancy-ring grid h-14 w-14 shrink-0 place-items-center text-xs font-bold text-white"
              style={{
                '--ring-color': ringColor,
                '--ring-percent': `${occupancyRatio}%`
              }}
              aria-label={`${occupancyRatio}% seats occupied`}
            >
              {occupancyRatio}%
            </div>
          </div>
        </div>
      </div>

      {/* Main Split View: Map + Vertical Route Stepper */}
      <div className={`grid gap-6 ${showMap ? 'lg:grid-cols-[1.05fr_0.95fr]' : ''}`}>
        {showMap ? (
          <div className="surface-card flex flex-col overflow-hidden p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
              <div>
                <h2 className="font-display text-lg font-bold text-white">
                  Live Corridor Map
                </h2>
                <p className="text-xs text-slate-400">
                  Real-time vehicle pin and ordered route polyline
                </p>
              </div>
              <div className="flex items-center gap-3 text-xs text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-ember" />
                  Bus
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-moss" />
                  Next Stop
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-1 w-4 rounded-full bg-tide" />
                  Route
                </span>
              </div>
            </div>

            <div className="min-h-[24rem] flex-1 overflow-hidden rounded-xl border border-white/10">
              <MapContainer
                center={[mapFocus.latitude, mapFocus.longitude]}
                zoom={13}
                className="h-full min-h-[24rem] w-full"
                scrollWheelZoom
              >
                <TileLayer
                  attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                />
                {routePositions.length > 1 ? (
                  <Polyline
                    positions={routePositions}
                    pathOptions={{ color: '#d6c7b2', weight: 4, opacity: 0.82 }}
                  />
                ) : null}
                {(bus.stops || []).map((stop, index) => {
                  if (!stop.coordinates?.latitude || !stop.coordinates?.longitude) {
                    return null;
                  }

                  const isCurrent = index === currentStopIdx;
                  const passed = isStopPassed(index, bus);

                  return (
                    <CircleMarker
                      key={stop._id || `${stopLabel(stop)}-map`}
                      center={[
                        Number(stop.coordinates.latitude),
                        Number(stop.coordinates.longitude)
                      ]}
                      radius={isCurrent ? 8 : 5}
                      pathOptions={{
                        color: isCurrent ? '#f5f2eb' : passed ? '#d6c7b2' : '#98989f',
                        fillColor: isCurrent ? '#8fb9a3' : passed ? '#d6c7b2' : '#16161a',
                        fillOpacity: 0.95,
                        weight: 2
                      }}
                    >
                      <Popup>
                        <div className="text-sm">
                          <p className="font-semibold">{stopLabel(stop)}</p>
                          <p>{isCurrent ? 'Approaching next' : passed ? 'Completed stop' : 'Upcoming stop'}</p>
                        </div>
                      </Popup>
                    </CircleMarker>
                  );
                })}
                {bus.currentLocation ? (
                  <Marker
                    position={[
                      Number(bus.currentLocation.latitude),
                      Number(bus.currentLocation.longitude)
                    ]}
                    icon={busMarkerIcon}
                  >
                    <Popup>
                      <div className="space-y-1 text-sm">
                        <p className="font-semibold">{bus.busNumber}</p>
                        <p>Next: {nextStopName}</p>
                      </div>
                    </Popup>
                  </Marker>
                ) : null}
                <MapViewport focus={mapFocus} />
              </MapContainer>
            </div>
          </div>
        ) : null}

        {/* Vertical Route Stepper */}
        <div className="surface-card p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
            <div>
              <h2 className="font-display text-lg font-bold text-white">
                Vertical Route Timeline
              </h2>
              <p className="text-xs text-slate-400">
                Stop-by-stop progression and scheduled arrivals
              </p>
            </div>
            <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-semibold text-slate-300">
              {stopCount} Stations
            </span>
          </div>

          {stopCount > 0 ? (
            <div className="custom-scrollbar relative mt-6 max-h-[32rem] overflow-y-auto pl-11 pr-2">
              <div className="absolute left-[1.35rem] top-3 h-[calc(100%-1.5rem)] w-1 rounded-full bg-white/10" />
              <div
                className="absolute left-[1.35rem] top-3 w-1 rounded-full bg-gradient-to-b from-moss to-tide transition-all duration-500"
                style={{ height: `calc(${progressPercent}% - 0.75rem)` }}
              />

              {bus.stops.map((stop, index) => {
                const label = stopLabel(stop);
                const isNextStop =
                  liveEta?.nextStopName === label || (!liveEta?.nextStopName && index === currentStopIdx);
                const passed = isStopPassed(index, bus);
                const schedule = bus.schedules?.find((item) => Number(item.stopSequence) === index);
                const estimatedText =
                  isNextStop && liveEta?.etaMinutes !== undefined
                    ? `In ${liveEta.etaMinutes} min`
                    : passed
                      ? 'Departed'
                      : 'Scheduled';

                return (
                  <div key={stop._id || `${label}-${index}`} className="relative pb-4 last:pb-0">
                    {/* Stepper Node */}
                    <span
                      className={`absolute -left-[2.1rem] top-2.5 grid h-7 w-7 place-items-center rounded-full border text-[10px] font-bold transition ${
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

                    {/* Stop Row Card */}
                    <div
                      className={`rounded-xl border px-4 py-3 transition ${
                        isNextStop
                          ? 'border-tide/50 bg-tide/10 shadow-sm'
                          : passed
                            ? 'border-white/5 bg-white/[0.02] opacity-75'
                            : 'border-white/10 bg-slate-900/60'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <p className={`text-sm font-semibold ${isNextStop ? 'text-white' : passed ? 'text-slate-300' : 'text-white'}`}>
                            {label}
                          </p>
                          {index === 0 ? (
                            <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] uppercase text-slate-300">
                              Origin
                            </span>
                          ) : index === stopCount - 1 ? (
                            <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] uppercase text-slate-300">
                              Terminal
                            </span>
                          ) : null}
                        </div>

                        <div className="flex items-center gap-2">
                          {schedule?.arrivalTime ? (
                            <span className="rounded-md border border-white/10 bg-black/30 px-2 py-0.5 font-mono text-[11px] text-slate-300">
                              {schedule.arrivalTime}
                            </span>
                          ) : null}
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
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
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="mt-4 rounded-xl border border-dashed border-white/10 bg-black/20 p-6 text-center text-sm text-slate-400">
              No ordered route stops are assigned to this vehicle yet.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
