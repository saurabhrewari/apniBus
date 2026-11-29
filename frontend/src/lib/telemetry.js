const OFFLINE_QUEUE_KEY = 'apnibus.offlineTelemetryQueue';
const MAX_OFFLINE_POINTS = 100;
const MIN_EMIT_INTERVAL_MS = 3000;
const MIN_EMIT_DISTANCE_METERS = 20;
const MAX_ACCEPTABLE_ACCURACY_METERS = 150;

function toRad(deg) {
  return (deg * Math.PI) / 180;
}

export function distanceMeters(first, second) {
  if (!first || !second) {
    return Infinity;
  }

  const R = 6371000;
  const dLat = toRad(second.latitude - first.latitude);
  const dLon = toRad(second.longitude - first.longitude);
  const lat1 = toRad(first.latitude);
  const lat2 = toRad(second.latitude);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;

  return 2 * R * Math.asin(Math.sqrt(Math.min(1, Math.max(0, a))));
}

/**
 * Filters noisy cell-tower fixes and throttles redundant stationary GPS pings
 * to protect driver phone battery and cellular data on long highway shifts.
 */
export function shouldTransmitFix(nextPoint, lastSentPoint, lastSentAtMs, nowMs = Date.now()) {
  if (
    Number.isFinite(Number(nextPoint?.accuracyMeters)) &&
    Number(nextPoint.accuracyMeters) > MAX_ACCEPTABLE_ACCURACY_METERS
  ) {
    return { transmit: false, reason: 'low-accuracy' };
  }

  if (!lastSentPoint || !lastSentAtMs) {
    return { transmit: true, reason: 'initial' };
  }

  const elapsedMs = nowMs - lastSentAtMs;
  const movedMeters = distanceMeters(lastSentPoint, nextPoint);

  if (elapsedMs >= MIN_EMIT_INTERVAL_MS) {
    return { transmit: true, reason: 'interval' };
  }

  if (movedMeters >= MIN_EMIT_DISTANCE_METERS && elapsedMs >= 1000) {
    return { transmit: true, reason: 'distance' };
  }

  return { transmit: false, reason: 'throttled' };
}

export function readOfflineQueue() {
  try {
    const raw = window.localStorage.getItem(OFFLINE_QUEUE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function enqueueOfflinePoint(point) {
  try {
    const queue = readOfflineQueue();
    queue.push(point);
    const trimmed = queue.slice(-MAX_OFFLINE_POINTS);
    window.localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(trimmed));
    return trimmed.length;
  } catch {
    return 0;
  }
}

export function clearOfflineQueue() {
  try {
    window.localStorage.removeItem(OFFLINE_QUEUE_KEY);
  } catch {
    // Ignore storage quota / private mode failures
  }
}

export async function acquireScreenWakeLock() {
  try {
    if (typeof navigator !== 'undefined' && 'wakeLock' in navigator && navigator.wakeLock?.request) {
      return await navigator.wakeLock.request('screen');
    }
  } catch {
    // Wake Lock can be denied on low-battery or unsupported browsers; fail gracefully
  }
  return null;
}

export async function releaseScreenWakeLock(sentinel) {
  try {
    if (sentinel && !sentinel.released) {
      await sentinel.release();
    }
  } catch {
    // Ignore already-released sentinel errors
  }
}

export async function readBatteryPercent() {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.getBattery === 'function') {
      const battery = await navigator.getBattery();
      if (Number.isFinite(battery?.level)) {
        return Math.round(battery.level * 100);
      }
    }
  } catch {
    // Ignore unsupported Battery Status API
  }
  return null;
}
