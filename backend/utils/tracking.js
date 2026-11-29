const DEFAULT_AVERAGE_SPEED_KMPH = 32;
const MIN_EFFECTIVE_SPEED_KMPH = 10;
const MAX_EFFECTIVE_SPEED_KMPH = 95;
const MAX_PLAUSIBLE_VEHICLE_SPEED_KMPH = 160;
const MAX_ACCEPTABLE_ACCURACY_METERS = 200;
const EARTH_RADIUS_KM = 6371;
const STOP_REACHED_THRESHOLD_KM = 0.25; // 250m realistic bus-stand geofence radius
const ROAD_DETOUR_FACTOR = 1.18; // Accounts for road curvature over straight-line Haversine

function toRadians(value) {
    return (Number(value) * Math.PI) / 180;
}

function haversineDistanceKm(from, to) {
    if (!from || !to) {
        return null;
    }

    const lat1 = Number(from.latitude);
    const lon1 = Number(from.longitude);
    const lat2 = Number(to.latitude);
    const lon2 = Number(to.longitude);

    if (![lat1, lon1, lat2, lon2].every(Number.isFinite)) {
        return null;
    }

    const deltaLat = toRadians(lat2 - lat1);
    const deltaLon = toRadians(lon2 - lon1);
    const phi1 = toRadians(lat1);
    const phi2 = toRadians(lat2);

    const a =
        Math.sin(deltaLat / 2) ** 2 +
        Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLon / 2) ** 2;

    return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(Math.min(1, Math.max(0, a))));
}

/**
 * Exponential Moving Average (EMA) speed smoother.
 * Prevents traffic lights / toll stops from causing erratic ETA spikes while still
 * responding smoothly to sustained congestion or highway cruising.
 */
function smoothSpeedKmph(previousSpeedKmph, sampleSpeedKmph) {
    const prev = Number.isFinite(Number(previousSpeedKmph)) && Number(previousSpeedKmph) >= MIN_EFFECTIVE_SPEED_KMPH
        ? Math.min(Number(previousSpeedKmph), MAX_EFFECTIVE_SPEED_KMPH)
        : DEFAULT_AVERAGE_SPEED_KMPH;

    const sample = Number(sampleSpeedKmph);
    if (!Number.isFinite(sample) || sample < 3) {
        // Stationary / traffic stop: decay gently toward min cruising floor rather than dropping to 0
        return Number(Math.max(MIN_EFFECTIVE_SPEED_KMPH, prev * 0.92).toFixed(1));
    }

    const clampedSample = Math.min(Math.max(sample, MIN_EFFECTIVE_SPEED_KMPH), MAX_EFFECTIVE_SPEED_KMPH);
    return Number((prev * 0.7 + clampedSample * 0.3).toFixed(1));
}

/**
 * Filters out cell-tower triangulation glitches and impossible GPS teleportation jumps.
 */
function isPlausibleGpsReading({
    previousLocation,
    previousTimestamp,
    nextLocation,
    nextTimestamp = new Date(),
    accuracyMeters
}) {
    if (
        accuracyMeters !== undefined &&
        accuracyMeters !== null &&
        Number.isFinite(Number(accuracyMeters)) &&
        Number(accuracyMeters) > MAX_ACCEPTABLE_ACCURACY_METERS
    ) {
        return {
            valid: false,
            reason: `GPS accuracy too low (${Math.round(Number(accuracyMeters))}m)`
        };
    }

    if (!previousLocation || !previousTimestamp) {
        return { valid: true, distanceKm: 0, impliedSpeedKmph: null };
    }

    const distanceKm = haversineDistanceKm(previousLocation, nextLocation);
    if (distanceKm === null) {
        return { valid: false, reason: 'Invalid GPS coordinates' };
    }

    const deltaMs = new Date(nextTimestamp).getTime() - new Date(previousTimestamp).getTime();
    if (!Number.isFinite(deltaMs) || deltaMs <= 0) {
        return { valid: true, distanceKm: 0, impliedSpeedKmph: null };
    }

    const deltaHours = deltaMs / 3600000;
    const impliedSpeedKmph = deltaHours > 0 ? distanceKm / deltaHours : 0;

    // Only reject large teleportation spikes (> 0.5 km jump implying > 160 km/h)
    if (distanceKm > 0.5 && impliedSpeedKmph > MAX_PLAUSIBLE_VEHICLE_SPEED_KMPH) {
        return {
            valid: false,
            distanceKm,
            impliedSpeedKmph: Number(impliedSpeedKmph.toFixed(1)),
            reason: `Implausible GPS jump (${distanceKm.toFixed(2)} km at ${Math.round(impliedSpeedKmph)} km/h)`
        };
    }

    return {
        valid: true,
        distanceKm,
        impliedSpeedKmph: Number(impliedSpeedKmph.toFixed(1))
    };
}

function getStopName(stop) {
    return stop?.stopName || stop?.name || 'Stop';
}

function getStopCoordinates(stop) {
    if (!stop?.coordinates) {
        return null;
    }

    const latitude = Number(stop.coordinates.latitude);
    const longitude = Number(stop.coordinates.longitude);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        return null;
    }

    return { latitude, longitude };
}

/**
 * Signed minutes until scheduled clock time (HH:MM).
 * Negative values represent a scheduled arrival that already passed (bus is late).
 * Handles midnight rollover cleanly within a 6-hour past / 12-hour future window.
 */
function minutesUntilClockTime(clockTime, now = new Date()) {
    if (!clockTime || typeof clockTime !== 'string') {
        return null;
    }

    const [hoursText, minutesText] = clockTime.split(':');
    const hours = Number(hoursText);
    const minutes = Number(minutesText);

    if (!Number.isInteger(hours) || !Number.isInteger(minutes) || hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
        return null;
    }

    const scheduled = new Date(now);
    scheduled.setHours(hours, minutes, 0, 0);

    let diffMinutes = Math.round((scheduled.getTime() - now.getTime()) / 60000);

    // Scheduled > 6 hours earlier -> belongs to tomorrow's service cycle
    if (diffMinutes < -360) {
        diffMinutes += 1440;
    } else if (diffMinutes > 720) {
        // Scheduled > 12 hours ahead around midnight -> belonged to last night's delayed bus
        diffMinutes -= 1440;
    }

    return diffMinutes;
}

function calculateDelayMinutes(etaMinutes, schedule, now = new Date()) {
    const scheduledMinutes = minutesUntilClockTime(schedule?.arrivalTime, now);

    if (scheduledMinutes === null || etaMinutes === null) {
        return 0;
    }

    return Math.max(0, Math.round(etaMinutes - scheduledMinutes));
}

/**
 * Automatically advances stop progression when the bus enters a stop geofence
 * OR recovers gracefully if cellular coverage dropped while passing an intermediate stop.
 */
function resolveNextStopIndex(stops, location, currentStopIndex) {
    const safeIndex = Math.min(Math.max(Number(currentStopIndex) || 0, 0), stops.length - 1);

    // 1. Check if vehicle is inside any downstream stop geofence (handles skipped GPS pings)
    for (let index = stops.length - 1; index >= safeIndex; index -= 1) {
        const stopCoords = getStopCoordinates(stops[index]);
        const distance = haversineDistanceKm(location, stopCoords);
        if (distance !== null && distance <= STOP_REACHED_THRESHOLD_KM) {
            return Math.min(index + 1, stops.length - 1);
        }
    }

    // 2. Auto-recover if bus clearly bypassed safeIndex and is closer to a subsequent stop along the corridor
    if (safeIndex < stops.length - 1) {
        const currentCoords = getStopCoordinates(stops[safeIndex]);
        const nextCoords = getStopCoordinates(stops[safeIndex + 1]);
        const distToCurrent = haversineDistanceKm(location, currentCoords);
        const distToNext = haversineDistanceKm(location, nextCoords);
        const segmentLength = haversineDistanceKm(currentCoords, nextCoords);

        if (
            distToCurrent !== null &&
            distToNext !== null &&
            segmentLength !== null &&
            segmentLength > 0.5 &&
            distToNext < distToCurrent &&
            distToNext < segmentLength * 0.85
        ) {
            // Vehicle is well between safeIndex and safeIndex+1 heading forward
            return safeIndex + 1;
        }
    }

    return safeIndex;
}

function calculateEtaForBus(bus, schedules = [], currentLocation = null, now = new Date()) {
    const stops = Array.isArray(bus?.stops) ? bus.stops : [];
    const location = currentLocation || bus?.currentLocation;

    if (!location || stops.length === 0) {
        return null;
    }

    const nextStopIndex = resolveNextStopIndex(stops, location, bus.currentStopIndex);
    const nextStop = stops[nextStopIndex];
    const nextCoordinates = getStopCoordinates(nextStop);
    const straightDistanceKm = haversineDistanceKm(location, nextCoordinates);

    if (straightDistanceKm === null) {
        return null;
    }

    const roadDistanceKm = straightDistanceKm * ROAD_DETOUR_FACTOR;
    const rawSpeed = Number(bus.averageSpeedKmph) || DEFAULT_AVERAGE_SPEED_KMPH;
    const speedKmph = Math.min(Math.max(rawSpeed, MIN_EFFECTIVE_SPEED_KMPH), MAX_EFFECTIVE_SPEED_KMPH);
    const etaMinutes = Math.max(1, Math.round((roadDistanceKm / speedKmph) * 60));
    const schedule = schedules.find((item) => Number(item.stopSequence) === nextStopIndex);
    const delayMinutes = calculateDelayMinutes(etaMinutes, schedule, now);

    // Compute cumulative ETAs for all remaining downstream stops
    const stopEtas = [];
    let cumulativeDistanceKm = roadDistanceKm;
    let anchorCoords = nextCoordinates;

    for (let index = nextStopIndex; index < stops.length; index += 1) {
        if (index > nextStopIndex) {
            const targetCoords = getStopCoordinates(stops[index]);
            const legDistance = haversineDistanceKm(anchorCoords, targetCoords);
            if (legDistance !== null) {
                cumulativeDistanceKm += legDistance * ROAD_DETOUR_FACTOR;
                anchorCoords = targetCoords;
            }
        }

        const stopEtaMinutes = Math.max(1, Math.round((cumulativeDistanceKm / speedKmph) * 60));
        stopEtas.push({
            stopIndex: index,
            stopId: stops[index]?._id,
            stopName: getStopName(stops[index]),
            distanceKm: Number(cumulativeDistanceKm.toFixed(2)),
            etaMinutes: stopEtaMinutes
        });
    }

    return {
        nextStopIndex,
        nextStopId: nextStop?._id,
        nextStopName: getStopName(nextStop),
        distanceKm: Number(roadDistanceKm.toFixed(2)),
        etaMinutes,
        speedKmph: Number(speedKmph.toFixed(1)),
        status: delayMinutes > 0 ? 'Delayed' : 'On Time',
        delayMinutes,
        scheduledArrivalTime: schedule?.arrivalTime || null,
        stopEtas,
        calculatedAt: now
    };
}

function serializeStop(stop) {
    return {
        _id: stop?._id,
        stopName: getStopName(stop),
        name: getStopName(stop),
        coordinates: stop?.coordinates || null
    };
}

module.exports = {
    DEFAULT_AVERAGE_SPEED_KMPH,
    MAX_PLAUSIBLE_VEHICLE_SPEED_KMPH,
    STOP_REACHED_THRESHOLD_KM,
    calculateDelayMinutes,
    calculateEtaForBus,
    haversineDistanceKm,
    isPlausibleGpsReading,
    minutesUntilClockTime,
    resolveNextStopIndex,
    serializeStop,
    smoothSpeedKmph
};
