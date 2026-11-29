import { useEffect, useState } from 'react';
import { Link, useSearchParams } from '../lib/router';
import { io } from 'socket.io-client';
import RouteDetails from '../components/RouteDetails';
import AppNavbar from '../components/AppNavbar';
import { AlertIcon, BusIcon, RefreshIcon, SearchIcon } from '../components/UiIcons';
import api from '../lib/api';
import { CACHED_ROUTE_KEY, cacheRoute, mergeLiveBus, normalizeBus, readJson } from '../lib/bus';
import { SOCKET_URL } from '../config';

export default function LiveStatusPage() {
  const [searchParams] = useSearchParams();
  const busNumber = searchParams.get('bus') || '';
  const [bus, setBus] = useState(() => normalizeBus(readJson(CACHED_ROUTE_KEY, null)));
  const [status, setStatus] = useState('Syncing live bus telemetry...');
  const [connectionState, setConnectionState] = useState('connecting');
  const [error, setError] = useState('');

  async function loadBus() {
    if (!busNumber) {
      setError('No bus selected. Choose a bus from Search Results.');
      return;
    }

    try {
      const response = await api.get('/api/search', { params: { query: busNumber } });
      const selected =
        (response.data.results || [])
          .map(normalizeBus)
          .find((item) => item.busNumber === busNumber) ||
        normalizeBus(response.data.results?.[0]);

      if (selected) {
        setBus(selected);
        cacheRoute(selected);
        setStatus('Live route telemetry synchronized.');
        setError('');
      } else {
        setStatus('No bus found for this number.');
      }
    } catch (loadError) {
      console.error(loadError);
      setError('Could not load live status. Make sure the backend is running.');
    }
  }

  useEffect(() => {
    loadBus();
  }, [busNumber]);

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
      setError('Real-time socket connection interrupted. Showing last cached state.');
    });

    const applyUpdate = (payload) => {
      if (payload?.busNumber !== busNumber) {
        return;
      }

      setBus((current) => {
        const updated = mergeLiveBus(current, payload);
        cacheRoute(updated);
        return updated;
      });
      setStatus(`Live GPS update synced at ${new Date().toLocaleTimeString()}`);
    };

    socket.on('route-location', applyUpdate);
    socket.on('broadcast-location', applyUpdate);
    socket.on('update-location', applyUpdate);
    socket.on('bus-state', applyUpdate);

    return () => {
      socket.disconnect();
    };
  }, [bus?.routeNumber, bus?.routeId, busNumber]);

  return (
    <div className="min-h-screen bg-ink text-mist">
      <AppNavbar
        roleLabel="Live Bus Telemetry"
        roleAccent="text-tide"
        connectionState={connectionState}
        connectionLabel={`Socket ${connectionState}`}
        actions={
          <>
            <button type="button" onClick={loadBus} className="btn-secondary text-xs">
              <RefreshIcon className="h-3.5 w-3.5" />
              <span>Sync</span>
            </button>
            <Link to="/search-results" className="btn-secondary text-xs">
              <BusIcon className="h-3.5 w-3.5 text-tide" />
              <span>Results</span>
            </Link>
            <Link to="/passenger" className="btn-secondary text-xs">
              <SearchIcon className="h-3.5 w-3.5 text-moss" />
              <span>New Search</span>
            </Link>
          </>
        }
      />

      <main className="mx-auto grid max-w-7xl gap-6 px-4 py-6 sm:px-6 lg:px-8">
        {error ? (
          <div className="flex items-center gap-3 rounded-2xl border border-rose-400/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-100">
            <AlertIcon className="h-5 w-5 shrink-0 text-rose-300" />
            <span>{error}</span>
          </div>
        ) : null}

        <RouteDetails bus={bus} statusText={status} onRefresh={loadBus} />
      </main>
    </div>
  );
}
