const Bus = require('../models/Bus');
const LocationHistory = require('../models/LocationHistory');
const Route = require('../models/Route');
const Schedule = require('../models/Schedule');
const Trip = require('../models/Trip');
const { validateCoordinates } = require('../middleware/validate');
const { recordAudit } = require('./audit');
const {
    calculateEtaForBus,
    isPlausibleGpsReading,
    serializeStop,
    smoothSpeedKmph
} = require('./tracking');

const OVERSPEED_LIMIT_KMPH = Number(process.env.OVERSPEED_LIMIT_KMPH) || 80;

function hasEta(value) {
    return value && Number.isFinite(Number(value.etaMinutes));
}

function getRouteRoom(bus) {
    const routeKey = bus?.route?.routeNumber || bus?.routeId || bus?.routeNumber;
    return routeKey ? `route:${routeKey}` : null;
}

function getSeatSummary(bus) {
    const totalSeats = Number(bus?.totalSeats) || 0;
    const occupiedSeats = Math.min(Math.max(Number(bus?.occupiedSeats) || 0, 0), totalSeats);
    const seatsAvailable = Math.max(totalSeats - occupiedSeats, 0);

    return {
        totalSeats,
        occupiedSeats,
        seatsAvailable,
        seatStatus: seatsAvailable > 0 ? 'Available' : 'Full'
    };
}

function emitBusPayload(io, bus, payload) {
    if (!io) {
        return;
    }

    const routeRoom = getRouteRoom(bus);
    if (routeRoom) {
        io.to(routeRoom).emit('route-location', payload);
        io.to(routeRoom).emit('bus-state', payload);
    }

    io.emit('broadcast-location', payload);
    io.emit('update-location', payload);
    io.emit('fleet-state', payload);
}

function createTripCode(busNumber) {
    const cleanBusNumber = String(busNumber || 'BUS').replace(/[^a-z0-9]/gi, '').toUpperCase();
    return `${cleanBusNumber}-${Date.now().toString(36).toUpperCase()}`;
}

async function getOrStartTrip({
    bus,
    route,
    routeNumber,
    driverId,
    location,
    speedKmph,
    distanceDeltaKm = 0,
    isOverspeed = false,
    capturedAt = new Date(),
    deviceSource = 'driver-app'
}) {
    const query = {
        bus: bus._id,
        status: 'running'
    };

    let trip = await Trip.findOne(query).sort({ startedAt: -1 });
    const safeSpeed = Number.isFinite(Number(speedKmph)) && Number(speedKmph) >= 0 ? Number(speedKmph) : 0;
    const safeDelta = Number.isFinite(Number(distanceDeltaKm)) && Number(distanceDeltaKm) > 0
        ? Number(distanceDeltaKm)
        : 0;

    if (!trip) {
        trip = await Trip.create({
            tripCode: createTripCode(bus.busNumber),
            bus: bus._id,
            busNumber: bus.busNumber,
            route: route?._id || bus.route?._id || bus.route,
            routeNumber: routeNumber || route?.routeNumber || bus.routeId,
            driverId: driverId || bus.assignedDriverId,
            status: 'running',
            startedAt: capturedAt,
            lastSeenAt: capturedAt,
            lastLocation: {
                ...location,
                speedKmph: safeSpeed,
                capturedAt
            },
            lastStopIndex: bus.currentStopIndex || 0,
            locationUpdateCount: 1,
            totalDistanceKm: Number(safeDelta.toFixed(3)),
            maxSpeedKmph: Number(safeSpeed.toFixed(1)),
            overspeedAlertCount: isOverspeed ? 1 : 0,
            deviceSource
        });
        return trip;
    }

    trip.route = route?._id || trip.route || bus.route?._id || bus.route;
    trip.routeNumber = routeNumber || trip.routeNumber || route?.routeNumber || bus.routeId;
    trip.driverId = driverId || trip.driverId || bus.assignedDriverId;
    trip.lastSeenAt = capturedAt;
    trip.lastLocation = {
        ...location,
        speedKmph: safeSpeed,
        capturedAt
    };
    trip.lastStopIndex = bus.currentStopIndex || trip.lastStopIndex || 0;
    trip.locationUpdateCount = Number(trip.locationUpdateCount || 0) + 1;
    trip.totalDistanceKm = Number((Number(trip.totalDistanceKm || 0) + safeDelta).toFixed(3));
    trip.maxSpeedKmph = Number(Math.max(Number(trip.maxSpeedKmph || 0), safeSpeed).toFixed(1));
    if (isOverspeed) {
        trip.overspeedAlertCount = Number(trip.overspeedAlertCount || 0) + 1;
    }
    await trip.save();
    return trip;
}

async function recordLocationHistory({
    bus,
    trip,
    route,
    routeNumber,
    driverId,
    location,
    speedKmph,
    capturedAt = new Date()
}) {
    try {
        await LocationHistory.create({
            bus: bus._id,
            busNumber: bus.busNumber,
            route: route?._id || bus.route?._id || bus.route,
            routeNumber: routeNumber || route?.routeNumber || bus.routeId,
            driverId: driverId || bus.assignedDriverId,
            trip: trip?._id,
            location,
            speedKmph: Number.isFinite(Number(speedKmph)) && Number(speedKmph) >= 0 ? Number(speedKmph) : undefined,
            capturedAt
        });
    } catch (error) {
        console.error('Location history write failed:', error.message);
    }
}

async function findBusForTelemetry({ busId, busNumber, deviceId }) {
    let query = null;
    if (busId) {
        query = { _id: busId };
    } else if (deviceId) {
        const cleanDevice = String(deviceId).trim();
        query = {
            $or: [{ gpsDeviceId: cleanDevice }, { busNumber: cleanDevice }]
        };
    } else if (busNumber) {
        query = { busNumber: String(busNumber).trim() };
    }

    if (!query) {
        return null;
    }

    return Bus.findOne(query)
        .populate('stops')
        .populate({
            path: 'route',
            populate: { path: 'stops' }
        });
}

/**
 * Shared real-time telemetry ingestion pipeline used by:
 * 1) Driver App WebSocket (`send-location`)
 * 2) Hardware GPS / AIS-140 / Traccar HTTP (`POST /api/telemetry/ingest` & `GET /api/telemetry/osmand`)
 * 3) Offline Dead-Zone Batch Re-sync (`POST /api/telemetry/batch` & `batch-locations`)
 */
async function processTelemetryPoint({
    io,
    data = {},
    authorizeBus = null,
    deviceSource = 'driver-app',
    broadcast = true
}) {
    const {
        busId,
        busNumber,
        deviceId,
        routeNumber,
        latitude,
        longitude,
        speedKmph,
        heading,
        accuracyMeters,
        ignitionOn,
        batteryPercent,
        driverId,
        capturedAt
    } = data;

    const parsedLatitude = Number(latitude);
    const parsedLongitude = Number(longitude);

    if ((!busId && !busNumber && !deviceId) || !validateCoordinates(parsedLatitude, parsedLongitude)) {
        return {
            ok: false,
            statusCode: 400,
            error: 'busId, busNumber, or deviceId with valid latitude and longitude is required'
        };
    }

    const existingBus = await findBusForTelemetry({ busId, busNumber, deviceId });
    if (!existingBus) {
        return { ok: false, statusCode: 404, error: 'Bus not found' };
    }

    if (typeof authorizeBus === 'function') {
        const allowed = authorizeBus(existingBus);
        if (!allowed) {
            return { ok: false, statusCode: 403, error: 'Not authorized to update this vehicle' };
        }
    }

    const timestamp = capturedAt && !Number.isNaN(new Date(capturedAt).getTime())
        ? new Date(capturedAt)
        : new Date();
    const currentLocation = {
        latitude: parsedLatitude,
        longitude: parsedLongitude
    };

    // GPS accuracy & teleportation anomaly guard
    const plausibility = isPlausibleGpsReading({
        previousLocation: existingBus.currentLocation,
        previousTimestamp: existingBus.lastActiveAt,
        nextLocation: currentLocation,
        nextTimestamp: timestamp,
        accuracyMeters
    });

    if (!plausibility.valid) {
        return {
            ok: false,
            statusCode: 422,
            filtered: true,
            error: plausibility.reason
        };
    }

    const effectiveSpeedSample =
        Number.isFinite(Number(speedKmph)) && Number(speedKmph) >= 0
            ? Number(speedKmph)
            : plausibility.impliedSpeedKmph;

    const smoothedSpeed = smoothSpeedKmph(existingBus.averageSpeedKmph, effectiveSpeedSample);
    const isOverspeed =
        Number.isFinite(Number(effectiveSpeedSample)) &&
        Number(effectiveSpeedSample) > OVERSPEED_LIMIT_KMPH;
    const distanceDeltaKm =
        Number.isFinite(plausibility.distanceKm) && plausibility.distanceKm >= 0.01 && plausibility.distanceKm <= 25
            ? plausibility.distanceKm
            : 0;

    const cleanRouteNumber = routeNumber ? String(routeNumber).trim() : '';
    const route = cleanRouteNumber ? await Route.findOne({ routeNumber: cleanRouteNumber }) : null;

    const locationSet = {
        currentLocation,
        liveStatus: 'online',
        isJourneyActive: true,
        lastActiveAt: timestamp,
        averageSpeedKmph: smoothedSpeed,
        odometerKm: Number((Number(existingBus.odometerKm || 0) + distanceDeltaKm).toFixed(3))
    };

    if (Number.isFinite(Number(heading)) && Number(heading) >= 0 && Number(heading) <= 360) {
        locationSet.heading = Number(heading);
    }
    if (typeof ignitionOn === 'boolean') {
        locationSet.ignitionOn = ignitionOn;
    }
    if (Number.isFinite(Number(batteryPercent)) && Number(batteryPercent) >= 0 && Number(batteryPercent) <= 100) {
        locationSet.batteryPercent = Math.round(Number(batteryPercent));
    }
    if (Number.isFinite(Number(accuracyMeters)) && Number(accuracyMeters) >= 0) {
        locationSet.lastGpsAccuracyMeters = Math.round(Number(accuracyMeters));
    }

    if (route) {
        locationSet.route = route._id;
        locationSet.routeId = route.routeNumber;
        locationSet.stops = route.stops;
    }

    let updatedBus = await Bus.findByIdAndUpdate(
        existingBus._id,
        { $set: locationSet },
        { new: true, runValidators: true }
    )
        .populate('stops')
        .populate({
            path: 'route',
            populate: { path: 'stops' }
        });

    const trip = await getOrStartTrip({
        bus: updatedBus,
        route: updatedBus.route || route,
        routeNumber: cleanRouteNumber || undefined,
        driverId: driverId ? String(driverId).trim() : undefined,
        location: currentLocation,
        speedKmph: effectiveSpeedSample,
        distanceDeltaKm,
        isOverspeed,
        capturedAt: timestamp,
        deviceSource
    });

    await recordLocationHistory({
        bus: updatedBus,
        trip,
        route: updatedBus.route || route,
        routeNumber: cleanRouteNumber || undefined,
        driverId: driverId ? String(driverId).trim() : undefined,
        location: currentLocation,
        speedKmph: effectiveSpeedSample,
        capturedAt: timestamp
    });

    if (isOverspeed) {
        await recordAudit({
            actorId: driverId || updatedBus.assignedDriverId || deviceSource,
            actorRole: 'system',
            action: 'safety.overspeed',
            entityType: 'Bus',
            entityId: updatedBus._id,
            entityLabel: updatedBus.busNumber,
            metadata: {
                speedKmph: Number(effectiveSpeedSample),
                limitKmph: OVERSPEED_LIMIT_KMPH,
                location: currentLocation
            }
        });
    }

    const routeStops = updatedBus.route?.stops?.length ? updatedBus.route.stops : updatedBus.stops;
    const schedules = await Schedule.find({ busId: updatedBus._id })
        .sort({ stopSequence: 1 })
        .lean();
    const eta = calculateEtaForBus(
        { ...updatedBus.toObject(), stops: routeStops },
        schedules,
        updatedBus.currentLocation,
        timestamp
    );

    if (eta) {
        updatedBus = await Bus.findByIdAndUpdate(
            updatedBus._id,
            {
                $set: {
                    currentStopIndex: eta.nextStopIndex,
                    lastEta: {
                        nextStopId: eta.nextStopId,
                        nextStopName: eta.nextStopName,
                        distanceKm: eta.distanceKm,
                        etaMinutes: eta.etaMinutes,
                        status: eta.status,
                        delayMinutes: eta.delayMinutes,
                        calculatedAt: eta.calculatedAt
                    }
                }
            },
            { new: true }
        )
            .populate('stops')
            .populate({
                path: 'route',
                populate: { path: 'stops' }
            });
    }

    const currentRouteStops = updatedBus.route?.stops?.length ? updatedBus.route.stops : updatedBus.stops;
    const seatSummary = getSeatSummary(updatedBus);

    const payload = {
        busId: updatedBus._id,
        busNumber: updatedBus.busNumber,
        tripId: trip?._id,
        tripCode: trip?.tripCode,
        routeId: updatedBus.routeId,
        routeNumber: updatedBus.route?.routeNumber || updatedBus.routeId,
        routeName: updatedBus.route?.routeName,
        origin: updatedBus.route?.origin,
        destination: updatedBus.route?.destination,
        stops: currentRouteStops.map(serializeStop),
        currentStopIndex: updatedBus.currentStopIndex,
        currentLocation: updatedBus.currentLocation,
        heading: updatedBus.heading,
        speedKmph: Number.isFinite(Number(effectiveSpeedSample))
            ? Number(Number(effectiveSpeedSample).toFixed(1))
            : updatedBus.averageSpeedKmph,
        odometerKm: updatedBus.odometerKm,
        batteryPercent: updatedBus.batteryPercent,
        ignitionOn: updatedBus.ignitionOn,
        overspeedAlert: isOverspeed,
        seatsAvailable: seatSummary.seatsAvailable,
        occupiedSeats: seatSummary.occupiedSeats,
        totalSeats: seatSummary.totalSeats,
        seatStatus: seatSummary.seatStatus,
        liveStatus: updatedBus.liveStatus,
        isJourneyActive: updatedBus.isJourneyActive,
        isActive: updatedBus.isActive,
        lastActiveAt: updatedBus.lastActiveAt,
        eta: hasEta(eta) ? eta : hasEta(updatedBus.lastEta) ? updatedBus.lastEta : null,
        updatedAt: updatedBus.updatedAt
    };

    if (broadcast) {
        emitBusPayload(io, updatedBus, payload);
        if (isOverspeed && io) {
            io.emit('fleet-alert', {
                type: 'overspeed',
                busNumber: updatedBus.busNumber,
                speedKmph: payload.speedKmph,
                limitKmph: OVERSPEED_LIMIT_KMPH,
                location: currentLocation,
                timestamp
            });
        }
    }

    return {
        ok: true,
        payload,
        bus: updatedBus,
        trip
    };
}

module.exports = {
    OVERSPEED_LIMIT_KMPH,
    emitBusPayload,
    getRouteRoom,
    getSeatSummary,
    hasEta,
    processTelemetryPoint
};
