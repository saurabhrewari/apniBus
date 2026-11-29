import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from '../lib/router';
import { io } from 'socket.io-client';
import api, { AUTH_TOKEN_KEY, clearAuthToken, getAuthToken } from '../lib/api';
import { getSeatSummary, mergeLiveBus, normalizeBus, stopLabel } from '../lib/bus';
import {
  acquireScreenWakeLock,
  clearOfflineQueue,
  enqueueOfflinePoint,
  readBatteryPercent,
  readOfflineQueue,
  releaseScreenWakeLock,
  shouldTransmitFix
} from '../lib/telemetry';
import { SOCKET_URL } from '../config';
import AppNavbar from '../components/AppNavbar';
import { SpeedGaugeArc } from '../components/LuxuryVisuals';
import {
  AlertIcon,
  BusIcon,
  CheckCircleIcon,
  LiveDot,
  MapPinIcon,
  RadarIcon,
  RefreshIcon,
  RouteIcon,
  SeatIcon,
  SeatOccupancyBar,
  SteeringIcon
} from '../components/UiIcons';

const defaultStatus = 'Select your assigned bus and route, then tap Start Trip.';

function isStopPassed(index, bus) {
  const currentIndex = Number(bus?.currentStopIndex) || 0;
  return index < currentIndex;
}

function getProgressPercent(bus, stopCount) {
  if (stopCount <= 1) {
    return 0;
  }

  const currentIndex = Math.min(Number(bus?.currentStopIndex) || 0, stopCount - 1);
  return Math.round((currentIndex / (stopCount - 1)) * 100);
}

export default function DriverPage() {
  const socketRef = useRef(null);
  const watchIdRef = useRef(null);
  const wakeLockRef = useRef(null);
  const lastSentPointRef = useRef(null);
  const lastSentAtRef = useRef(0);
  const batteryPercentRef = useRef(null);
  const lastTimestampRef = useRef('');

  const [buses, setBuses] = useState([]);
  const [routes, setRoutes] = useState([]);
  const [driverId, setDriverId] = useState('');
  const [driverPin, setDriverPin] = useState('');
  const [authMode, setAuthMode] = useState('login');
  const [newDriverPin, setNewDriverPin] = useState('');
  const [authNotice, setAuthNotice] = useState('');
  const [isDriverUnlocked, setIsDriverUnlocked] = useState(false);
  const [selectedBusNumber, setSelectedBusNumber] = useState('');
  const [selectedRouteNumber, setSelectedRouteNumber] = useState('');
  const [isSharing, setIsSharing] = useState(false);
  const [status, setStatus] = useState(defaultStatus);
  const [connectionState, setConnectionState] = useState('offline');
  const [lastLocation, setLastLocation] = useState(null);
  const [speedKmph, setSpeedKmph] = useState(null);
  const [seatState, setSeatState] = useState(null);
  const [error, setError] = useState('');

  async function loadBuses() {
    try {
      const response = await api.get('/api/buses');
      const normalizedBuses = (response.data || []).map(normalizeBus);
      setBuses(normalizedBuses);
      setError('');

      if (!selectedBusNumber && normalizedBuses.length > 0) {
        setSelectedBusNumber(normalizedBuses[0].busNumber);
        setSeatState(getSeatSummary(normalizedBuses[0]));
        setSelectedRouteNumber(
          normalizedBuses[0].route?.routeNumber || normalizedBuses[0].routeId || ''
        );
      }
    } catch (loadError) {
      console.error(loadError);
      setError('Could not load buses. Make sure the backend is running.');
    }
  }

  async function loadRoutes() {
    try {
      const response = await api.get('/api/data/routes');
      setRoutes(response.data || []);
    } catch (loadError) {
      console.error(loadError);
      setError('Could not load routes. Add routes in MongoDB or through /api/data/routes.');
    }
  }

  useEffect(() => {
    if (isDriverUnlocked) {
      loadBuses();
      loadRoutes();
    }
  }, [isDriverUnlocked]);

  useEffect(() => {
    const token = getAuthToken();
    if (!token) {
      return;
    }

    api
      .get('/api/users/me')
      .then((response) => {
        if (response.data.user?.role === 'driver') {
          setDriverId(response.data.user.driverId || response.data.user.email || '');
          setIsDriverUnlocked(true);
        } else {
          clearAuthToken();
        }
      })
      .catch(() => {
        clearAuthToken();
      });
  }, []);

  // Re-acquire Screen Wake Lock if driver unlocks screen / returns to tab during active shift
  useEffect(() => {
    if (!isSharing) {
      return undefined;
    }

    async function handleVisibilityChange() {
      if (document.visibilityState === 'visible' && isSharing) {
        wakeLockRef.current = await acquireScreenWakeLock();
      }
    }

    async function handleNetworkOnline() {
      const queued = readOfflineQueue();
      if (queued.length === 0) {
        return;
      }

      if (socketRef.current?.connected) {
        socketRef.current.emit('batch-locations', { points: queued });
        clearOfflineQueue();
        setStatus(`Synced ${queued.length} buffered GPS fixes.`);
      } else {
        try {
          await api.post('/api/telemetry/batch', { points: queued });
          clearOfflineQueue();
          setStatus(`Synced ${queued.length} buffered GPS fixes.`);
        } catch {
          // Will retry on next reconnect
        }
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('online', handleNetworkOnline);
    readBatteryPercent().then((level) => {
      batteryPercentRef.current = level;
    });

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('online', handleNetworkOnline);
    };
  }, [isSharing]);

  useEffect(() => {
    return () => {
      stopTrip(true);
    };
  }, []);

  function flushOfflineQueueOverSocket(socket) {
    const queued = readOfflineQueue();
    if (queued.length > 0 && socket?.connected) {
      socket.emit('batch-locations', { points: queued });
      clearOfflineQueue();
      setStatus(`Reconnected · synced ${queued.length} buffered GPS fixes.`);
    }
  }

  function ensureSocket() {
    if (socketRef.current) {
      if (!socketRef.current.connected) {
        socketRef.current.connect();
      }

      return socketRef.current;
    }

    const socket = io(SOCKET_URL, {
      transports: ['websocket', 'polling'],
      auth: {
        token: getAuthToken()
      },
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000
    });

    socket.on('connect', () => {
      setConnectionState('online');
      setError('');
      flushOfflineQueueOverSocket(socket);
    });

    socket.on('batch-synced', (payload) => {
      if (payload?.synced > 0) {
        setStatus(`Live GPS active · ${payload.synced} offline points recovered.`);
      }
    });

    socket.on('disconnect', () => {
      setConnectionState('offline');
    });

    socket.on('connect_error', () => {
      setConnectionState('offline');
      setError('Socket connection failed. Check the backend server and try again.');
    });

    socket.on('location-error', (payload) => {
      setError(payload?.msg || 'Location update failed.');
      setStatus('Unable to sync this location update.');
    });

    socket.on('check-in-confirmed', (payload) => {
      setStatus(payload?.landmark || 'Manual stop check-in synced.');
      if (payload?.busNumber === selectedBusNumber) {
        setBuses((currentBuses) =>
          currentBuses.map((bus) =>
            bus.busNumber === payload.busNumber ? mergeLiveBus(bus, payload) : bus
          )
        );
      }
    });

    socket.on('seat-updated', (payload) => {
      if (payload?.busNumber === selectedBusNumber) {
        setSeatState(getSeatSummary(payload));
        setStatus('Seat availability synced.');
      }
    });

    socket.on('bus-state', (payload) => {
      if (payload?.busNumber === selectedBusNumber) {
        setSeatState(getSeatSummary(payload));
        setBuses((currentBuses) =>
          currentBuses.map((bus) =>
            bus.busNumber === payload.busNumber ? mergeLiveBus(bus, payload) : bus
          )
        );
      }
    });

    socket.on('route-location', (payload) => {
      if (payload?.busNumber === selectedBusNumber) {
        setBuses((currentBuses) =>
          currentBuses.map((bus) =>
            bus.busNumber === payload.busNumber ? mergeLiveBus(bus, payload) : bus
          )
        );
      }
    });

    socketRef.current = socket;
    return socket;
  }

  function stopTrip(silent = false) {
    if (socketRef.current && selectedBusNumber) {
      socketRef.current.emit('stop-trip', {
        driverId: driverId.trim(),
        busNumber: selectedBusNumber,
        routeNumber: selectedRouteNumber
      });
    }

    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }

    releaseScreenWakeLock(wakeLockRef.current);
    wakeLockRef.current = null;
    lastSentPointRef.current = null;
    lastSentAtRef.current = 0;

    if (socketRef.current) {
      socketRef.current.disconnect();
      socketRef.current = null;
    }

    setIsSharing(false);
    setConnectionState('offline');

    if (!silent) {
      setStatus('Trip stopped. Location sharing is off.');
    }
  }

  function startTrip() {
    if (!driverId.trim()) {
      setError('Please enter your driver ID first.');
      return;
    }

    if (!selectedBusNumber) {
      setError('Please select a bus first.');
      return;
    }

    if (!selectedRouteNumber) {
      setError('Please select a Route ID first.');
      return;
    }

    if (!navigator.geolocation) {
      setError('Geolocation is not supported in this browser.');
      return;
    }

    if (watchIdRef.current !== null) {
      setStatus('Location is already sharing...');
      return;
    }

    setError('');
    setStatus('Acquiring GPS satellite lock...');
    setIsSharing(true);

    acquireScreenWakeLock().then((sentinel) => {
      wakeLockRef.current = sentinel;
    });
    readBatteryPercent().then((level) => {
      batteryPercentRef.current = level;
    });

    const socket = ensureSocket();

    watchIdRef.current = navigator.geolocation.watchPosition(
      (position) => {
        const nowMs = Date.now();
        const payload = {
          driverId: driverId.trim(),
          busNumber: selectedBusNumber,
          routeNumber: selectedRouteNumber,
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          heading: Number.isFinite(position.coords.heading) ? position.coords.heading : null,
          accuracyMeters: Number.isFinite(position.coords.accuracy)
            ? Math.round(position.coords.accuracy)
            : null,
          batteryPercent: batteryPercentRef.current,
          capturedAt: new Date(nowMs).toISOString(),
          speedKmph: Number.isFinite(position.coords.speed)
            ? Math.max(0, position.coords.speed * 3.6)
            : null
        };

        const gate = shouldTransmitFix(
          payload,
          lastSentPointRef.current,
          lastSentAtRef.current,
          nowMs
        );
        if (!gate.transmit) {
          return;
        }

        lastSentPointRef.current = payload;
        lastSentAtRef.current = nowMs;
        lastTimestampRef.current = new Date(nowMs).toLocaleTimeString();
        setLastLocation(payload);
        setSpeedKmph(payload.speedKmph);

        if (socket.connected && navigator.onLine !== false) {
          setStatus('Live GPS stream active.');
          socket.emit('send-location', payload);
        } else {
          const bufferedCount = enqueueOfflinePoint(payload);
          setStatus(`Offline · buffered ${bufferedCount} GPS fix${bufferedCount === 1 ? '' : 'es'} locally.`);
        }
      },
      (geoError) => {
        console.error(geoError);
        setError(geoError.message);
        setStatus('Location permission failed or GPS is unavailable.');
        stopTrip(true);
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 0
      }
    );
  }

  const selectedBus = useMemo(
    () => buses.find((bus) => bus.busNumber === selectedBusNumber) || null,
    [buses, selectedBusNumber]
  );

  const selectedRoute = useMemo(
    () =>
      routes.find((route) => route.routeNumber === selectedRouteNumber) ||
      selectedBus?.route ||
      null,
    [routes, selectedBus, selectedRouteNumber]
  );

  const routeStops = selectedRoute?.stops?.length ? selectedRoute.stops : selectedBus?.stops || [];
  const nextStopIndex = Math.min(
    Number(selectedBus?.currentStopIndex) || 0,
    Math.max(routeStops.length - 1, 0)
  );
  const nextStop = routeStops[nextStopIndex];
  const seats = seatState || getSeatSummary(selectedBus);
  const progressPercent = getProgressPercent(selectedBus, routeStops.length);
  const eta = selectedBus?.eta || selectedBus?.lastEta;

  useEffect(() => {
    if (selectedBus) {
      setSeatState(getSeatSummary(selectedBus));
    }
  }, [
    selectedBus?._id,
    selectedBus?.occupiedSeats,
    selectedBus?.seatsAvailable,
    selectedBus?.totalSeats
  ]);

  function manualCheckIn() {
    if (!socketRef.current || !selectedBusNumber || !routeStops.length) {
      setError('Start the trip before using manual check-in.');
      return;
    }

    const checkedIndex = Math.max(nextStopIndex, 0);
    socketRef.current.emit('manual-check-in', {
      busNumber: selectedBusNumber,
      routeNumber: selectedRouteNumber,
      stopIndex: checkedIndex
    });
    setStatus(`Checked in at ${stopLabel(routeStops[checkedIndex])}.`);
  }

  function updateSeats(deltaOrValue, mode = 'delta') {
    if (!socketRef.current || !selectedBusNumber) {
      setError('Start the trip before updating seats.');
      return;
    }

    const payload = {
      busNumber: selectedBusNumber,
      routeNumber: selectedRouteNumber,
      totalSeats: seats.totalSeats
    };

    if (mode === 'value') {
      payload.occupiedSeats = deltaOrValue;
    } else {
      payload.delta = deltaOrValue;
    }

    socketRef.current.emit('seat-update', payload);
  }

  function unlockDriver(event) {
    event.preventDefault();
    setAuthNotice('');
    if (!driverId.trim() || !driverPin.trim()) {
      setError('Driver ID and PIN are required.');
      return;
    }

    if (authMode === 'reset') {
      if (!newDriverPin.trim()) {
        setError('Please enter your new security PIN (8+ chars, letters & numbers).');
        return;
      }

      api
        .post('/api/users/reset-password', {
          driverId: driverId.trim(),
          currentPassword: driverPin,
          newPassword: newDriverPin
        })
        .then(() => {
          setError('');
          setDriverPin('');
          setNewDriverPin('');
          setAuthMode('login');
          setAuthNotice('PIN updated successfully! Sign in with your new PIN.');
        })
        .catch((resetError) => {
          const details = resetError.response?.data?.errors;
          setError(
            Array.isArray(details) && details.length
              ? details.join('. ')
              : resetError.response?.data?.msg || 'Could not update PIN.'
          );
        });
      return;
    }

    api
      .post('/api/users/login', {
        email: driverId.includes('@') ? driverId : `${driverId}@apnibus.local`,
        password: driverPin
      })
      .then((response) => {
        if (response.data.user?.role && response.data.user.role !== 'driver') {
          setError('This account is not a driver account.');
          return;
        }
        if (response.data.token) {
          window.localStorage.setItem(AUTH_TOKEN_KEY, response.data.token);
        }
        setError('');
        setIsDriverUnlocked(true);
      })
      .catch((loginError) => {
        setIsDriverUnlocked(false);
        setError(loginError.response?.data?.msg || 'Driver ID or password is incorrect.');
      });
  }

  function logout() {
    stopTrip(true);
    clearAuthToken();
    setIsDriverUnlocked(false);
    setDriverPin('');
    setBuses([]);
    setRoutes([]);
    setStatus(defaultStatus);
    setError('');
  }

  if (!isDriverUnlocked) {
    return (
      <div className="min-h-screen bg-ink text-mist">
        <AppNavbar roleLabel="Driver Authentication" roleAccent="text-moss" />

        <main className="bg-grid-pattern mx-auto grid min-h-[calc(100vh-4.5rem)] max-w-md content-center px-4 py-10">
          <form onSubmit={unlockDriver} className="surface-card relative overflow-hidden p-7">
            <div className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-tide/50 to-transparent" />

            <div className="flex items-center gap-3.5">
              <span className="grid h-12 w-12 place-items-center rounded-2xl border border-moss/30 bg-moss/15 text-moss">
                <SteeringIcon className="h-6 w-6" />
              </span>
              <div>
                <p className="text-[11px] font-medium uppercase tracking-[0.22em] text-tide">
                  Driver Console
                </p>
                <h1 className="font-display text-2xl font-semibold text-[#f5f5f7]">
                  Sign in
                </h1>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-slate-900/90 p-1">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('login');
                  setError('');
                  setAuthNotice('');
                }}
                className={`rounded-lg py-2 text-xs font-semibold transition ${
                  authMode === 'login' ? 'bg-white/12 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('reset');
                  setError('');
                  setAuthNotice('');
                }}
                className={`rounded-lg py-2 text-xs font-semibold transition ${
                  authMode === 'reset' ? 'bg-white/12 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Change / Reset PIN
              </button>
            </div>

            <div className="mt-5 grid gap-4">
              <label className="grid gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                <span>Driver ID or Email</span>
                <input
                  value={driverId}
                  onChange={(event) => setDriverId(event.target.value)}
                  placeholder="DRIVER_001"
                  autoComplete="username"
                  className="input-field"
                />
              </label>

              <label className="grid gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                <span>{authMode === 'reset' ? 'Current Security PIN' : 'Security PIN / Password'}</span>
                <input
                  value={driverPin}
                  onChange={(event) => setDriverPin(event.target.value)}
                  type="password"
                  placeholder="••••••••"
                  autoComplete="current-password"
                  className="input-field"
                />
              </label>

              {authMode === 'reset' ? (
                <label className="grid gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                  <span>New Security PIN (8+ chars, letters &amp; numbers)</span>
                  <input
                    value={newDriverPin}
                    onChange={(event) => setNewDriverPin(event.target.value)}
                    type="password"
                    placeholder="NewPin12345"
                    autoComplete="new-password"
                    className="input-field"
                  />
                </label>
              ) : null}
            </div>

            {authNotice ? (
              <div className="mt-4 flex items-center gap-2 rounded-xl border border-moss/30 bg-moss/10 px-3.5 py-2.5 text-xs text-emerald-100">
                <CheckCircleIcon className="h-4 w-4 shrink-0 text-moss" />
                <span>{authNotice}</span>
              </div>
            ) : null}

            {error ? (
              <div className="mt-4 flex items-center gap-2 rounded-xl border border-rose-400/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-100">
                <AlertIcon className="h-4 w-4 shrink-0 text-rose-300" />
                <span>{error}</span>
              </div>
            ) : null}

            <button type="submit" className="btn-primary-moss mt-6 w-full py-3.5">
              <span>{authMode === 'reset' ? 'Update Driver PIN' : 'Unlock Driver Cockpit'}</span>
            </button>

            <div className="mt-5 border-t border-white/10 pt-4 text-center">
              <Link to="/" className="text-xs font-medium text-slate-400 hover:text-white">
                ← Return to Role Gateway
              </Link>
            </div>
          </form>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-ink text-mist">
      <AppNavbar
        roleLabel={`Driver Cockpit · ${driverId || 'Operator'}`}
        roleAccent="text-moss"
        connectionState={connectionState}
        connectionLabel={`Socket ${connectionState}`}
        actions={
          <>
            <button
              type="button"
              onClick={() => {
                loadBuses();
                loadRoutes();
              }}
              className="btn-secondary text-xs"
            >
              <RefreshIcon className="h-3.5 w-3.5" />
              <span>Sync Fleet</span>
            </button>
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center justify-center rounded-xl border border-rose-400/30 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-100 transition hover:bg-rose-500/20"
            >
              Log out
            </button>
          </>
        }
      />

      <main className="mx-auto grid max-w-7xl gap-6 px-4 py-6 sm:px-6 lg:px-8">
        {/* Top Live Shift Status Bar */}
        <section className="surface-card relative overflow-hidden p-5">
          <div
            className={`absolute inset-x-0 top-0 h-1 ${
              isSharing
                ? 'bg-gradient-to-r from-moss via-tide to-moss'
                : 'bg-gradient-to-r from-slate-700 to-slate-800'
            }`}
          />
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-center gap-4">
              <span
                className={`grid h-12 w-12 shrink-0 place-items-center rounded-2xl border ${
                  isSharing
                    ? 'border-moss/40 bg-moss/15 text-moss'
                    : 'border-white/10 bg-white/5 text-slate-400'
                }`}
              >
                <RadarIcon className={`h-6 w-6 ${isSharing ? 'animate-pulse' : ''}`} />
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-moss">
                    {isSharing ? 'Broadcasting Live GPS' : 'Shift Standby'}
                  </span>
                  {selectedBusNumber ? (
                    <span className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 font-mono text-xs text-white">
                      {selectedBusNumber}
                    </span>
                  ) : null}
                </div>
                <h1 className="mt-1 font-display text-xl font-bold text-white sm:text-2xl">
                  {status}
                </h1>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {lastLocation ? (
                <div className="rounded-xl border border-white/10 bg-slate-900/80 px-3.5 py-2 font-mono text-xs text-slate-300">
                  <span>
                    {lastLocation.latitude.toFixed(4)}, {lastLocation.longitude.toFixed(4)}
                  </span>
                  <span className="ml-2 text-slate-500">({lastTimestampRef.current})</span>
                </div>
              ) : (
                <span className="rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2 text-xs text-slate-400">
                  No GPS packets sent yet
                </span>
              )}
            </div>
          </div>

          {error ? (
            <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-rose-400/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-100">
              <AlertIcon className="h-4 w-4 shrink-0 text-rose-300" />
              <span>{error}</span>
            </div>
          ) : null}
        </section>

        {/* Main Cockpit Grid */}
        <section className="grid gap-6 lg:grid-cols-12">
          {/* Left Column: Assignment & Trip Stream Controls */}
          <div className="surface-card flex flex-col justify-between p-6 lg:col-span-5">
            <div>
              <div className="flex items-center gap-3 border-b border-white/10 pb-4">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-tide/15 text-tide">
                  <BusIcon className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="font-display text-lg font-bold text-white">
                    Vehicle &amp; Route Setup
                  </h2>
                  <p className="text-xs text-slate-400">
                    Bind your shift to an active bus and route corridor
                  </p>
                </div>
              </div>

              <div className="mt-5 grid gap-4">
                <label className="grid gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                  <span>Operator ID</span>
                  <input
                    value={driverId}
                    onChange={(event) => setDriverId(event.target.value)}
                    disabled={isSharing}
                    placeholder="DRIVER_001"
                    className="input-field disabled:opacity-60"
                  />
                </label>

                <label className="grid gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                  <span>Assigned Bus</span>
                  <select
                    value={selectedBusNumber}
                    onChange={(event) => {
                      const nextBus = buses.find((bus) => bus.busNumber === event.target.value);
                      setSelectedBusNumber(event.target.value);
                      setSelectedRouteNumber(
                        nextBus?.route?.routeNumber || nextBus?.routeId || selectedRouteNumber
                      );
                    }}
                    disabled={isSharing}
                    className="input-field disabled:opacity-60"
                  >
                    <option value="">Choose a bus</option>
                    {buses.map((bus) => (
                      <option key={bus._id} value={bus.busNumber}>
                        {bus.busNumber} {bus.routeId ? `(${bus.routeId})` : ''}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="grid gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                  <span>Assigned Route Corridor</span>
                  <select
                    value={selectedRouteNumber}
                    onChange={(event) => setSelectedRouteNumber(event.target.value)}
                    disabled={isSharing}
                    className="input-field disabled:opacity-60"
                  >
                    <option value="">Choose a route</option>
                    {routes.map((route) => (
                      <option key={route._id} value={route.routeNumber}>
                        {route.routeNumber}: {route.origin} → {route.destination}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>

            <div className="mt-6 grid gap-3 border-t border-white/10 pt-5 sm:grid-cols-2">
              <button
                type="button"
                onClick={startTrip}
                disabled={isSharing || buses.length === 0}
                className="btn-primary-moss py-4 text-base"
              >
                <RadarIcon className="h-5 w-5" />
                <span>Start Trip</span>
              </button>
              <button
                type="button"
                onClick={() => stopTrip()}
                disabled={!isSharing}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-rose-500 px-5 py-4 text-base font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <span>Stop Trip</span>
              </button>
            </div>
          </div>

          {/* Right Column: Live Driving Telemetry & Seat Occupancy Controller */}
          <div className="grid gap-6 lg:col-span-7">
            {/* Speed & Target Stop Check-In Card */}
            <div className="surface-card p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-4">
                <div className="flex items-center gap-2.5">
                  <RouteIcon className="h-5 w-5 text-tide" />
                  <h2 className="font-display text-lg font-bold text-white">
                    Live Driving HUD &amp; Stop Check-In
                  </h2>
                </div>
                <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-semibold text-slate-300">
                  {progressPercent}% route completed
                </span>
              </div>

              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                {/* Radial SVG Speedometer Gauge Card */}
                <div className="flex items-center rounded-2xl border border-white/[0.07] bg-white/[0.02] p-4">
                  <SpeedGaugeArc speedKmph={speedKmph} />
                </div>

                {/* Target Stop Card */}
                <div className="rounded-2xl border border-tide/30 bg-tide/10 p-4">
                  <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-tide">
                    <span>Next Stop</span>
                    <MapPinIcon className="h-4 w-4" />
                  </div>
                  <p className="mt-2 truncate font-display text-xl font-semibold text-[#f5f5f7]">
                    {nextStop ? stopLabel(nextStop) : 'Select route'}
                  </p>
                  <p className="mt-0.5 text-xs text-[#c7c7cc]">
                    {routeStops.length > 0
                      ? `${nextStopIndex + 1} / ${routeStops.length}`
                      : '—'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={manualCheckIn}
                disabled={!isSharing || !nextStop}
                className="btn-primary-tide mt-4 w-full py-4 text-base"
              >
                <CheckCircleIcon className="h-5 w-5" />
                <span>
                  {nextStop
                    ? `Confirm Arrival at ${stopLabel(nextStop)}`
                    : 'Manual Stop Check-In'}
                </span>
              </button>
            </div>

            {/* Interactive Seat Counter Card */}
            <div className="surface-card p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
                <div className="flex items-center gap-2.5">
                  <SeatIcon className="h-5 w-5 text-ember" />
                  <div>
                    <h2 className="font-display text-lg font-bold text-white">
                      Live Passenger Occupancy
                    </h2>
                    <p className="text-xs text-slate-400">
                      Tap +1 / -1 as passengers board or alight
                    </p>
                  </div>
                </div>

                <span
                  className={`rounded-full px-3 py-1 text-xs font-semibold ${
                    seats.seatStatus === 'Full'
                      ? 'bg-rose-500/15 text-rose-200'
                      : 'bg-moss/15 text-emerald-200'
                  }`}
                >
                  {seats.seatsAvailable} seats available · {seats.seatStatus}
                </span>
              </div>

              <div className="mt-5 grid items-center gap-4 sm:grid-cols-[1fr_auto]">
                <SeatOccupancyBar
                  occupied={seats.occupiedSeats}
                  total={seats.totalSeats}
                />

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => updateSeats(-1)}
                    disabled={!isSharing || seats.occupiedSeats <= 0}
                    className="grid h-12 w-16 place-items-center rounded-xl border border-white/15 bg-white/10 font-display text-lg font-bold text-white transition hover:bg-white/20 disabled:opacity-40"
                    aria-label="Decrease occupied seats by 1"
                  >
                    -1
                  </button>
                  <button
                    type="button"
                    onClick={() => updateSeats(1)}
                    disabled={!isSharing || seats.occupiedSeats >= seats.totalSeats}
                    className="grid h-12 w-16 place-items-center rounded-xl bg-moss font-display text-lg font-bold text-slate-950 transition hover:brightness-110 disabled:opacity-40"
                    aria-label="Increase occupied seats by 1"
                  >
                    +1
                  </button>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 border-t border-white/10 pt-4">
                <button
                  type="button"
                  onClick={() => updateSeats(0, 'value')}
                  disabled={!isSharing}
                  className="btn-secondary py-2 text-xs"
                >
                  Reset Empty (0/{seats.totalSeats})
                </button>
                <button
                  type="button"
                  onClick={() => updateSeats(seats.totalSeats, 'value')}
                  disabled={!isSharing}
                  className="inline-flex items-center justify-center rounded-xl border border-rose-400/30 bg-rose-500/10 px-4 py-2 text-xs font-semibold text-rose-100 transition hover:bg-rose-500/20 disabled:opacity-40"
                >
                  Mark Full ({seats.totalSeats}/{seats.totalSeats})
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Bottom Stop-by-Stop Corridor Progression */}
        <section className="surface-card p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.24em] text-moss">
                Corridor Line
              </p>
              <h2 className="mt-1 font-display text-xl font-bold text-white">
                Stop-by-stop route progression
              </h2>
            </div>
            <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-semibold text-slate-300">
              {routeStops.length} stops
            </span>
          </div>

          {routeStops.length ? (
            <div className="custom-scrollbar relative mt-6 max-h-96 overflow-y-auto pl-11 pr-2">
              <div className="absolute left-[1.35rem] top-3 h-[calc(100%-1.5rem)] w-1 rounded-full bg-white/10" />
              <div
                className="absolute left-[1.35rem] top-3 w-1 rounded-full bg-gradient-to-b from-moss to-tide transition-all duration-500"
                style={{ height: `calc(${progressPercent}% - 0.75rem)` }}
              />

              {routeStops.map((stop, index) => {
                const passed = isStopPassed(index, selectedBus);
                const isNextStop = index === nextStopIndex;
                const label = stopLabel(stop);
                const estimatedText =
                  isNextStop && eta?.etaMinutes !== undefined
                    ? `${eta.etaMinutes} min`
                    : passed
                      ? 'Completed'
                      : 'Upcoming';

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
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-3 ${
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
                          {isNextStop
                            ? `Active target · ${eta?.status || 'En route'}`
                            : passed
                              ? 'Departed stop'
                              : 'Scheduled stop'}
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
              Select a route with stops to view the live corridor progression line.
            </p>
          )}
        </section>
      </main>
    </div>
  );
}
