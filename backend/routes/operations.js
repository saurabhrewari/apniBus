const express = require('express');
const AuditLog = require('../models/AuditLog');
const LocationHistory = require('../models/LocationHistory');
const Trip = require('../models/Trip');
const { requireAuth } = require('../middleware/auth');
const { sendError } = require('../utils/apiResponse');

const router = express.Router();

function limitFromQuery(value, fallback = 50, max = 200) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed <= 0) {
        return fallback;
    }

    return Math.min(Math.floor(parsed), max);
}

router.get('/trips', requireAuth(['authority']), async (req, res) => {
    try {
        const filter = {};
        if (req.query.status) filter.status = String(req.query.status);
        if (req.query.busNumber) filter.busNumber = String(req.query.busNumber);
        if (req.query.routeNumber) filter.routeNumber = String(req.query.routeNumber);
        if (req.query.driverId) filter.driverId = String(req.query.driverId);

        const trips = await Trip.find(filter)
            .populate('bus', 'busNumber totalSeats occupiedSeats seatsAvailable liveStatus')
            .populate('route', 'routeNumber routeName origin destination')
            .sort({ startedAt: -1 })
            .limit(limitFromQuery(req.query.limit));

        return res.json({ success: true, trips });
    } catch (error) {
        console.error('Trips fetch error:', error.message);
        return sendError(res, 'Server Error');
    }
});

router.get('/audit-logs', requireAuth(['authority']), async (req, res) => {
    try {
        const filter = {};
        if (req.query.entityType) filter.entityType = String(req.query.entityType);
        if (req.query.action) filter.action = String(req.query.action);
        if (req.query.actorRole) filter.actorRole = String(req.query.actorRole);

        const logs = await AuditLog.find(filter)
            .sort({ createdAt: -1 })
            .limit(limitFromQuery(req.query.limit));

        return res.json({ success: true, logs });
    } catch (error) {
        console.error('Audit fetch error:', error.message);
        return sendError(res, 'Server Error');
    }
});

router.get('/location-history', requireAuth(['authority']), async (req, res) => {
    try {
        const filter = {};
        if (req.query.busNumber) filter.busNumber = String(req.query.busNumber);
        if (req.query.routeNumber) filter.routeNumber = String(req.query.routeNumber);
        if (req.query.driverId) filter.driverId = String(req.query.driverId);

        const locations = await LocationHistory.find(filter)
            .populate('bus', 'busNumber')
            .populate('route', 'routeNumber routeName')
            .sort({ capturedAt: -1 })
            .limit(limitFromQuery(req.query.limit, 100, 500));

        return res.json({ success: true, locations });
    } catch (error) {
        console.error('Location history fetch error:', error.message);
        return sendError(res, 'Server Error');
    }
});

function escapeCsvCell(value) {
    let text = value === null || value === undefined ? '' : String(value);
    // Prevent CSV spreadsheet formula injection
    if (/^[=+\-@]/.test(text)) {
        text = `'${text}`;
    }
    if (/[",\r\n]/.test(text)) {
        return `"${text.replace(/"/g, '""')}"`;
    }
    return text;
}

router.get('/reports/trips.csv', requireAuth(['authority']), async (req, res) => {
    try {
        const filter = {};
        if (req.query.status) filter.status = String(req.query.status);
        if (req.query.busNumber) filter.busNumber = String(req.query.busNumber);
        if (req.query.routeNumber) filter.routeNumber = String(req.query.routeNumber);
        if (req.query.driverId) filter.driverId = String(req.query.driverId);

        if (req.query.fromDate || req.query.toDate) {
            filter.startedAt = {};
            if (req.query.fromDate && !Number.isNaN(new Date(req.query.fromDate).getTime())) {
                filter.startedAt.$gte = new Date(req.query.fromDate);
            }
            if (req.query.toDate && !Number.isNaN(new Date(req.query.toDate).getTime())) {
                filter.startedAt.$lte = new Date(req.query.toDate);
            }
            if (Object.keys(filter.startedAt).length === 0) {
                delete filter.startedAt;
            }
        }

        const trips = await Trip.find(filter)
            .sort({ startedAt: -1 })
            .limit(limitFromQuery(req.query.limit, 250, 2000))
            .lean();

        const header = [
            'tripCode',
            'busNumber',
            'routeNumber',
            'driverId',
            'status',
            'deviceSource',
            'startedAt',
            'endedAt',
            'durationMinutes',
            'totalDistanceKm',
            'maxSpeedKmph',
            'overspeedAlertCount',
            'sosAlertCount',
            'locationUpdateCount',
            'manualCheckInCount'
        ];

        const rows = trips.map((trip) => {
            const startMs = trip.startedAt ? new Date(trip.startedAt).getTime() : 0;
            const endMs = trip.endedAt
                ? new Date(trip.endedAt).getTime()
                : trip.lastSeenAt
                    ? new Date(trip.lastSeenAt).getTime()
                    : startMs;
            const durationMinutes =
                startMs && endMs >= startMs ? Math.round((endMs - startMs) / 60000) : 0;

            return [
                trip.tripCode,
                trip.busNumber,
                trip.routeNumber || '',
                trip.driverId || '',
                trip.status,
                trip.deviceSource || 'driver-app',
                trip.startedAt ? new Date(trip.startedAt).toISOString() : '',
                trip.endedAt ? new Date(trip.endedAt).toISOString() : '',
                durationMinutes,
                Number(trip.totalDistanceKm || 0).toFixed(2),
                Number(trip.maxSpeedKmph || 0).toFixed(1),
                trip.overspeedAlertCount || 0,
                trip.sosAlertCount || 0,
                trip.locationUpdateCount || 0,
                trip.manualCheckInCount || 0
            ]
                .map(escapeCsvCell)
                .join(',');
        });

        const csvContent = [header.join(','), ...rows].join('\r\n');
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="apnibus-trips-report.csv"');
        return res.status(200).send(csvContent);
    } catch (error) {
        console.error('Trips CSV export error:', error.message);
        return sendError(res, 'Server Error');
    }
});

module.exports = router;
