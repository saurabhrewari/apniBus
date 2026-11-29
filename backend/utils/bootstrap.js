const bcrypt = require('bcryptjs');
const Bus = require('../models/Bus');
const Route = require('../models/Route');
const Schedule = require('../models/Schedule');
const Stop = require('../models/Stop');
const User = require('../models/User');

const DEFAULT_STOPS = [
    { stopName: 'Rewari Stand', latitude: 28.197, longitude: 76.617 },
    { stopName: 'Dharuhera', latitude: 28.205, longitude: 76.796 },
    { stopName: 'Manesar', latitude: 28.351, longitude: 76.94 },
    { stopName: 'Gurgaon Bus Stand', latitude: 28.459, longitude: 77.026 }
];

const DEFAULT_SCHEDULES = [
    { stopName: 'Rewari Stand', arrivalTime: '08:00', departureTime: '08:05' },
    { stopName: 'Dharuhera', arrivalTime: '08:30', departureTime: '08:32' },
    { stopName: 'Manesar', arrivalTime: '09:05', departureTime: '09:07' },
    { stopName: 'Gurgaon Bus Stand', arrivalTime: '09:35', departureTime: '09:35' }
];

async function ensureBootstrapData() {
    try {
        const allowDemoReset =
            process.env.NODE_ENV !== 'production' ||
            String(process.env.FORCE_DEMO_SEED || '').toLowerCase() === 'true';

        // 1. Ensure default Authority account exists (never overwrite a changed production password)
        const adminEmail = 'admin@apnibus.com';
        let adminUser = await User.findOne({ email: adminEmail });
        if (!adminUser) {
            const hasAnyAuthority = await User.exists({ role: 'authority' });
            if (!hasAnyAuthority || allowDemoReset) {
                const salt = await bcrypt.genSalt(12);
                adminUser = await User.create({
                    name: 'Authority Admin',
                    email: adminEmail,
                    password: await bcrypt.hash('Admin12345', salt),
                    role: 'authority',
                    isActive: true
                });
                console.log('Bootstrapped default authority account:', adminEmail);
            }
        } else if (allowDemoReset) {
            const adminMatches = await bcrypt.compare('Admin12345', adminUser.password);
            if (!adminMatches || adminUser.role !== 'authority' || !adminUser.isActive || adminUser.lockedUntil) {
                const salt = await bcrypt.genSalt(12);
                adminUser.password = await bcrypt.hash('Admin12345', salt);
                adminUser.role = 'authority';
                adminUser.isActive = true;
                adminUser.failedLoginAttempts = 0;
                adminUser.lockedUntil = null;
                await adminUser.save();
                console.log('Synchronized default authority account:', adminEmail);
            }
        }

        // 2. Ensure default Driver account exists (never overwrite a changed production password)
        const driverEmail = 'driver_001@apnibus.local';
        let driverUser = await User.findOne({
            $or: [{ email: driverEmail }, { driverId: 'DRIVER_001' }]
        });
        if (!driverUser) {
            const hasAnyDriver = await User.exists({ role: 'driver' });
            if (!hasAnyDriver || allowDemoReset) {
                const salt = await bcrypt.genSalt(12);
                driverUser = await User.create({
                    name: 'Driver One',
                    email: driverEmail,
                    password: await bcrypt.hash('Driver12345', salt),
                    role: 'driver',
                    driverId: 'DRIVER_001',
                    isActive: true
                });
                console.log('Bootstrapped default driver account: DRIVER_001');
            }
        } else if (allowDemoReset) {
            const driverMatches = await bcrypt.compare('Driver12345', driverUser.password);
            if (
                !driverMatches ||
                driverUser.driverId !== 'DRIVER_001' ||
                driverUser.role !== 'driver' ||
                !driverUser.isActive ||
                driverUser.lockedUntil
            ) {
                const salt = await bcrypt.genSalt(12);
                driverUser.email = driverEmail;
                driverUser.password = await bcrypt.hash('Driver12345', salt);
                driverUser.role = 'driver';
                driverUser.driverId = 'DRIVER_001';
                driverUser.isActive = true;
                driverUser.failedLoginAttempts = 0;
                driverUser.lockedUntil = null;
                await driverUser.save();
                console.log('Synchronized default driver account: DRIVER_001');
            }
        }

        // 3. Ensure default Stops exist
        const stopDocs = [];
        for (const item of DEFAULT_STOPS) {
            let stop = await Stop.findOne({
                $or: [{ stopName: item.stopName }, { name: item.stopName }]
            });
            if (!stop) {
                stop = await Stop.create({
                    stopName: item.stopName,
                    name: item.stopName,
                    coordinates: {
                        latitude: item.latitude,
                        longitude: item.longitude
                    }
                });
            } else if (!stop.coordinates?.latitude || !stop.coordinates?.longitude) {
                stop.coordinates = {
                    latitude: item.latitude,
                    longitude: item.longitude
                };
                await stop.save();
            }
            stopDocs.push(stop);
        }

        // 4. Ensure default Route_101 exists
        let route = await Route.findOne({ routeNumber: 'Route_101' });
        if (!route && stopDocs.length === DEFAULT_STOPS.length) {
            route = await Route.create({
                routeNumber: 'Route_101',
                routeName: 'Rewari Stand to Gurgaon Bus Stand',
                origin: 'Rewari Stand',
                destination: 'Gurgaon Bus Stand',
                stops: stopDocs.map((stop) => stop._id),
                segmentDistancesKm: [18, 24, 15],
                isActive: true
            });
            console.log('Bootstrapped default route: Route_101');
        }

        // 5. Ensure default Bus HR47-1001 exists and is assigned to DRIVER_001 & Route_101
        if (route) {
            let bus = await Bus.findOne({ busNumber: 'HR47-1001' });
            if (!bus) {
                bus = await Bus.create({
                    busNumber: 'HR47-1001',
                    model: 'Tata Starbus',
                    busType: 'AC',
                    totalSeats: 42,
                    occupiedSeats: 12,
                    seatsAvailable: 30,
                    route: route._id,
                    routeId: route.routeNumber,
                    stops: route.stops,
                    assignedDriverId: 'DRIVER_001',
                    currentLocation: {
                        latitude: 28.205,
                        longitude: 76.796
                    },
                    isActive: true
                });
                console.log('Bootstrapped default bus: HR47-1001');
            } else if (!bus.assignedDriverId || !bus.route) {
                bus.assignedDriverId = bus.assignedDriverId || 'DRIVER_001';
                bus.route = bus.route || route._id;
                bus.routeId = bus.routeId || route.routeNumber;
                if (!bus.stops || bus.stops.length === 0) {
                    bus.stops = route.stops;
                }
                await bus.save();
            }

            // 6. Ensure schedules exist for HR47-1001 on Route_101
            const existingSchedules = await Schedule.countDocuments({
                busId: bus._id,
                routeId: route._id
            });
            if (existingSchedules === 0 && stopDocs.length === DEFAULT_SCHEDULES.length) {
                await Schedule.insertMany(
                    DEFAULT_SCHEDULES.map((row, index) => ({
                        busId: bus._id,
                        routeId: route._id,
                        stopId: stopDocs[index]._id,
                        stopSequence: index,
                        arrivalTime: row.arrivalTime,
                        departureTime: row.departureTime
                    }))
                );
                console.log('Bootstrapped default schedules for HR47-1001');
            }
        }
    } catch (error) {
        console.error('Bootstrap data check warning:', error.message);
    }
}

module.exports = {
    ensureBootstrapData
};
