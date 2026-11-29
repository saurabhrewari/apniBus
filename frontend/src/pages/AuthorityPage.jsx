import { useEffect, useMemo, useState } from 'react';
import { Link } from '../lib/router';
import { io } from 'socket.io-client';
import { MapContainer, Marker, Popup, TileLayer } from 'react-leaflet';
import api, { AUTH_TOKEN_KEY, clearAuthToken } from '../lib/api';
import { busMarkerIcon } from '../components/BusMarkerIcon';
import MapViewport from '../components/MapViewport';
import AppNavbar from '../components/AppNavbar';
import {
  AlertIcon,
  ArrowRightIcon,
  BusIcon,
  CheckCircleIcon,
  ClockIcon,
  LiveDot,
  MapPinIcon,
  RadarIcon,
  RefreshIcon,
  RouteIcon,
  SearchIcon,
  SeatIcon,
  SeatOccupancyBar,
  ShieldIcon
} from '../components/UiIcons';
import { getSeatSummary, mergeLiveBus, normalizeBus } from '../lib/bus';
import { SOCKET_URL } from '../config';

const fallbackCenter = {
  latitude: 28.6139,
  longitude: 77.209
};

function stopName(stop) {
  return stop?.stopName || stop?.name || 'Stop';
}

function formatDateTime(value) {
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

function formatLocation(bus) {
  const latitude = Number(bus?.currentLocation?.latitude);
  const longitude = Number(bus?.currentLocation?.longitude);

  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return 'No GPS fix';
  }

  return `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;
}

function formatDelay(bus) {
  const eta = bus?.eta || bus?.lastEta;

  if (!eta) {
    return 'ETA pending';
  }

  if (eta.delayMinutes > 0) {
    return `+${eta.delayMinutes}m late`;
  }

  return eta.status || 'On time';
}

const workspaceTabs = [
  { id: 'overview', label: 'Overview & Live Radar', icon: RadarIcon },
  { id: 'fleet', label: 'Fleet & Assignments', icon: BusIcon },
  { id: 'network', label: 'Routes, Stops & Schedules', icon: RouteIcon },
  { id: 'operations', label: 'Operations & Audit', icon: ShieldIcon }
];

export default function AuthorityPage() {
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [newAdminPassword, setNewAdminPassword] = useState('');
  const [authMode, setAuthMode] = useState('login');
  const [authNotice, setAuthNotice] = useState('');
  const [activeTab, setActiveTab] = useState('overview');
  const [buses, setBuses] = useState([]);
  const [routes, setRoutes] = useState([]);
  const [stops, setStops] = useState([]);
  const [schedules, setSchedules] = useState([]);
  const [users, setUsers] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [dataQuality, setDataQuality] = useState(null);
  const [recentTrips, setRecentTrips] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [activeInsightKey, setActiveInsightKey] = useState('active');
  const [filter, setFilter] = useState('');
  const [busSortBy, setBusSortBy] = useState('number');
  const [busPage, setBusPage] = useState(1);
  const [status, setStatus] = useState('Synchronizing fleet command data...');
  const [error, setError] = useState('');
  const [assignmentDrafts, setAssignmentDrafts] = useState({});
  const [operatorForm, setOperatorForm] = useState({
    name: '',
    driverId: '',
    email: '',
    password: '',
    role: 'driver'
  });
  const [busForm, setBusForm] = useState({
    busNumber: '',
    model: '',
    busType: 'Standard',
    totalSeats: 30,
    seatsAvailable: 30,
    routeNumber: '',
    assignedDriverId: ''
  });
  const [routeForm, setRouteForm] = useState({
    routeNumber: '',
    origin: '',
    destination: '',
    stopsText: '',
    distancesText: ''
  });
  const [stopForm, setStopForm] = useState({
    stopName: '',
    latitude: '',
    longitude: ''
  });
  const [scheduleForm, setScheduleForm] = useState({
    busNumber: '',
    routeNumber: '',
    rowsText: ''
  });

  async function loadData() {
    try {
      const [
        busResponse,
        routeResponse,
        stopResponse,
        scheduleResponse,
        analyticsResponse,
        dataQualityResponse,
        tripsResponse,
        auditResponse,
        usersResponse
      ] = await Promise.all([
        api.get('/api/buses'),
        api.get('/api/data/routes'),
        api.get('/api/data/stops'),
        api.get('/api/data/schedules'),
        api.get('/api/analytics/overview'),
        api.get('/api/analytics/data-quality'),
        api.get('/api/operations/trips?limit=25'),
        api.get('/api/operations/audit-logs?limit=6'),
        api.get('/api/users').catch(() => ({ data: { users: [] } }))
      ]);
      setBuses((busResponse.data || []).map(normalizeBus));
      setRoutes(routeResponse.data || []);
      setStops(stopResponse.data || []);
      setSchedules(scheduleResponse.data || []);
      setAnalytics(analyticsResponse.data || null);
      setDataQuality(dataQualityResponse.data || null);
      setRecentTrips(tripsResponse.data?.trips || []);
      setAuditLogs(auditResponse.data?.logs || []);
      setUsers(usersResponse.data?.users || []);
      setAssignmentDrafts(
        (busResponse.data || []).reduce((drafts, bus) => {
          drafts[bus._id] = {
            routeNumber: bus.route?.routeNumber || bus.routeId || '',
            assignedDriverId: bus.assignedDriverId || ''
          };
          return drafts;
        }, {})
      );
      setStatus(`Fleet data synced (${new Date().toLocaleTimeString()})`);
      setError('');
    } catch (loadError) {
      console.error(loadError);
      setError('Could not load authority data. Make sure the backend is running.');
    }
  }

  useEffect(() => {
    if (isUnlocked) {
      loadData();
    }
  }, [isUnlocked]);

  useEffect(() => {
    const token = window.localStorage.getItem(AUTH_TOKEN_KEY);
    if (!token) {
      return;
    }

    api
      .get('/api/users/me')
      .then((response) => {
        if (response.data.user?.role === 'authority') {
          setIsUnlocked(true);
          setAdminEmail(response.data.user.email || '');
        } else {
          clearAuthToken();
        }
      })
      .catch(() => {
        clearAuthToken();
      });
  }, []);

  useEffect(() => {
    if (!isUnlocked) {
      return undefined;
    }

    const socket = io(SOCKET_URL, {
      transports: ['websocket', 'polling']
    });

    const applyFleetUpdate = (payload) => {
      if (!payload?.busNumber) {
        return;
      }

      setBuses((currentBuses) => {
        let matched = false;
        const nextBuses = currentBuses.map((bus) => {
          if (bus.busNumber !== payload.busNumber) {
            return bus;
          }

          matched = true;
          return mergeLiveBus(bus, payload);
        });

        return matched ? nextBuses : [mergeLiveBus(null, payload), ...nextBuses];
      });
    };

    socket.on('fleet-state', applyFleetUpdate);
    socket.on('bus-state', applyFleetUpdate);
    socket.on('broadcast-location', applyFleetUpdate);

    return () => socket.disconnect();
  }, [isUnlocked]);

  async function unlock(event) {
    event.preventDefault();
    setAuthNotice('');
    if (!adminEmail.trim() || !adminPassword.trim()) {
      setError('Enter authority email and password.');
      return;
    }

    if (authMode === 'register') {
      try {
        const response = await api.post('/api/users/register', {
          name: adminName.trim() || 'Authority Admin',
          email: adminEmail.trim(),
          password: adminPassword,
          role: 'authority'
        });
        if (response.data.token) {
          window.localStorage.setItem(AUTH_TOKEN_KEY, response.data.token);
        }
        setIsUnlocked(true);
        setError('');
      } catch (registerError) {
        const details = registerError.response?.data?.errors;
        setError(
          Array.isArray(details) && details.length
            ? details.join('. ')
            : registerError.response?.data?.msg || 'Could not register authority account.'
        );
      }
      return;
    }

    if (authMode === 'reset') {
      if (!newAdminPassword.trim()) {
        setError('Enter a new password (8+ chars with letters and numbers).');
        return;
      }
      try {
        await api.post('/api/users/reset-password', {
          email: adminEmail.trim(),
          currentPassword: adminPassword,
          newPassword: newAdminPassword
        });
        setError('');
        setAdminPassword('');
        setNewAdminPassword('');
        setAuthMode('login');
        setAuthNotice('Password updated! Sign in with your new password.');
      } catch (resetError) {
        const details = resetError.response?.data?.errors;
        setError(
          Array.isArray(details) && details.length
            ? details.join('. ')
            : resetError.response?.data?.msg || 'Could not update password.'
        );
      }
      return;
    }

    try {
      const response = await api.post('/api/users/login', {
        email: adminEmail,
        password: adminPassword
      });
      const user = response.data.user;
      if (user?.role && user.role !== 'authority') {
        setError('This account is not an authority account.');
        return;
      }
      if (response.data.token) {
        window.localStorage.setItem(AUTH_TOKEN_KEY, response.data.token);
      }
      setIsUnlocked(true);
      setError('');
    } catch (loginError) {
      setIsUnlocked(false);
      setError(loginError.response?.data?.msg || 'This username or password is incorrect.');
    }
  }

  async function saveOperator(event) {
    event.preventDefault();
    try {
      const driverCode = operatorForm.driverId.trim();
      const email =
        operatorForm.email.trim() ||
        (driverCode ? `${driverCode}@apnibus.local` : '');

      if (!operatorForm.name.trim() || !email || !operatorForm.password) {
        setError('Operator name, ID/email, and password are required.');
        return;
      }

      await api.post('/api/users/register', {
        name: operatorForm.name.trim(),
        email,
        password: operatorForm.password,
        role: operatorForm.role,
        driverId: operatorForm.role === 'driver' ? driverCode || undefined : undefined
      });
      setStatus(`Account ${driverCode || email} registered.`);
      setOperatorForm({
        name: '',
        driverId: '',
        email: '',
        password: '',
        role: 'driver'
      });
      setError('');
      loadData();
    } catch (opError) {
      const details = opError.response?.data?.errors;
      setError(
        Array.isArray(details) && details.length
          ? details.join('. ')
          : opError.response?.data?.msg || 'Could not register operator account.'
      );
    }
  }

  function logout() {
    clearAuthToken();
    setIsUnlocked(false);
    setAdminPassword('');
    setBuses([]);
    setRoutes([]);
    setStops([]);
    setSchedules([]);
    setAnalytics(null);
    setDataQuality(null);
    setRecentTrips([]);
    setAuditLogs([]);
    setStatus('Logged out.');
    setError('');
  }

  async function saveBus(event) {
    event.preventDefault();
    try {
      await api.post('/api/buses', {
        ...busForm,
        totalSeats: Number(busForm.totalSeats),
        seatsAvailable: Number(busForm.seatsAvailable)
      });
      setStatus(`Bus ${busForm.busNumber} added.`);
      setBusForm({
        busNumber: '',
        model: '',
        busType: 'Standard',
        totalSeats: 30,
        seatsAvailable: 30,
        routeNumber: '',
        assignedDriverId: ''
      });
      loadData();
    } catch (saveError) {
      console.error(saveError);
      setError(saveError.response?.data?.msg || 'Could not save bus.');
    }
  }

  async function saveStop(event) {
    event.preventDefault();
    try {
      await api.post('/api/data/stops', {
        stopName: stopForm.stopName,
        latitude: Number(stopForm.latitude),
        longitude: Number(stopForm.longitude)
      });
      setStatus(`Stop ${stopForm.stopName} added.`);
      setStopForm({ stopName: '', latitude: '', longitude: '' });
      loadData();
    } catch (stopError) {
      console.error(stopError);
      setError(stopError.response?.data?.msg || 'Could not save stop.');
    }
  }

  async function removeStop(stopId) {
    try {
      await api.delete(`/api/data/stops/${stopId}`);
      setStatus('Stop deleted.');
      loadData();
    } catch (stopError) {
      console.error(stopError);
      setError(stopError.response?.data?.msg || 'Could not delete stop.');
    }
  }

  async function assignBus(bus) {
    try {
      const draft = assignmentDrafts[bus._id] || {};
      await api.patch(`/api/buses/${bus._id}`, {
        routeNumber: draft.routeNumber,
        assignedDriverId: draft.assignedDriverId
      });
      setStatus(`Assignment updated for ${bus.busNumber}.`);
      loadData();
    } catch (assignError) {
      console.error(assignError);
      setError('Could not update this bus assignment.');
    }
  }

  async function removeBus(busId) {
    try {
      await api.delete(`/api/buses/${busId}`);
      setStatus('Bus removed.');
      loadData();
    } catch (deleteError) {
      console.error(deleteError);
      setError('Could not remove bus.');
    }
  }

  async function toggleBus(bus) {
    try {
      await api.patch(`/api/buses/${bus._id}`, { isActive: !bus.isActive });
      setStatus(`${bus.busNumber} ${bus.isActive ? 'deactivated' : 'activated'}.`);
      loadData();
    } catch (toggleError) {
      console.error(toggleError);
      setError('Could not update bus status.');
    }
  }

  async function saveRoute(event) {
    event.preventDefault();
    try {
      const stopsList = routeForm.stopsText
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);
      const segmentDistancesKm = routeForm.distancesText
        .split(',')
        .map((item) => Number(item.trim()))
        .filter(Number.isFinite);

      await api.post('/api/data/routes', {
        routeNumber: routeForm.routeNumber,
        origin: routeForm.origin,
        destination: routeForm.destination,
        stops: stopsList,
        segmentDistancesKm
      });
      setStatus(`Route ${routeForm.routeNumber} saved.`);
      setRouteForm({
        routeNumber: '',
        origin: '',
        destination: '',
        stopsText: '',
        distancesText: ''
      });
      loadData();
    } catch (routeError) {
      console.error(routeError);
      setError(routeError.response?.data?.msg || 'Could not save route.');
    }
  }

  async function removeRoute(routeId) {
    try {
      await api.delete(`/api/data/routes/${routeId}`);
      setStatus('Route deleted.');
      loadData();
    } catch (routeError) {
      console.error(routeError);
      setError(routeError.response?.data?.msg || 'Could not delete route.');
    }
  }

  async function saveSchedule(event) {
    event.preventDefault();
    try {
      const schedulesPayload = scheduleForm.rowsText
        .split('\n')
        .map((row) => row.split(',').map((item) => item.trim()))
        .filter((parts) => parts[0] && parts[1])
        .map(([stopNameValue, arrivalTime, departureTime]) => ({
          stopName: stopNameValue,
          arrivalTime,
          departureTime: departureTime || arrivalTime
        }));

      await api.post('/api/data/schedules', {
        busNumber: scheduleForm.busNumber,
        routeNumber: scheduleForm.routeNumber,
        schedules: schedulesPayload
      });
      setStatus('Schedule saved.');
      setScheduleForm({ busNumber: '', routeNumber: '', rowsText: '' });
      loadData();
    } catch (scheduleError) {
      console.error(scheduleError);
      setError(scheduleError.response?.data?.msg || 'Could not save schedule.');
    }
  }

  const liveBuses = useMemo(
    () =>
      buses.filter(
        (bus) =>
          bus.currentLocation &&
          Number.isFinite(Number(bus.currentLocation.latitude)) &&
          Number.isFinite(Number(bus.currentLocation.longitude))
      ),
    [buses]
  );
  const mapFocus = liveBuses[0]?.currentLocation || fallbackCenter;
  const BUS_PAGE_SIZE = 5;
  const filteredBuses = useMemo(() => {
    const search = filter.trim().toLowerCase();
    const matching = !search
      ? buses
      : buses.filter((bus) =>
          [bus.busNumber, bus.routeNumber, bus.routeId, bus.assignedDriverId, bus.busType]
            .filter(Boolean)
            .some((value) => String(value).toLowerCase().includes(search))
        );

    return [...matching].sort((first, second) => {
      if (busSortBy === 'status') {
        return Number(second.liveStatus === 'online') - Number(first.liveStatus === 'online');
      }
      if (busSortBy === 'seats') {
        return getSeatSummary(second).seatsAvailable - getSeatSummary(first).seatsAvailable;
      }
      return String(first.busNumber || '').localeCompare(String(second.busNumber || ''));
    });
  }, [buses, filter, busSortBy]);

  const totalBusPages = Math.max(1, Math.ceil(filteredBuses.length / BUS_PAGE_SIZE));
  const currentBusPage = Math.min(busPage, totalBusPages);
  const paginatedBuses = useMemo(
    () =>
      filteredBuses.slice(
        (currentBusPage - 1) * BUS_PAGE_SIZE,
        currentBusPage * BUS_PAGE_SIZE
      ),
    [filteredBuses, currentBusPage]
  );

  const issueCount = dataQuality?.totalIssues ?? 0;
  const isOnlineBus = (bus) => bus.liveStatus === 'online';
  const activeBuses = buses.filter((bus) => bus.isActive);
  const onlineBuses = activeBuses.filter(isOnlineBus);
  const offlineBuses = activeBuses.filter((bus) => !isOnlineBus(bus));
  const occupiedBuses = buses.filter((bus) => getSeatSummary(bus).occupiedSeats > 0);
  const availableBuses = buses.filter((bus) => getSeatSummary(bus).seatsAvailable > 0);
  const runningTrips = recentTrips.filter((trip) => trip.status === 'running');

  function busInsight(bus) {
    const seats = getSeatSummary(bus);
    return {
      id: bus._id || bus.busNumber,
      kind: 'bus',
      title: bus.busNumber,
      subtitle: bus.routeNumber || bus.routeId || 'No route assigned',
      badge: bus.liveStatus || 'offline',
      to: `/authority/bus/${encodeURIComponent(bus.busNumber)}`,
      seats,
      meta: [
        ['Driver', bus.assignedDriverId || 'Unassigned'],
        ['Timing', formatDelay(bus)],
        ['GPS', formatLocation(bus)],
        ['Active', formatDateTime(bus.lastActiveAt)]
      ]
    };
  }

  function routeInsight(route) {
    const assignedBuses = buses.filter(
      (bus) =>
        String(bus.route?._id || bus.route) === String(route._id) ||
        bus.routeNumber === route.routeNumber ||
        bus.routeId === route.routeNumber
    );
    return {
      id: route._id,
      kind: 'route',
      title: route.routeNumber,
      subtitle: `${route.origin} → ${route.destination}`,
      badge: route.isActive ? 'active' : 'inactive',
      meta: [
        ['Buses', assignedBuses.map((bus) => bus.busNumber).join(', ') || 'None'],
        ['Drivers', assignedBuses.map((bus) => bus.assignedDriverId).filter(Boolean).join(', ') || 'None'],
        ['Stops', `${route.stops?.length || 0} stations`],
        ['Segments', (route.segmentDistancesKm || []).join(' km, ') || 'Not set']
      ]
    };
  }

  function tripInsight(trip) {
    return {
      id: trip._id,
      kind: 'trip',
      title: trip.busNumber,
      subtitle: `Route ${trip.routeNumber || 'Unassigned'} · Driver ${trip.driverId || 'Unknown'}`,
      badge: trip.status,
      to: trip.busNumber ? `/authority/bus/${encodeURIComponent(trip.busNumber)}` : null,
      meta: [
        ['Started', formatDateTime(trip.startedAt)],
        ['Last Seen', formatDateTime(trip.lastSeenAt)],
        ['GPS Pings', String(trip.locationUpdateCount || 0)],
        ['Check-ins', String(trip.manualCheckInCount || 0)]
      ]
    };
  }

  function issueInsight(issue, index, key) {
    return {
      id: `${key}-${index}`,
      kind: 'issue',
      title: issue.busNumber || issue.routeNumber || issue.stopName || issue.routeName || key,
      subtitle: key.replace(/([A-Z])/g, ' $1'),
      badge: 'Attention',
      meta: Object.entries(issue)
        .slice(0, 4)
        .map(([field, value]) => [field, String(value)])
    };
  }

  function buildInsight(key) {
    const issues = dataQuality?.issues || {};
    const issueItems = Object.entries(issues).flatMap(([issueKey, items]) =>
      items.map((item, index) => issueInsight(item, index, issueKey))
    );

    const insightMap = {
      active: {
        title: 'Active Fleet Vehicles',
        description: 'Buses currently enabled for transit operations.',
        items: activeBuses.map(busInsight)
      },
      online: {
        title: 'Live Online Buses',
        description: 'Vehicles actively streaming real-time GPS telemetry.',
        items: onlineBuses.map(busInsight)
      },
      offline: {
        title: 'Offline Fleet Vehicles',
        description: 'Enabled buses not currently transmitting a live GPS stream.',
        items: offlineBuses.map(busInsight)
      },
      routes: {
        title: 'Configured Transit Corridors',
        description: 'Routes with assigned vehicles, operators, and stop sequences.',
        items: routes.map(routeInsight)
      },
      runningTrips: {
        title: 'Active Running Trips',
        description: 'Live driver shifts currently in progress.',
        items: runningTrips.map(tripInsight)
      },
      occupied: {
        title: 'Occupied Seat Vehicles',
        description: 'Buses currently carrying onboard passengers.',
        items: occupiedBuses.map(busInsight)
      },
      available: {
        title: 'Available Capacity Vehicles',
        description: 'Buses with open seats ready for boarding.',
        items: availableBuses.map(busInsight)
      },
      quality: {
        title: 'Operations Data Quality',
        description: 'Configuration gaps affecting search, ETAs, or schedules.',
        items: issueItems
      }
    };

    return insightMap[key] || insightMap.active;
  }

  const activeInsight = buildInsight(activeInsightKey);
  const metricCards = [
    ['active', 'Active Fleet', analytics?.activeBuses ?? activeBuses.length, BusIcon, 'text-tide'],
    ['online', 'Live Online', analytics?.onlineBuses ?? onlineBuses.length, RadarIcon, 'text-moss'],
    ['offline', 'Offline', analytics?.offlineBuses ?? offlineBuses.length, ClockIcon, 'text-slate-400'],
    ['routes', 'Routes', analytics?.totalRoutes ?? routes.length, RouteIcon, 'text-sky-300'],
    ['runningTrips', 'Running Trips', analytics?.runningTrips ?? runningTrips.length, CheckCircleIcon, 'text-emerald-300'],
    [
      'occupied',
      'Seats Occupied',
      analytics?.occupiedSeats ??
        buses.reduce((sum, bus) => sum + getSeatSummary(bus).occupiedSeats, 0),
      SeatIcon,
      'text-ember'
    ],
    [
      'available',
      'Seats Free',
      analytics?.availableSeats ??
        buses.reduce((sum, bus) => sum + getSeatSummary(bus).seatsAvailable, 0),
      SeatIcon,
      'text-moss'
    ],
    ['quality', 'Health Alerts', issueCount, AlertIcon, issueCount > 0 ? 'text-amber-300' : 'text-moss']
  ];

  if (!isUnlocked) {
    return (
      <div className="min-h-screen bg-ink text-mist">
        <AppNavbar roleLabel="Authority Authentication" roleAccent="text-ember" />

        <main className="bg-grid-pattern mx-auto grid min-h-[calc(100vh-4.5rem)] max-w-md content-center px-4 py-10">
          <form onSubmit={unlock} className="surface-card relative overflow-hidden p-7">
            <div className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-tide/50 to-transparent" />

            <div className="flex items-center gap-3.5">
              <span className="grid h-12 w-12 place-items-center rounded-2xl border border-ember/30 bg-ember/15 text-ember">
                <ShieldIcon className="h-6 w-6" />
              </span>
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.24em] text-ember">
                  Authority Portal
                </p>
                <h1 className="font-display text-2xl font-bold text-white">
                  Fleet Manager Access
                </h1>
              </div>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-slate-400">
              Sign in with your authority administrator credentials to manage fleet vehicles, routes, stations, schedules, and operational quality.
            </p>

            <div className="mt-5 grid grid-cols-3 gap-1 rounded-xl border border-white/10 bg-slate-900/90 p-1">
              {[
                ['login', 'Sign In'],
                ['register', 'Bootstrap Admin'],
                ['reset', 'Reset Password']
              ].map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    setAuthMode(mode);
                    setError('');
                    setAuthNotice('');
                  }}
                  className={`rounded-lg py-2 text-xs font-semibold transition ${
                    authMode === mode ? 'bg-white/12 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="mt-5 grid gap-4">
              {authMode === 'register' ? (
                <label className="grid gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                  <span>Full Name</span>
                  <input
                    value={adminName}
                    onChange={(event) => setAdminName(event.target.value)}
                    placeholder="Authority Admin"
                    autoComplete="name"
                    className="input-field focus:border-ember/70"
                  />
                </label>
              ) : null}

              <label className="grid gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                <span>Administrator Email</span>
                <input
                  value={adminEmail}
                  onChange={(event) => setAdminEmail(event.target.value)}
                  type="email"
                  placeholder="admin@apnibus.com"
                  autoComplete="username"
                  className="input-field focus:border-ember/70"
                />
              </label>

              <label className="grid gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                <span>{authMode === 'reset' ? 'Current Password' : 'Password'}</span>
                <input
                  value={adminPassword}
                  onChange={(event) => setAdminPassword(event.target.value)}
                  type="password"
                  placeholder="••••••••"
                  autoComplete={authMode === 'register' ? 'new-password' : 'current-password'}
                  className="input-field focus:border-ember/70"
                />
              </label>

              {authMode === 'reset' ? (
                <label className="grid gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                  <span>New Password (8+ chars, letters &amp; numbers)</span>
                  <input
                    value={newAdminPassword}
                    onChange={(event) => setNewAdminPassword(event.target.value)}
                    type="password"
                    placeholder="NewAdmin12345"
                    autoComplete="new-password"
                    className="input-field focus:border-ember/70"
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

            <button type="submit" className="btn-primary-ember mt-6 w-full py-3.5">
              <span>
                {authMode === 'register'
                  ? 'Create Authority Account'
                  : authMode === 'reset'
                    ? 'Update Password'
                    : 'Enter Command Center'}
              </span>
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
        roleLabel="Authority Command Center"
        roleAccent="text-ember"
        connectionState="online"
        connectionLabel={`${onlineBuses.length} Live Buses`}
        actions={
          <>
            <button type="button" onClick={loadData} className="btn-secondary text-xs">
              <RefreshIcon className="h-3.5 w-3.5" />
              <span>Sync Data</span>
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
        {/* Top Command Header + Accessible Workspace Tab Bar */}
        <section className="surface-card overflow-hidden p-5 sm:p-6">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full border border-ember/30 bg-ember/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-ember">
                  Transit Operations Control
                </span>
                <span className="text-xs text-slate-400">{status}</span>
              </div>
              <h1 className="mt-2 font-display text-2xl font-bold text-white sm:text-3xl">
                Fleet, Corridors &amp; Real-Time Telemetry
              </h1>
            </div>

            {/* Accessible Tablist */}
            <div
              role="tablist"
              aria-label="Authority command workspaces"
              className="custom-scrollbar flex overflow-x-auto rounded-xl border border-white/10 bg-slate-900/90 p-1"
              style={{ '--tab-accent': '#f97316' }}
            >
              {workspaceTabs.map((tab) => {
                const Icon = tab.icon;
                const isSelected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    id={`tab-${tab.id}`}
                    aria-selected={isSelected}
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex shrink-0 items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                      isSelected
                        ? 'bg-white/10 text-white'
                        : 'text-slate-400 hover:bg-white/5 hover:text-slate-200'
                    }`}
                  >
                    <Icon className={`h-4 w-4 ${isSelected ? 'text-ember' : 'text-slate-400'}`} />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {error ? (
            <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-rose-400/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-100">
              <AlertIcon className="h-4 w-4 shrink-0 text-rose-300" />
              <span>{error}</span>
            </div>
          ) : null}

          {/* 8 KPI Metric Ribbon */}
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
            {metricCards.map(([key, label, value, Icon, tone]) => {
              const isSelected = activeInsightKey === key && activeTab === 'overview';
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setActiveInsightKey(key);
                    setActiveTab('overview');
                  }}
                  className={`flex flex-col justify-between rounded-xl border p-3.5 text-left transition hover:-translate-y-0.5 ${
                    isSelected
                      ? 'border-tide/70 bg-tide/15 shadow-sm'
                      : 'border-white/10 bg-slate-900/60 hover:border-white/20 hover:bg-slate-900'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      {label}
                    </span>
                    <Icon className={`h-4 w-4 shrink-0 ${tone}`} />
                  </div>
                  <p className="mt-2 font-display text-2xl font-bold text-white">{value}</p>
                </button>
              );
            })}
          </div>
        </section>

        {/* TAB 1: Overview & Live Radar */}
        {activeTab === 'overview' ? (
          <div
            role="tabpanel"
            aria-labelledby="tab-overview"
            className="grid gap-6 lg:grid-cols-[1.05fr_0.95fr]"
          >
            {/* Left: Live Fleet Radar Map */}
            <section className="surface-card flex flex-col p-5">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-white">
                    Live Fleet Radar Map
                  </h2>
                  <p className="text-xs text-slate-400">
                    Real-time GPS markers for all active vehicles
                  </p>
                </div>
                <LiveDot
                  state={liveBuses.length > 0 ? 'online' : 'offline'}
                  label={`${liveBuses.length} GPS pins active`}
                />
              </div>

              <div className="min-h-[26rem] flex-1 overflow-hidden rounded-xl border border-white/10">
                <MapContainer
                  center={[mapFocus.latitude, mapFocus.longitude]}
                  zoom={11}
                  className="h-full min-h-[26rem] w-full"
                  scrollWheelZoom
                >
                  <TileLayer
                    attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                  />
                  {liveBuses.map((bus) => (
                    <Marker
                      key={bus._id || bus.busNumber}
                      position={[
                        Number(bus.currentLocation.latitude),
                        Number(bus.currentLocation.longitude)
                      ]}
                      icon={busMarkerIcon}
                    >
                      <Popup>
                        <div className="space-y-1 text-sm">
                          <p className="font-semibold">{bus.busNumber}</p>
                          <p>{bus.route?.routeNumber || bus.routeId || 'No route'}</p>
                        </div>
                      </Popup>
                    </Marker>
                  ))}
                  <MapViewport focus={mapFocus} />
                </MapContainer>
              </div>
            </section>

            {/* Right: Visual Insight Inspector */}
            <section className="surface-card flex flex-col p-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-white">
                    {activeInsight.title}
                  </h2>
                  <p className="text-xs text-slate-400">{activeInsight.description}</p>
                </div>
                <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-semibold text-slate-300">
                  {activeInsight.items.length} records
                </span>
              </div>

              {activeInsight.items.length ? (
                <div className="custom-scrollbar mt-4 grid max-h-[28rem] gap-3 overflow-y-auto pr-1">
                  {activeInsight.items.map((item) => {
                    const Wrapper = item.to ? Link : 'div';
                    return (
                      <Wrapper
                        key={item.id}
                        to={item.to}
                        className="group rounded-xl border border-white/10 bg-slate-900/70 p-4 transition hover:border-tide/50 hover:bg-slate-900"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="font-display text-lg font-bold text-white group-hover:text-tide">
                              {item.title}
                            </p>
                            <p className="text-xs text-slate-400">{item.subtitle}</p>
                          </div>
                          <LiveDot state={item.badge} label={item.badge} />
                        </div>

                        {item.seats ? (
                          <div className="mt-3">
                            <SeatOccupancyBar
                              occupied={item.seats.occupiedSeats}
                              total={item.seats.totalSeats}
                              compact
                            />
                          </div>
                        ) : null}

                        <div className="mt-3 grid grid-cols-2 gap-2 rounded-lg border border-white/5 bg-black/25 p-2.5 text-xs">
                          {item.meta.map(([label, value]) => (
                            <div key={label} className="truncate">
                              <span className="text-slate-500">{label}: </span>
                              <span className="font-medium text-slate-200">{value}</span>
                            </div>
                          ))}
                        </div>

                        {item.to ? (
                          <div className="mt-3 flex items-center justify-end gap-1 text-xs font-semibold text-tide">
                            <span>Inspect Live Corridor</span>
                            <ArrowRightIcon className="h-3.5 w-3.5" />
                          </div>
                        ) : null}
                      </Wrapper>
                    );
                  })}
                </div>
              ) : (
                <div className="mt-4 flex flex-1 items-center justify-center rounded-xl border border-dashed border-white/10 bg-black/20 p-8 text-center text-sm text-slate-400">
                  No records currently in this category.
                </div>
              )}
            </section>
          </div>
        ) : null}

        {/* TAB 2: Fleet & Assignments */}
        {activeTab === 'fleet' ? (
          <div
            role="tabpanel"
            aria-labelledby="tab-fleet"
            className="grid gap-6 xl:grid-cols-[0.85fr_1.15fr]"
          >
            {/* Left: Add New Bus Form */}
            <form onSubmit={saveBus} className="surface-card h-fit p-6">
              <div className="flex items-center gap-3 border-b border-white/10 pb-4">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-moss/15 text-moss">
                  <BusIcon className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="font-display text-lg font-bold text-white">
                    Register Fleet Vehicle
                  </h2>
                  <p className="text-xs text-slate-400">
                    Add a bus and optionally pre-assign its corridor and operator
                  </p>
                </div>
              </div>

              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                {[
                  ['busNumber', 'Bus Plate Number', 'HR47-1001'],
                  ['model', 'Vehicle Model', 'Tata Starbus'],
                  ['busType', 'Service Class', 'AC / Standard'],
                  ['assignedDriverId', 'Driver ID', 'DRIVER_001']
                ].map(([key, label, placeholder]) => (
                  <label key={key} className="grid gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                    <span>{label}</span>
                    <input
                      value={busForm[key]}
                      placeholder={placeholder}
                      onChange={(event) =>
                        setBusForm((form) => ({ ...form, [key]: event.target.value }))
                      }
                      className="input-field"
                    />
                  </label>
                ))}

                <label className="grid gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                  <span>Total Capacity</span>
                  <input
                    value={busForm.totalSeats}
                    onChange={(event) =>
                      setBusForm((form) => ({ ...form, totalSeats: event.target.value }))
                    }
                    type="number"
                    className="input-field"
                  />
                </label>

                <label className="grid gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                  <span>Initial Available Seats</span>
                  <input
                    value={busForm.seatsAvailable}
                    onChange={(event) =>
                      setBusForm((form) => ({ ...form, seatsAvailable: event.target.value }))
                    }
                    type="number"
                    className="input-field"
                  />
                </label>

                <label className="grid gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300 sm:col-span-2">
                  <span>Assigned Route Corridor</span>
                  <select
                    value={busForm.routeNumber}
                    onChange={(event) =>
                      setBusForm((form) => ({ ...form, routeNumber: event.target.value }))
                    }
                    className="input-field"
                  >
                    <option value="">No route assigned</option>
                    {routes.map((route) => (
                      <option key={route._id} value={route.routeNumber}>
                        {route.routeNumber}: {route.origin} → {route.destination}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <button type="submit" className="btn-primary-moss mt-6 w-full py-3.5">
                <span>Add Bus to Fleet</span>
              </button>
            </form>

            {/* Right: Fleet Roster & Assignment Controls */}
            <div className="surface-card p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-white">
                    Fleet Roster &amp; Assignments
                  </h2>
                  <p className="text-xs text-slate-400">
                    Bind drivers and routes or toggle vehicle operational state
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={busSortBy}
                    onChange={(event) => {
                      setBusSortBy(event.target.value);
                      setBusPage(1);
                    }}
                    aria-label="Sort fleet buses"
                    className="rounded-xl border border-white/10 bg-slate-900 px-3 py-2 text-xs font-medium text-white outline-none focus:border-tide/60"
                  >
                    <option value="number">Sort: Bus Number</option>
                    <option value="status">Sort: Online First</option>
                    <option value="seats">Sort: Available Seats</option>
                  </select>

                  <div className="relative w-full sm:w-56">
                    <SearchIcon className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <input
                      value={filter}
                      onChange={(event) => {
                        setFilter(event.target.value);
                        setBusPage(1);
                      }}
                      placeholder="Filter buses, routes, drivers..."
                      aria-label="Filter buses, routes, drivers"
                      className="input-field py-2 pl-9 text-xs"
                    />
                  </div>
                </div>
              </div>

              <div className="custom-scrollbar mt-4 grid max-h-[36rem] gap-3 overflow-y-auto pr-1">
                {paginatedBuses.map((bus) => {
                  const seats = getSeatSummary(bus);
                  return (
                    <div
                      key={bus._id}
                      className="rounded-xl border border-white/10 bg-slate-900/70 p-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <span className="grid h-10 w-10 place-items-center rounded-xl border border-tide/30 bg-tide/10 text-tide">
                            <BusIcon className="h-5 w-5" />
                          </span>
                          <div>
                            <div className="flex items-center gap-2">
                              <Link
                                to={`/authority/bus/${encodeURIComponent(bus.busNumber)}`}
                                className="font-display text-lg font-bold text-white hover:text-tide"
                              >
                                {bus.busNumber}
                              </Link>
                              <span className="rounded bg-white/5 px-2 py-0.5 text-[11px] text-slate-300">
                                {bus.busType || 'Standard'}
                              </span>
                            </div>
                            <p className="text-xs text-slate-400">
                              Route {bus.route?.routeNumber || bus.routeId || 'Unassigned'} · Driver{' '}
                              {bus.assignedDriverId || 'Unassigned'}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <LiveDot
                            state={bus.liveStatus || 'offline'}
                            label={bus.liveStatus || 'offline'}
                          />
                          <span
                            className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                              bus.isActive
                                ? 'bg-moss/15 text-emerald-200'
                                : 'bg-white/10 text-slate-400'
                            }`}
                          >
                            {bus.isActive ? 'Enabled' : 'Disabled'}
                          </span>
                        </div>
                      </div>

                      <div className="mt-3">
                        <SeatOccupancyBar
                          occupied={seats.occupiedSeats}
                          total={seats.totalSeats}
                          compact
                        />
                      </div>

                      <div className="mt-4 grid gap-2.5 sm:grid-cols-[1fr_1fr_auto_auto_auto]">
                        <select
                          value={assignmentDrafts[bus._id]?.routeNumber || ''}
                          onChange={(event) =>
                            setAssignmentDrafts((drafts) => ({
                              ...drafts,
                              [bus._id]: {
                                ...drafts[bus._id],
                                routeNumber: event.target.value
                              }
                            }))
                          }
                          aria-label={`Assign route for ${bus.busNumber}`}
                          className="input-field py-2 text-xs"
                        >
                          <option value="">No route</option>
                          {routes.map((route) => (
                            <option key={route._id} value={route.routeNumber}>
                              {route.routeNumber}
                            </option>
                          ))}
                        </select>

                        <input
                          value={assignmentDrafts[bus._id]?.assignedDriverId || ''}
                          onChange={(event) =>
                            setAssignmentDrafts((drafts) => ({
                              ...drafts,
                              [bus._id]: {
                                ...drafts[bus._id],
                                assignedDriverId: event.target.value
                              }
                            }))
                          }
                          placeholder="Driver ID"
                          aria-label={`Assign driver for ${bus.busNumber}`}
                          className="input-field py-2 text-xs"
                        />

                        <button
                          type="button"
                          onClick={() => assignBus(bus)}
                          className="btn-primary-tide px-3.5 py-2 text-xs"
                        >
                          Save
                        </button>

                        <button
                          type="button"
                          onClick={() => toggleBus(bus)}
                          className="btn-secondary px-3 py-2 text-xs"
                        >
                          {bus.isActive ? 'Disable' : 'Enable'}
                        </button>

                        <button
                          type="button"
                          onClick={() => removeBus(bus._id)}
                          className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-100 transition hover:bg-rose-500/20"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Fleet Pagination Footer */}
              {totalBusPages > 1 ? (
                <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-4 text-xs text-slate-400">
                  <span>
                    Page {currentBusPage} of {totalBusPages} ({filteredBuses.length} vehicles)
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={currentBusPage <= 1}
                      onClick={() => setBusPage((page) => Math.max(1, page - 1))}
                      className="btn-secondary px-3 py-1.5 text-xs"
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      disabled={currentBusPage >= totalBusPages}
                      onClick={() => setBusPage((page) => Math.min(totalBusPages, page + 1))}
                      className="btn-secondary px-3 py-1.5 text-xs"
                    >
                      Next
                    </button>
                  </div>
                </div>
              ) : null}
            </div>

            {/* Operator & User Provisioning Card */}
            <form onSubmit={saveOperator} className="surface-card p-6 xl:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
                <div className="flex items-center gap-3">
                  <span className="grid h-10 w-10 place-items-center rounded-xl bg-tide/15 text-tide">
                    <ShieldIcon className="h-5 w-5" />
                  </span>
                  <div>
                    <h2 className="font-display text-lg font-bold text-white">
                      Operator &amp; Driver Account Provisioning
                    </h2>
                    <p className="text-xs text-slate-400">
                      Create driver credentials for shift consoles or register additional authority managers
                    </p>
                  </div>
                </div>
                <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-semibold text-slate-300">
                  {users.length} accounts registered
                </span>
              </div>

              <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                <label className="grid gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                  <span>Role</span>
                  <select
                    value={operatorForm.role}
                    onChange={(event) =>
                      setOperatorForm((form) => ({ ...form, role: event.target.value }))
                    }
                    className="input-field"
                  >
                    <option value="driver">Driver Operator</option>
                    <option value="authority">Authority Manager</option>
                  </select>
                </label>

                <label className="grid gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                  <span>Full Name</span>
                  <input
                    value={operatorForm.name}
                    onChange={(event) =>
                      setOperatorForm((form) => ({ ...form, name: event.target.value }))
                    }
                    placeholder="Driver One"
                    className="input-field"
                  />
                </label>

                <label className="grid gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                  <span>Driver ID (for drivers)</span>
                  <input
                    value={operatorForm.driverId}
                    onChange={(event) =>
                      setOperatorForm((form) => ({ ...form, driverId: event.target.value }))
                    }
                    placeholder="DRIVER_001"
                    disabled={operatorForm.role !== 'driver'}
                    className="input-field disabled:opacity-50"
                  />
                </label>

                <label className="grid gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                  <span>Email (optional for driver)</span>
                  <input
                    value={operatorForm.email}
                    onChange={(event) =>
                      setOperatorForm((form) => ({ ...form, email: event.target.value }))
                    }
                    placeholder="DRIVER_001@apnibus.local"
                    className="input-field"
                  />
                </label>

                <label className="grid gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                  <span>PIN / Password</span>
                  <input
                    value={operatorForm.password}
                    onChange={(event) =>
                      setOperatorForm((form) => ({ ...form, password: event.target.value }))
                    }
                    type="password"
                    placeholder="Driver12345"
                    className="input-field"
                  />
                </label>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <button type="submit" className="btn-primary-tide text-xs">
                  <span>Provision Account</span>
                </button>
                {users.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                    <span>Active operators:</span>
                    {users.slice(0, 6).map((account) => (
                      <span
                        key={account.id || account.email}
                        className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 font-mono text-[11px] text-slate-200"
                      >
                        {account.driverId || account.email} ({account.role})
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
            </form>
          </div>
        ) : null}

        {/* TAB 3: Routes, Stops & Schedules */}
        {activeTab === 'network' ? (
          <div role="tabpanel" aria-labelledby="tab-network" className="grid gap-6">
            <div className="grid gap-6 xl:grid-cols-2">
              {/* Route Studio */}
              <form onSubmit={saveRoute} className="surface-card p-6">
                <div className="flex items-center gap-3 border-b border-white/10 pb-4">
                  <span className="grid h-10 w-10 place-items-center rounded-xl bg-ember/15 text-ember">
                    <RouteIcon className="h-5 w-5" />
                  </span>
                  <div>
                    <h2 className="font-display text-lg font-bold text-white">
                      Corridor Route Designer
                    </h2>
                    <p className="text-xs text-slate-400">
                      Create or edit ordered station sequences and segment distances
                    </p>
                  </div>
                </div>

                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  <label className="grid gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                    <span>Route Code</span>
                    <input
                      value={routeForm.routeNumber}
                      placeholder="Route_101"
                      onChange={(event) =>
                        setRouteForm((form) => ({ ...form, routeNumber: event.target.value }))
                      }
                      className="input-field"
                    />
                  </label>
                  <label className="grid gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                    <span>Distances (km, comma-separated)</span>
                    <input
                      value={routeForm.distancesText}
                      onChange={(event) =>
                        setRouteForm((form) => ({ ...form, distancesText: event.target.value }))
                      }
                      placeholder="18, 24, 15"
                      className="input-field"
                    />
                  </label>
                  <label className="grid gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                    <span>Origin Station</span>
                    <input
                      value={routeForm.origin}
                      placeholder="Rewari Stand"
                      onChange={(event) =>
                        setRouteForm((form) => ({ ...form, origin: event.target.value }))
                      }
                      className="input-field"
                    />
                  </label>
                  <label className="grid gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                    <span>Destination Station</span>
                    <input
                      value={routeForm.destination}
                      placeholder="Gurgaon Bus Stand"
                      onChange={(event) =>
                        setRouteForm((form) => ({ ...form, destination: event.target.value }))
                      }
                      className="input-field"
                    />
                  </label>
                  <label className="grid gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300 sm:col-span-2">
                    <span>Ordered Stop Sequence (comma-separated)</span>
                    <input
                      value={routeForm.stopsText}
                      onChange={(event) =>
                        setRouteForm((form) => ({ ...form, stopsText: event.target.value }))
                      }
                      placeholder="Rewari Stand, Dharuhera, Manesar, Gurgaon Bus Stand"
                      className="input-field"
                    />
                  </label>
                </div>

                {stops.length > 0 ? (
                  <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
                    <span>Click to append stop:</span>
                    {stops.slice(0, 8).map((stop) => {
                      const name = stopName(stop);
                      return (
                        <button
                          key={stop._id}
                          type="button"
                          onClick={() =>
                            setRouteForm((form) => ({
                              ...form,
                              stopsText: form.stopsText ? `${form.stopsText}, ${name}` : name
                            }))
                          }
                          className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] text-slate-300 hover:border-ember/40 hover:text-white"
                        >
                          + {name}
                        </button>
                      );
                    })}
                  </div>
                ) : null}

                <button type="submit" className="btn-primary-ember mt-5 w-full">
                  <span>Save Route Corridor</span>
                </button>

                <div className="custom-scrollbar mt-5 grid max-h-60 gap-2.5 overflow-y-auto pr-1">
                  {routes.map((route) => (
                    <div
                      key={route._id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-slate-900/70 px-4 py-3"
                    >
                      <div>
                        <p className="font-display text-base font-bold text-white">
                          {route.routeNumber}
                        </p>
                        <p className="text-xs text-slate-400">
                          {route.origin} → {route.destination} · {route.stops?.length || 0} stops
                        </p>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setRouteForm({
                              routeNumber: route.routeNumber,
                              origin: route.origin,
                              destination: route.destination,
                              stopsText: (route.stops || []).map(stopName).join(', '),
                              distancesText: (route.segmentDistancesKm || []).join(', ')
                            })
                          }
                          className="btn-secondary px-3 py-1.5 text-xs"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => removeRoute(route._id)}
                          className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-100"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </form>

              {/* Stop / Station Management */}
              <form onSubmit={saveStop} className="surface-card p-6">
                <div className="flex items-center gap-3 border-b border-white/10 pb-4">
                  <span className="grid h-10 w-10 place-items-center rounded-xl bg-tide/15 text-tide">
                    <MapPinIcon className="h-5 w-5" />
                  </span>
                  <div>
                    <h2 className="font-display text-lg font-bold text-white">
                      Station &amp; Stop Registry
                    </h2>
                    <p className="text-xs text-slate-400">
                      Register geo-referenced transit stops for Haversine ETA calculations
                    </p>
                  </div>
                </div>

                <div className="mt-5 grid gap-3 sm:grid-cols-3">
                  <label className="grid gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                    <span>Station Name</span>
                    <input
                      value={stopForm.stopName}
                      placeholder="Rewari Stand"
                      onChange={(event) =>
                        setStopForm((form) => ({ ...form, stopName: event.target.value }))
                      }
                      className="input-field"
                    />
                  </label>
                  <label className="grid gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                    <span>Latitude</span>
                    <input
                      value={stopForm.latitude}
                      placeholder="28.197"
                      onChange={(event) =>
                        setStopForm((form) => ({ ...form, latitude: event.target.value }))
                      }
                      className="input-field"
                    />
                  </label>
                  <label className="grid gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                    <span>Longitude</span>
                    <input
                      value={stopForm.longitude}
                      placeholder="76.617"
                      onChange={(event) =>
                        setStopForm((form) => ({ ...form, longitude: event.target.value }))
                      }
                      className="input-field"
                    />
                  </label>
                </div>

                <button type="submit" className="btn-primary-tide mt-5 w-full">
                  <span>Add Geo-Station</span>
                </button>

                <div className="custom-scrollbar mt-5 grid max-h-72 gap-2.5 overflow-y-auto pr-1">
                  {stops.map((stop) => (
                    <div
                      key={stop._id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-slate-900/70 px-4 py-3"
                    >
                      <div className="flex items-center gap-3">
                        <MapPinIcon className="h-4 w-4 text-tide" />
                        <div>
                          <p className="text-sm font-semibold text-white">{stopName(stop)}</p>
                          <p className="font-mono text-xs text-slate-400">
                            {stop.coordinates?.latitude ?? '-'}, {stop.coordinates?.longitude ?? '-'}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeStop(stop._id)}
                        className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-100"
                      >
                        Delete
                      </button>
                    </div>
                  ))}
                </div>
              </form>
            </div>

            {/* Schedule Management */}
            <form onSubmit={saveSchedule} className="surface-card p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
                <div className="flex items-center gap-3">
                  <span className="grid h-10 w-10 place-items-center rounded-xl bg-moss/15 text-moss">
                    <ClockIcon className="h-5 w-5" />
                  </span>
                  <div>
                    <h2 className="font-display text-lg font-bold text-white">
                      Timetable &amp; Schedule Studio
                    </h2>
                    <p className="text-xs text-slate-400">
                      Define stop arrival and departure times for delay detection
                    </p>
                  </div>
                </div>
                <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-semibold text-slate-300">
                  {schedules.length} schedule rows saved
                </span>
              </div>

              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <label className="grid gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                  <span>Select Bus</span>
                  <select
                    value={scheduleForm.busNumber}
                    onChange={(event) =>
                      setScheduleForm((form) => ({ ...form, busNumber: event.target.value }))
                    }
                    className="input-field"
                  >
                    <option value="">Choose bus</option>
                    {buses.map((bus) => (
                      <option key={bus._id} value={bus.busNumber}>
                        {bus.busNumber}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="grid gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
                  <span>Select Route</span>
                  <select
                    value={scheduleForm.routeNumber}
                    onChange={(event) =>
                      setScheduleForm((form) => ({ ...form, routeNumber: event.target.value }))
                    }
                    className="input-field"
                  >
                    <option value="">Choose route</option>
                    {routes.map((route) => (
                      <option key={route._id} value={route.routeNumber}>
                        {route.routeNumber}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="grid gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300 sm:col-span-2">
                  <span>Timetable Rows (Format: Stop Name, Arrival HH:MM, Departure HH:MM)</span>
                  <textarea
                    value={scheduleForm.rowsText}
                    onChange={(event) =>
                      setScheduleForm((form) => ({ ...form, rowsText: event.target.value }))
                    }
                    placeholder={'Rewari Stand, 08:00, 08:05\nDharuhera, 08:30, 08:32'}
                    rows={4}
                    className="input-field font-mono text-xs"
                  />
                </label>
              </div>

              <button type="submit" className="btn-primary-moss mt-4 w-full sm:w-auto">
                <span>Save Timetable</span>
              </button>
            </form>
          </div>
        ) : null}

        {/* TAB 4: Operations & Audit */}
        {activeTab === 'operations' ? (
          <div role="tabpanel" aria-labelledby="tab-operations" className="grid gap-6">
            {/* Operations Data Quality Panel */}
            <section className="surface-card p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-white">
                    Operations Data Quality Audit
                  </h2>
                  <p className="text-xs text-slate-400">
                    {dataQuality?.totalIssues
                      ? `${dataQuality.totalIssues} configuration issue${dataQuality.totalIssues === 1 ? '' : 's'} detected across routes, stops, or schedules.`
                      : 'All routes, buses, stops, and schedules pass integrity checks.'}
                  </p>
                </div>
                <LiveDot
                  state={dataQuality?.status === 'healthy' ? 'healthy' : 'delayed'}
                  label={dataQuality?.status || 'checking'}
                />
              </div>

              {dataQuality?.issues ? (
                <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {Object.entries(dataQuality.issues).map(([key, items]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => {
                        setActiveInsightKey('quality');
                        setActiveTab('overview');
                      }}
                      className="rounded-xl border border-white/10 bg-slate-900/70 p-4 text-left transition hover:border-tide/50 hover:bg-slate-900"
                    >
                      <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        {key.replace(/([A-Z])/g, ' $1')}
                      </p>
                      <p className="mt-2 font-display text-2xl font-bold text-white">
                        {items.length}
                      </p>
                      {items[0] ? (
                        <p className="mt-1.5 truncate text-xs text-amber-200">
                          e.g. {items[0].busNumber || items[0].routeNumber || items[0].stopName}
                        </p>
                      ) : (
                        <p className="mt-1.5 text-xs text-emerald-300">✓ Clean</p>
                      )}
                    </button>
                  ))}
                </div>
              ) : null}
            </section>

            {/* Recent Trips & Security Audit Trail */}
            <section className="grid gap-6 xl:grid-cols-2">
              <div className="surface-card p-6">
                <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-4">
                  <div>
                    <h2 className="font-display text-lg font-bold text-white">
                      Recent Trip Sessions
                    </h2>
                    <p className="text-xs text-slate-400">
                      Driver shift lifecycle and telemetry ping counts
                    </p>
                  </div>
                  <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-semibold text-slate-300">
                    {recentTrips.length} trips
                  </span>
                </div>

                <div className="custom-scrollbar mt-4 grid max-h-96 gap-3 overflow-y-auto pr-1">
                  {recentTrips.length ? (
                    recentTrips.map((trip) => (
                      <div
                        key={trip._id}
                        className="rounded-xl border border-white/10 bg-slate-900/70 p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <p className="font-display text-base font-bold text-white">
                              {trip.busNumber}
                            </p>
                            <p className="text-xs text-slate-400">
                              {trip.routeNumber || 'No route'} · Driver {trip.driverId || 'Unknown'}
                            </p>
                          </div>
                          <LiveDot
                            state={trip.status === 'running' ? 'online' : 'offline'}
                            label={trip.status}
                          />
                        </div>
                        <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-400">
                          <span className="rounded-md bg-black/30 px-2.5 py-1">
                            {trip.locationUpdateCount || 0} GPS pings
                          </span>
                          <span className="rounded-md bg-black/30 px-2.5 py-1">
                            {trip.manualCheckInCount || 0} check-ins
                          </span>
                          <span className="rounded-md bg-black/30 px-2.5 py-1">
                            {formatDateTime(trip.startedAt)}
                          </span>
                        </div>
                      </div>
                    ))
                  ) : (
                    <p className="rounded-xl border border-dashed border-white/10 bg-black/20 p-6 text-center text-sm text-slate-400">
                      No trips recorded yet. Start a driver trip to create one.
                    </p>
                  )}
                </div>
              </div>

              <div className="surface-card p-6">
                <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-4">
                  <div>
                    <h2 className="font-display text-lg font-bold text-white">
                      Security &amp; Operations Audit Trail
                    </h2>
                    <p className="text-xs text-slate-400">
                      Recent administrative and operator actions
                    </p>
                  </div>
                  <ShieldIcon className="h-5 w-5 text-ember" />
                </div>

                <div className="custom-scrollbar mt-4 grid max-h-96 gap-3 overflow-y-auto pr-1">
                  {auditLogs.length ? (
                    auditLogs.map((log) => (
                      <div
                        key={log._id}
                        className="rounded-xl border border-white/10 bg-slate-900/70 p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono text-xs font-semibold text-white">
                            {log.action}
                          </span>
                          <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-[11px] font-semibold uppercase text-tide">
                            {log.actorRole || 'system'}
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs text-slate-400">
                          {log.entityType} · {log.entityLabel || log.entityId || 'Record'}
                        </p>
                      </div>
                    ))
                  ) : (
                    <p className="rounded-xl border border-dashed border-white/10 bg-black/20 p-6 text-center text-sm text-slate-400">
                      No audit records yet.
                    </p>
                  )}
                </div>
              </div>
            </section>
          </div>
        ) : null}
      </main>
    </div>
  );
}
