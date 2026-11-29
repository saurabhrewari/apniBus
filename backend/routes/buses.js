const express = require('express');
const router = express.Router();
const Bus = require('../models/Bus');
const Route = require('../models/Route');
const { requireAuth } = require('../middleware/auth');
const { sendError } = require('../utils/apiResponse');
const { recordAudit } = require('../utils/audit');

function parseLocation(currentLocation) {
    if (!currentLocation) {
        return null;
    }

    const latitude = Number(currentLocation.latitude);
    const longitude = Number(currentLocation.longitude);

    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        return null;
    }

    return { latitude, longitude };
}

function normalizeSeatPayload(body, fallbackTotalSeats) {
    const rawTotal = body.totalSeats ?? fallbackTotalSeats;
    const totalSeats = Number(rawTotal);
    const hasOccupied = body.occupiedSeats !== undefined && body.occupiedSeats !== null && body.occupiedSeats !== '';
    const hasAvailable = body.seatsAvailable !== undefined && body.seatsAvailable !== null && body.seatsAvailable !== '';
    const occupiedSeats = Number(body.occupiedSeats);
    const seatsAvailable = Number(body.seatsAvailable);
    const updates = {};

    if (Number.isFinite(totalSeats)) {
        updates.totalSeats = Math.max(totalSeats, 0);
    }

    if (hasOccupied && Number.isFinite(occupiedSeats)) {
        updates.occupiedSeats = Math.max(occupiedSeats, 0);
    } else if (hasAvailable && Number.isFinite(seatsAvailable) && Number.isFinite(totalSeats)) {
        updates.occupiedSeats = Math.max(totalSeats - seatsAvailable, 0);
    }

    return updates;
}

const AUTHORITY_MUTABLE_FIELDS = [
    'busNumber',
    'model',
    'busType',
    'routeId',
    'departureTime',
    'arrivalTime',
    'totalSeats',
    'occupiedSeats',
    'assignedDriverId',
    'gpsDeviceId',
    'averageSpeedKmph',
    'currentStopIndex',
    'isJourneyActive',
    'isActive',
    'liveStatus'
];

const DRIVER_MUTABLE_FIELDS = [
    'occupiedSeats',
    'currentStopIndex',
    'isJourneyActive',
    'liveStatus'
];

function canDriverManageBus(req, bus) {
    if (req.user?.role !== 'driver') {
        return true;
    }

    return Boolean(
        req.user.driverId &&
        bus.assignedDriverId &&
        String(req.user.driverId) === String(bus.assignedDriverId)
    );
}

router.post('/', requireAuth(['authority']), async (req, res) => {
    try {
        const {
            busNumber,
            routeId,
            routeNumber,
            currentLocation,
            seatsAvailable,
            occupiedSeats,
            totalSeats,
            model,
            busType,
            assignedDriverId,
            gpsDeviceId
        } = req.body;

        if (!busNumber) {
            return sendError(res, 'busNumber is required', 400);
        }

        const location = currentLocation ? parseLocation(currentLocation) : null;
        if (currentLocation && !location) {
            return sendError(res, 'currentLocation must include valid latitude and longitude', 400);
        }

        const cleanBusNumber = String(busNumber).trim();
        const existingBus = await Bus.findOne({ busNumber: cleanBusNumber });
        if (existingBus) {
            return sendError(res, 'Bus with this number already exists', 400);
        }

        const cleanRouteNumber = routeNumber ? String(routeNumber).trim() : '';
        const route = cleanRouteNumber ? await Route.findOne({ routeNumber: cleanRouteNumber }) : null;
        const routeStops = route?.stops || [];
        const seatPayload = normalizeSeatPayload(req.body, 30);
        const bus = await Bus.create({
            busNumber: cleanBusNumber,
            routeId: routeId ? String(routeId).trim() : cleanRouteNumber,
            route: route?._id,
            stops: routeStops,
            currentLocation: location,
            totalSeats: seatPayload.totalSeats ?? 30,
            occupiedSeats: seatPayload.occupiedSeats ?? 0,
            model: model ? String(model).trim() : undefined,
            busType: busType ? String(busType).trim() : 'Standard',
            assignedDriverId: assignedDriverId ? String(assignedDriverId).trim() : undefined,
            gpsDeviceId: gpsDeviceId ? String(gpsDeviceId).trim() : undefined
        });

        await recordAudit({
            req,
            action: 'bus.create',
            entityType: 'Bus',
            entityId: bus._id,
            entityLabel: bus.busNumber,
            metadata: {
                routeNumber: route?.routeNumber || routeId || routeNumber || null,
                totalSeats: bus.totalSeats,
                assignedDriverId: bus.assignedDriverId || null
            }
        });

        res.status(201).json(bus);
    } catch (err) {
        console.error('Error creating bus:', err.message);
        return sendError(res, 'Server Error');
    }
});

router.get('/', async (req, res) => {
    try {
        const buses = await Bus.find()
            .select('busNumber model busType routeId route stops currentLocation currentStopIndex seatsAvailable occupiedSeats totalSeats assignedDriverId isJourneyActive isActive liveStatus lastActiveAt lastEta updatedAt')
            .populate('stops')
            .populate({
                path: 'route',
                populate: { path: 'stops' }
            })
            .sort({ createdAt: -1 });

        res.json(buses);
    } catch (err) {
        console.error('Error fetching buses:', err.message);
        return sendError(res, 'Server Error');
    }
});

router.patch('/:id', requireAuth(['authority', 'driver']), async (req, res) => {
    try {
        let bus = await Bus.findById(req.params.id);
        if (!bus) {
            return sendError(res, 'Bus not found', 404);
        }

        if (!canDriverManageBus(req, bus)) {
            return sendError(res, 'This bus is not assigned to your driver account', 403);
        }

        const isDriver = req.user?.role === 'driver';
        const allowedFields = isDriver ? DRIVER_MUTABLE_FIELDS : AUTHORITY_MUTABLE_FIELDS;
        const rawUpdates = { ...req.body, ...normalizeSeatPayload(req.body, bus.totalSeats) };
        const updates = {};

        for (const field of allowedFields) {
            if (rawUpdates[field] !== undefined) {
                updates[field] = rawUpdates[field];
            }
        }

        if (!isDriver && req.body.currentLocation !== undefined) {
            if (req.body.currentLocation === null) {
                updates.currentLocation = null;
            } else {
                const parsedLoc = parseLocation(req.body.currentLocation);
                if (!parsedLoc) {
                    return sendError(res, 'currentLocation must include valid latitude and longitude', 400);
                }
                updates.currentLocation = parsedLoc;
            }
        }

        if (!isDriver && req.body.routeNumber !== undefined) {
            const cleanRouteNumber = String(req.body.routeNumber || '').trim();
            if (!cleanRouteNumber) {
                updates.route = null;
                updates.routeId = '';
                updates.stops = [];
            } else {
                const route = await Route.findOne({ routeNumber: cleanRouteNumber });
                if (!route) {
                    return sendError(res, 'Route not found', 404);
                }

                updates.route = route._id;
                updates.routeId = route.routeNumber;
                updates.stops = route.stops;
            }
        }

        Object.assign(bus, updates);
        await bus.save();

        await recordAudit({
            req,
            action: 'bus.update',
            entityType: 'Bus',
            entityId: bus._id,
            entityLabel: bus.busNumber,
            metadata: {
                updatedFields: Object.keys(updates)
            }
        });

        bus = await Bus.findById(bus._id)
            .populate('stops')
            .populate({
                path: 'route',
                populate: { path: 'stops' }
            });

        res.json(bus);
    } catch (err) {
        console.error('Error updating bus:', err.message);
        return sendError(res, 'Server Error');
    }
});

router.patch('/:id/seats', requireAuth(['authority', 'driver']), async (req, res) => {
    try {
        const bus = await Bus.findById(req.params.id);
        if (!bus) {
            return sendError(res, 'Bus not found', 404);
        }

        if (!canDriverManageBus(req, bus)) {
            return sendError(res, 'This bus is not assigned to your driver account', 403);
        }

        const totalSeats = Number(req.body.totalSeats ?? bus.totalSeats) || 0;
        const occupiedSeats = Number(req.body.occupiedSeats);
        const delta = Number(req.body.delta);

        bus.totalSeats = Math.max(totalSeats, 0);
        if (Number.isFinite(occupiedSeats)) {
            bus.occupiedSeats = occupiedSeats;
        } else if (Number.isFinite(delta)) {
            bus.occupiedSeats = Number(bus.occupiedSeats || 0) + delta;
        }

        if (typeof req.body.isActive === 'boolean') {
            bus.isActive = req.body.isActive;
        }

        await bus.save();

        await recordAudit({
            req,
            action: 'bus.seats.update',
            entityType: 'Bus',
            entityId: bus._id,
            entityLabel: bus.busNumber,
            metadata: {
                totalSeats: bus.totalSeats,
                occupiedSeats: bus.occupiedSeats,
                seatsAvailable: bus.seatsAvailable
            }
        });

        return res.json({
            msg: 'Seat count updated',
            bus,
            seatSummary: {
                totalSeats: bus.totalSeats,
                occupiedSeats: bus.occupiedSeats,
                seatsAvailable: bus.seatsAvailable,
                seatStatus: bus.seatsAvailable > 0 ? 'Available' : 'Full'
            }
        });
    } catch (err) {
        console.error('Error updating seats:', err.message);
        return sendError(res, 'Server Error');
    }
});

router.delete('/:id', requireAuth(['authority']), async (req, res) => {
    try {
        const bus = await Bus.findByIdAndDelete(req.params.id);
        if (!bus) {
            return sendError(res, 'Bus not found', 404);
        }

        await recordAudit({
            req,
            action: 'bus.delete',
            entityType: 'Bus',
            entityId: bus._id,
            entityLabel: bus.busNumber
        });

        res.json({ msg: 'Bus removed successfully' });
    } catch (err) {
        console.error('Error deleting bus:', err.message);
        return sendError(res, 'Server Error');
    }
});

module.exports = router;
