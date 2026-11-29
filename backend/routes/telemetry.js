const crypto = require('crypto');
const express = require('express');
const Bus = require('../models/Bus');
const Trip = require('../models/Trip');
const { optionalAuth } = require('../middleware/auth');
const { sendError, sendSuccess } = require('../utils/apiResponse');
const { recordAudit } = require('../utils/audit');
const { processTelemetryPoint } = require('../utils/telemetryProcessor');

const router = express.Router();

function hasValidTelemetryApiKey(req) {
    const configuredKey = String(process.env.TELEMETRY_API_KEY || '').trim();
    if (!configuredKey) {
        return false;
    }

    const providedKey = String(
        req.headers['x-api-key'] || req.headers['x-telemetry-key'] || req.query.key || ''
    ).trim();

    if (!providedKey) {
        return false;
    }

    const expectedBuf = Buffer.from(configuredKey);
    const providedBuf = Buffer.from(providedKey);
    return expectedBuf.length === providedBuf.length && crypto.timingSafeEqual(expectedBuf, providedBuf);
}

function authorizeTelemetryRequest(req, res, next) {
    optionalAuth(req, res, () => {
        const strictAuth = String(process.env.REQUIRE_AUTH || '').toLowerCase() === 'true';
        const validApiKey = hasValidTelemetryApiKey(req);
        const validUser = req.user && ['driver', 'authority'].includes(req.user.role);

        if (strictAuth && !validApiKey && !validUser) {
            return sendError(
                res,
                'Telemetry authentication required (provide x-api-key or driver/authority Bearer token)',
                401
            );
        }

        req.telemetryAuthMode = validApiKey ? 'api-key' : validUser ? req.user.role : 'open';
        return next();
    });
}

function authorizeBusForRequest(req) {
    return (bus) => {
        if (req.telemetryAuthMode === 'api-key' || req.telemetryAuthMode === 'authority' || req.telemetryAuthMode === 'open') {
            return true;
        }

        if (req.user?.role === 'driver') {
            return Boolean(
                req.user.driverId &&
                bus.assignedDriverId &&
                String(req.user.driverId) === String(bus.assignedDriverId)
            );
        }

        return false;
    };
}

/**
 * POST /api/telemetry/ingest
 * Industry-standard JSON telemetry ingestion for hardware GPS trackers (AIS-140 / Teltonika / IoT)
 * and mobile app HTTP fallback.
 */
router.post('/ingest', authorizeTelemetryRequest, async (req, res) => {
    try {
        const io = req.app.get('io');
        const deviceSource = req.telemetryAuthMode === 'api-key' ? 'hardware-gps' : 'driver-app';
        const result = await processTelemetryPoint({
            io,
            data: req.body,
            authorizeBus: authorizeBusForRequest(req),
            deviceSource,
            broadcast: true
        });

        if (!result.ok) {
            return sendError(res, result.error, result.statusCode || 400);
        }

        return sendSuccess(res, { telemetry: result.payload }, 'Telemetry ingested');
    } catch (error) {
        console.error('Telemetry ingest error:', error.message);
        return sendError(res, 'Server Error');
    }
});

/**
 * GET & POST /api/telemetry/osmand
 * Traccar / OsmAnd protocol compatible endpoint for off-the-shelf GPS hardware & mobile trackers:
 * ?id=HR47-1001&lat=28.205&lon=76.796&speed=42&bearing=115&batt=90&hdop=12&timestamp=...
 */
async function handleOsmAnd(req, res) {
    try {
        const source = { ...req.query, ...req.body };
        const io = req.app.get('io');
        // OsmAnd sends speed in knots (1 knot = 1.852 km/h) unless speedKmph is explicitly passed
        const speedKmph = source.speedKmph !== undefined
            ? Number(source.speedKmph)
            : source.speed !== undefined
                ? Number(source.speed) * 1.852
                : undefined;

        const result = await processTelemetryPoint({
            io,
            data: {
                deviceId: source.id || source.deviceId || source.imei,
                busNumber: source.busNumber,
                latitude: source.lat ?? source.latitude,
                longitude: source.lon ?? source.longitude,
                speedKmph,
                heading: source.bearing ?? source.heading,
                accuracyMeters: source.accuracy ?? source.hdop,
                batteryPercent: source.batt ?? source.batteryPercent,
                ignitionOn: source.ignition !== undefined ? String(source.ignition) === 'true' || String(source.ignition) === '1' : undefined,
                capturedAt: source.timestamp ? new Date(Number(source.timestamp) > 1e12 ? Number(source.timestamp) : Number(source.timestamp) * 1000) : new Date()
            },
            authorizeBus: authorizeBusForRequest(req),
            deviceSource: 'hardware-gps',
            broadcast: true
        });

        if (!result.ok) {
            return sendError(res, result.error, result.statusCode || 400);
        }

        return res.status(200).json({ success: true, busNumber: result.payload.busNumber });
    } catch (error) {
        console.error('OsmAnd telemetry error:', error.message);
        return sendError(res, 'Server Error');
    }
}

router.get('/osmand', authorizeTelemetryRequest, handleOsmAnd);
router.post('/osmand', authorizeTelemetryRequest, handleOsmAnd);

/**
 * POST /api/telemetry/batch
 * Flushes buffered GPS readings collected during highway cellular dead zones.
 * Processes points chronologically so distance/odometer/history stay accurate,
 * and broadcasts the freshest reading live to passengers & authority.
 */
router.post('/batch', authorizeTelemetryRequest, async (req, res) => {
    try {
        const points = Array.isArray(req.body.points) ? req.body.points.slice(0, 100) : [];
        if (points.length === 0) {
            return sendError(res, 'points array with at least one telemetry reading is required', 400);
        }

        const io = req.app.get('io');
        const ordered = [...points].sort((a, b) => {
            const ta = new Date(a.capturedAt || 0).getTime();
            const tb = new Date(b.capturedAt || 0).getTime();
            return ta - tb;
        });

        let accepted = 0;
        let filtered = 0;
        let latestPayload = null;

        for (let index = 0; index < ordered.length; index += 1) {
            const isLast = index === ordered.length - 1;
            const result = await processTelemetryPoint({
                io,
                data: ordered[index],
                authorizeBus: authorizeBusForRequest(req),
                deviceSource: 'batch-sync',
                broadcast: isLast
            });

            if (result.ok) {
                accepted += 1;
                latestPayload = result.payload;
            } else if (result.filtered) {
                filtered += 1;
            } else if (result.statusCode === 403 || result.statusCode === 404) {
                return sendError(res, result.error, result.statusCode);
            }
        }

        return sendSuccess(
            res,
            {
                totalReceived: ordered.length,
                accepted,
                filtered,
                latest: latestPayload
            },
            `Synced ${accepted} buffered GPS readings`
        );
    } catch (error) {
        console.error('Telemetry batch sync error:', error.message);
        return sendError(res, 'Server Error');
    }
});

/**
 * POST /api/telemetry/sos
 * Safety-critical Emergency SOS trigger from driver cockpit or hardware panic button (AIS-140 SOS).
 */
router.post('/sos', authorizeTelemetryRequest, async (req, res) => {
    try {
        const busNumber = String(req.body.busNumber || '').trim();
        const message = String(req.body.message || 'Emergency SOS triggered by vehicle').trim().slice(0, 300);
        if (!busNumber) {
            return sendError(res, 'busNumber is required for SOS alert', 400);
        }

        const bus = await Bus.findOne({ busNumber });
        if (!bus) {
            return sendError(res, 'Bus not found', 404);
        }

        if (!authorizeBusForRequest(req)(bus)) {
            return sendError(res, 'Not authorized to trigger SOS for this vehicle', 403);
        }

        const latitude = Number(req.body.latitude ?? bus.currentLocation?.latitude);
        const longitude = Number(req.body.longitude ?? bus.currentLocation?.longitude);
        const location = Number.isFinite(latitude) && Number.isFinite(longitude)
            ? { latitude, longitude }
            : bus.currentLocation || null;

        await Trip.findOneAndUpdate(
            { bus: bus._id, status: 'running' },
            { $inc: { sosAlertCount: 1 }, $set: { lastSeenAt: new Date() } },
            { sort: { startedAt: -1 } }
        );

        await recordAudit({
            req,
            actorId: req.user?.driverId || req.user?.id || bus.assignedDriverId || 'vehicle-sos',
            actorRole: req.user?.role || 'driver',
            action: 'safety.sos',
            entityType: 'Bus',
            entityId: bus._id,
            entityLabel: bus.busNumber,
            metadata: { message, location }
        });

        const alertPayload = {
            type: 'sos',
            busNumber: bus.busNumber,
            routeNumber: bus.routeId || null,
            driverId: bus.assignedDriverId || null,
            message,
            location,
            timestamp: new Date().toISOString()
        };

        const io = req.app.get('io');
        if (io) {
            io.emit('fleet-sos', alertPayload);
            io.emit('fleet-alert', alertPayload);
        }

        return sendSuccess(res, { alert: alertPayload }, 'Emergency SOS alert dispatched', 201);
    } catch (error) {
        console.error('SOS alert error:', error.message);
        return sendError(res, 'Server Error');
    }
});

module.exports = router;
