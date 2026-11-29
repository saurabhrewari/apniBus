// ============== BASIC SETUP ==============
require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const http = require('http');
const socketio = require('socket.io');
const Bus = require('./models/Bus');
const Trip = require('./models/Trip');
const {
    createRateLimiter,
    errorHandler,
    notFoundHandler,
    requestLogger,
    securityHeaders
} = require('./middleware/ops');
const { serializeStop } = require('./utils/tracking');
const { recordAudit } = require('./utils/audit');
const { verifyToken } = require('./utils/token');
const { ensureBootstrapData } = require('./utils/bootstrap');
const {
    OVERSPEED_LIMIT_KMPH,
    emitBusPayload,
    getSeatSummary,
    hasEta,
    processTelemetryPoint
} = require('./utils/telemetryProcessor');

function getStopName(stop) {
    return stop?.stopName || stop?.name || 'Stop';
}

const app = express();
const server = http.createServer(app);
const PORT = process.env.PORT || 5001;
app.disable('x-powered-by');

function corsOrigin(origin, callback) {
    if (!origin) {
        callback(null, true);
        return;
    }

    const allowedOrigins = String(process.env.CORS_ORIGINS || '')
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);

    if (allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
    }

    const isLocalDevOrigin = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
    if (isLocalDevOrigin) {
        callback(null, true);
        return;
    }

    callback(new Error('Not allowed by CORS'));
}

// ============== CORS & SOCKET.IO SETUP ==============
app.use(cors({ origin: corsOrigin }));
const io = new socketio.Server(server, {
    cors: {
        origin: corsOrigin,
        methods: ["GET", "POST"]
    }
});

io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    socket.data.user = token ? verifyToken(token) : null;

    if (token && !socket.data.user) {
        return next(new Error('Invalid or expired authentication token'));
    }

    return next();
});

app.set('io', io);
app.set('trust proxy', 1);

// ============== MIDDLEWARE ==============
app.use(securityHeaders);
app.use(requestLogger);
app.use('/api', createRateLimiter({
    windowMs: Number(process.env.RATE_LIMIT_WINDOW_MS) || 1000 * 60,
    maxRequests: Number(process.env.RATE_LIMIT_MAX) || 180
}));
app.use(express.json({ limit: '100kb' }));

app.get('/api/health', (_req, res) => {
    const mongoStates = {
        0: 'disconnected',
        1: 'connected',
        2: 'connecting',
        3: 'disconnecting'
    };

    res.json({
        success: true,
        service: 'apnibus-backend',
        status: 'ok',
        environment: process.env.NODE_ENV || 'development',
        version: process.env.RENDER_GIT_COMMIT || process.env.APP_VERSION || 'development',
        mongoState: mongoose.connection.readyState,
        mongoStatus: mongoStates[mongoose.connection.readyState] || 'unknown',
        activeSockets: io.engine?.clientsCount || 0,
        memoryRssMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
        overspeedLimitKmph: OVERSPEED_LIMIT_KMPH,
        uptimeSeconds: Math.round(process.uptime()),
        timestamp: new Date().toISOString()
    });
});

// ============== API ROUTES ==============
app.use('/api/users', require('./routes/users'));
app.use('/api/data', require('./routes/data'));
app.use('/api/journey', require('./routes/journey'));
app.use('/api/buses', require('./routes/buses'));
app.use('/api/search', require('./routes/search'));
app.use('/api/analytics', require('./routes/analytics'));
app.use('/api/operations', require('./routes/operations'));
app.use('/api/telemetry', require('./routes/telemetry'));

// ============== SERVE FRONTEND STATIC FILES (THE FINAL FIX) ==============
// This is the most important part. It correctly serves your main files
// and your 'public' folder assets.
const frontendRootPath = path.join(__dirname, '..', 'frontend');
const frontendBuildPath = path.join(frontendRootPath, 'dist');

if (fs.existsSync(frontendBuildPath)) {
    app.use(express.static(frontendBuildPath));
    app.get(/^(?!\/api|\/socket\.io).*/, (req, res) => {
        res.sendFile(path.join(frontendBuildPath, 'index.html'));
    });
}

app.use('/public', express.static(path.join(frontendRootPath, 'public')));
app.use('/api', notFoundHandler);
app.use(errorHandler);


// ============== DATABASE CONNECTION ==============
mongoose.connect(process.env.MONGO_URI, {
    maxPoolSize: 20,
    serverSelectionTimeoutMS: 10000,
    socketTimeoutMS: 45000
})
    .then(async () => {
        console.log("MongoDB connected successfully!");
        await ensureBootstrapData();
    })
    .catch(err => console.error('MongoDB connection error:', err));

// ============== OFFLINE DETECTION ==============
const OFFLINE_WINDOW_MS = Number(process.env.BUS_OFFLINE_AFTER_MS) || 1000 * 60 * 3;
const offlineDetectionTimer = setInterval(async () => {
    try {
        const staleBefore = new Date(Date.now() - OFFLINE_WINDOW_MS);
        const staleBuses = await Bus.find({
            liveStatus: 'online',
            lastActiveAt: { $lt: staleBefore }
        }).select('_id busNumber routeId route liveStatus isJourneyActive lastActiveAt');

        if (staleBuses.length === 0) {
            return;
        }

        const staleBusIds = staleBuses.map((bus) => bus._id);
        await Bus.updateMany(
            { _id: { $in: staleBusIds } },
            {
                $set: {
                    liveStatus: 'offline',
                    isJourneyActive: false
                }
            }
        );

        await Trip.updateMany(
            { bus: { $in: staleBusIds }, status: 'running' },
            {
                $set: {
                    status: 'offline',
                    endedAt: new Date()
                }
            }
        );

        for (const bus of staleBuses) {
            const payload = {
                busId: bus._id,
                busNumber: bus.busNumber,
                routeId: bus.routeId,
                liveStatus: 'offline',
                isJourneyActive: false,
                lastActiveAt: bus.lastActiveAt,
                updatedAt: new Date()
            };
            emitBusPayload(io, bus, payload);
        }
    } catch (error) {
        console.error('Offline detection error:', error.message);
    }
}, Math.min(OFFLINE_WINDOW_MS, 1000 * 60));

// ============== REAL-TIME TRACKING LOGIC ==============
io.on("connection", function (socket) {
    console.log(`A user connected via WebSocket`);

    function canMutateBus(bus) {
        if (String(process.env.REQUIRE_AUTH || '').toLowerCase() !== 'true') {
            return true;
        }

        const user = socket.data.user;
        if (!user || !['driver', 'authority'].includes(user.role)) {
            socket.emit('location-error', { msg: 'Authenticated driver access is required.' });
            return false;
        }

        if (user.role === 'driver') {
            const assignedDriverId = String(bus?.assignedDriverId || '');
            const driverId = String(user.driverId || '');

            if (!assignedDriverId || !driverId || assignedDriverId !== driverId) {
                socket.emit('location-error', { msg: 'This bus is not assigned to your driver account.' });
                return false;
            }
        }

        return true;
    }

    socket.on('join-route', (routeId) => {
        if (!routeId) {
            return;
        }

        socket.join(`route:${routeId}`);
    });

    async function handleLocationUpdate(data = {}) {
        try {
            const result = await processTelemetryPoint({
                io,
                data,
                authorizeBus: canMutateBus,
                deviceSource: 'driver-app',
                broadcast: true
            });

            if (!result.ok && !result.filtered) {
                socket.emit('location-error', { msg: result.error });
            }
        } catch (error) {
            console.error('Socket location update error:', error.message);
            socket.emit('location-error', { msg: 'Unable to update bus location' });
        }
    }

    async function handleBatchLocations(data = {}) {
        try {
            const points = Array.isArray(data?.points) ? data.points.slice(0, 100) : [];
            if (points.length === 0) {
                return;
            }

            const ordered = [...points].sort(
                (a, b) => new Date(a.capturedAt || 0).getTime() - new Date(b.capturedAt || 0).getTime()
            );

            let synced = 0;
            for (let index = 0; index < ordered.length; index += 1) {
                const result = await processTelemetryPoint({
                    io,
                    data: ordered[index],
                    authorizeBus: canMutateBus,
                    deviceSource: 'batch-sync',
                    broadcast: index === ordered.length - 1
                });
                if (result.ok) {
                    synced += 1;
                }
            }

            socket.emit('batch-synced', { synced, total: ordered.length });
        } catch (error) {
            console.error('Socket batch sync error:', error.message);
            socket.emit('location-error', { msg: 'Unable to sync buffered locations' });
        }
    }

    async function handleManualCheckIn(data = {}) {
        try {
            const { busId, busNumber, stopId, stopIndex } = data;
            if (!busId && !busNumber) {
                socket.emit('location-error', { msg: 'busId or busNumber is required for check-in' });
                return;
            }

            const query = busId ? { _id: busId } : { busNumber };
            const bus = await Bus.findOne(query)
                .populate('stops')
                .populate({
                    path: 'route',
                    populate: { path: 'stops' }
                });

            if (!bus) {
                socket.emit('location-error', { msg: 'Bus not found' });
                return;
            }

            if (!canMutateBus(bus)) {
                return;
            }

            const routeStops = bus.route?.stops?.length ? bus.route.stops : bus.stops;
            let checkedIndex = Number.isInteger(Number(stopIndex)) ? Number(stopIndex) : -1;

            if (checkedIndex < 0 && stopId) {
                checkedIndex = routeStops.findIndex((stop) => String(stop._id) === String(stopId));
            }

            if (checkedIndex < 0 || checkedIndex >= routeStops.length) {
                socket.emit('location-error', { msg: 'Stop not found on this route' });
                return;
            }

            const nextStopIndex = Math.min(checkedIndex + 1, Math.max(routeStops.length - 1, 0));
            const checkedStop = routeStops[checkedIndex];
            await Trip.findOneAndUpdate(
                { bus: bus._id, status: 'running' },
                {
                    $set: {
                        lastSeenAt: new Date(),
                        lastStopIndex: nextStopIndex
                    },
                    $inc: { manualCheckInCount: 1 }
                },
                { sort: { startedAt: -1 } }
            );
            const now = new Date();
            const updatedBus = await Bus.findByIdAndUpdate(
                bus._id,
                {
                    $set: {
                        currentStopIndex: nextStopIndex,
                        liveStatus: 'online',
                        isJourneyActive: true,
                        lastActiveAt: now,
                        ...(checkedStop?.coordinates?.latitude && checkedStop?.coordinates?.longitude
                            ? {
                                  currentLocation: {
                                      latitude: Number(checkedStop.coordinates.latitude),
                                      longitude: Number(checkedStop.coordinates.longitude)
                                  }
                              }
                            : {}),
                        lastEta: {
                            nextStopId: routeStops[nextStopIndex]?._id,
                            nextStopName: getStopName(routeStops[nextStopIndex]),
                            distanceKm: 0,
                            etaMinutes: 1,
                            status: 'On Time',
                            delayMinutes: 0,
                            calculatedAt: now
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

            const currentRouteStops = updatedBus.route?.stops?.length ? updatedBus.route.stops : updatedBus.stops;
            const seatSummary = getSeatSummary(updatedBus);
            const payload = {
                busId: updatedBus._id,
                busNumber: updatedBus.busNumber,
                routeId: updatedBus.routeId,
                routeNumber: updatedBus.route?.routeNumber || updatedBus.routeId,
                routeName: updatedBus.route?.routeName,
                origin: updatedBus.route?.origin,
                destination: updatedBus.route?.destination,
                stops: currentRouteStops.map(serializeStop),
                currentStopIndex: updatedBus.currentStopIndex,
                currentLocation: updatedBus.currentLocation,
                seatsAvailable: seatSummary.seatsAvailable,
                occupiedSeats: seatSummary.occupiedSeats,
                totalSeats: seatSummary.totalSeats,
                seatStatus: seatSummary.seatStatus,
                liveStatus: updatedBus.liveStatus,
                isJourneyActive: updatedBus.isJourneyActive,
                isActive: updatedBus.isActive,
                lastActiveAt: updatedBus.lastActiveAt,
                eta: hasEta(updatedBus.lastEta) ? updatedBus.lastEta : null,
                landmark: `Arrived at ${getStopName(checkedStop)}`,
                updatedAt: updatedBus.updatedAt
            };

            emitBusPayload(io, updatedBus, payload);
            await recordAudit({
                actorId: data.driverId || bus.assignedDriverId || 'driver',
                actorRole: 'driver',
                action: 'trip.manualCheckIn',
                entityType: 'Bus',
                entityId: updatedBus._id,
                entityLabel: updatedBus.busNumber,
                metadata: {
                    stopIndex: checkedIndex,
                    stopName: getStopName(checkedStop)
                }
            });
            socket.emit('check-in-confirmed', payload);
        } catch (error) {
            console.error('Manual check-in error:', error.message);
            socket.emit('location-error', { msg: 'Unable to confirm stop arrival' });
        }
    }

    async function handleSeatUpdate(data = {}) {
        try {
            const { busId, busNumber, occupiedSeats, delta, totalSeats, isActive } = data;
            if (!busId && !busNumber) {
                socket.emit('seat-error', { msg: 'busId or busNumber is required' });
                return;
            }

            const query = busId ? { _id: busId } : { busNumber };
            const bus = await Bus.findOne(query)
                .populate('stops')
                .populate({
                    path: 'route',
                    populate: { path: 'stops' }
                });

            if (!bus) {
                socket.emit('seat-error', { msg: 'Bus not found' });
                return;
            }

            if (!canMutateBus(bus)) {
                return;
            }

            if (Number.isFinite(Number(totalSeats))) {
                bus.totalSeats = Math.max(Number(totalSeats), 0);
            }

            if (Number.isFinite(Number(occupiedSeats))) {
                bus.occupiedSeats = Number(occupiedSeats);
            } else if (Number.isFinite(Number(delta))) {
                bus.occupiedSeats = Number(bus.occupiedSeats || 0) + Number(delta);
            }

            if (typeof isActive === 'boolean') {
                bus.isActive = isActive;
            }

            bus.lastActiveAt = new Date();
            await bus.save();
            await Trip.findOneAndUpdate(
                { bus: bus._id, status: 'running' },
                {
                    $set: { lastSeenAt: new Date() },
                    $inc: { seatChangeCount: 1 }
                },
                { sort: { startedAt: -1 } }
            );

            const currentRouteStops = bus.route?.stops?.length ? bus.route.stops : bus.stops;
            const seatSummary = getSeatSummary(bus);
            const payload = {
                busId: bus._id,
                busNumber: bus.busNumber,
                routeId: bus.routeId,
                routeNumber: bus.route?.routeNumber || bus.routeId,
                routeName: bus.route?.routeName,
                origin: bus.route?.origin,
                destination: bus.route?.destination,
                stops: currentRouteStops.map(serializeStop),
                currentStopIndex: bus.currentStopIndex,
                currentLocation: bus.currentLocation,
                ...seatSummary,
                liveStatus: bus.liveStatus,
                isJourneyActive: bus.isJourneyActive,
                isActive: bus.isActive,
                lastActiveAt: bus.lastActiveAt,
                eta: hasEta(bus.lastEta) ? bus.lastEta : null,
                updatedAt: bus.updatedAt
            };

            emitBusPayload(io, bus, payload);
            await recordAudit({
                actorId: data.driverId || bus.assignedDriverId || 'driver',
                actorRole: 'driver',
                action: 'bus.seats.socketUpdate',
                entityType: 'Bus',
                entityId: bus._id,
                entityLabel: bus.busNumber,
                metadata: seatSummary
            });
            socket.emit('seat-updated', payload);
        } catch (error) {
            console.error('Seat update error:', error.message);
            socket.emit('seat-error', { msg: 'Unable to update seats' });
        }
    }

    socket.on('receive-location', handleLocationUpdate);
    socket.on('send-location', handleLocationUpdate);
    socket.on('batch-locations', handleBatchLocations);
    socket.on('manual-check-in', handleManualCheckIn);
    socket.on('seat-update', handleSeatUpdate);
    socket.on('stop-trip', async (data = {}) => {
        try {
            const { busId, busNumber } = data;
            if (!busId && !busNumber) {
                return;
            }

            const bus = await Bus.findOne(busId ? { _id: busId } : { busNumber });
            if (!bus) {
                return;
            }

            if (!canMutateBus(bus)) {
                return;
            }

            await Trip.findOneAndUpdate(
                { bus: bus._id, status: 'running' },
                {
                    $set: {
                        status: 'completed',
                        endedAt: new Date(),
                        lastSeenAt: new Date()
                    }
                },
                { sort: { startedAt: -1 } }
            );

            bus.isJourneyActive = false;
            bus.liveStatus = 'idle';
            bus.lastActiveAt = new Date();
            await bus.save();

            const seatSummary = getSeatSummary(bus);
            const stoppedPayload = {
                busId: bus._id,
                busNumber: bus.busNumber,
                routeId: bus.routeId,
                routeNumber: bus.route?.routeNumber || bus.routeId,
                currentStopIndex: bus.currentStopIndex,
                currentLocation: bus.currentLocation,
                ...seatSummary,
                liveStatus: bus.liveStatus,
                isJourneyActive: bus.isJourneyActive,
                isActive: bus.isActive,
                lastActiveAt: bus.lastActiveAt,
                eta: null,
                updatedAt: bus.updatedAt
            };

            emitBusPayload(io, bus, stoppedPayload);
            socket.emit('trip-stopped', stoppedPayload);
        } catch (error) {
            console.error('Stop trip error:', error.message);
        }
    });
    socket.on("disconnect", function(){ console.log("A user disconnected"); });
});

// ============== START THE SERVER ==============
server.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
});

let isShuttingDown = false;
async function shutdown(signal) {
    if (isShuttingDown) {
        return;
    }

    isShuttingDown = true;
    console.log(`${signal} received. Closing ApniBus cleanly...`);
    clearInterval(offlineDetectionTimer);

    const forceExitTimer = setTimeout(() => process.exit(1), 10000);
    forceExitTimer.unref();

    await new Promise((resolve) => server.close(resolve));
    io.close();
    await mongoose.connection.close(false);
    clearTimeout(forceExitTimer);
    process.exit(0);
}

process.once('SIGTERM', () => shutdown('SIGTERM'));
process.once('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (error) => {
    console.error('Unhandled promise rejection:', error);
});
