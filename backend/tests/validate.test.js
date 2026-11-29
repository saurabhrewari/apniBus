const assert = require('node:assert/strict');
const test = require('node:test');
const mongoose = require('mongoose');
const Bus = require('../models/Bus');
const Stop = require('../models/Stop');
const LocationHistory = require('../models/LocationHistory');
const { validateCoordinates } = require('../middleware/validate');

test('validateCoordinates accepts valid lat/lon', () => {
    assert.equal(validateCoordinates(28.197, 76.617), true);
    assert.equal(validateCoordinates('28.197', '76.617'), true);
});

test('validateCoordinates rejects invalid lat/lon', () => {
    assert.equal(validateCoordinates(91, 76.617), false);
    assert.equal(validateCoordinates(28.197, 181), false);
    assert.equal(validateCoordinates('abc', 76.617), false);
});

test('Bus model derives occupiedSeats when only totalSeats and seatsAvailable are set', async () => {
    const bus = new Bus({
        busNumber: 'HR47-9999',
        totalSeats: 42,
        seatsAvailable: 30
    });
    await bus.validate();
    assert.equal(bus.totalSeats, 42);
    assert.equal(bus.occupiedSeats, 12);
    assert.equal(bus.seatsAvailable, 30);
});

test('Bus model clamps occupiedSeats within totalSeats bounds', async () => {
    const bus = new Bus({
        busNumber: 'HR47-9998',
        totalSeats: 40,
        occupiedSeats: 55
    });
    await bus.validate();
    assert.equal(bus.occupiedSeats, 40);
    assert.equal(bus.seatsAvailable, 0);
});

test('Stop model syncs legacy name and GeoJSON location on validate', async () => {
    const stop = new Stop({
        stopName: 'Rewari Stand',
        coordinates: { latitude: 28.197, longitude: 76.617 }
    });
    await stop.validate();
    assert.equal(stop.name, 'Rewari Stand');
    assert.deepEqual(Array.from(stop.location.coordinates), [76.617, 28.197]);
});

test('LocationHistory model populates GeoJSON coordinates on validate', async () => {
    const history = new LocationHistory({
        bus: new mongoose.Types.ObjectId(),
        busNumber: 'HR47-1001',
        location: { latitude: 28.205, longitude: 76.796 }
    });
    await history.validate();
    assert.deepEqual(Array.from(history.geo.coordinates), [76.796, 28.205]);
});
