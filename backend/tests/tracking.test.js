const assert = require('node:assert/strict');
const test = require('node:test');
const {
    calculateDelayMinutes,
    calculateEtaForBus,
    haversineDistanceKm,
    isPlausibleGpsReading,
    resolveNextStopIndex,
    smoothSpeedKmph
} = require('../utils/tracking');

const sampleStops = [
    {
        _id: 'stop-a',
        stopName: 'Rewari Stand',
        coordinates: { latitude: 28.197, longitude: 76.617 }
    },
    {
        _id: 'stop-b',
        stopName: 'Dharuhera',
        coordinates: { latitude: 28.205, longitude: 76.796 }
    },
    {
        _id: 'stop-c',
        stopName: 'Manesar',
        coordinates: { latitude: 28.351, longitude: 76.94 }
    },
    {
        _id: 'stop-d',
        stopName: 'Gurgaon Bus Stand',
        coordinates: { latitude: 28.459, longitude: 77.026 }
    }
];

test('haversineDistanceKm returns zero for same point', () => {
    const distance = haversineDistanceKm(
        { latitude: 28.197, longitude: 76.617 },
        { latitude: 28.197, longitude: 76.617 }
    );

    assert.equal(distance, 0);
});

test('haversineDistanceKm returns approximate distance between Rewari and Dharuhera', () => {
    const distance = haversineDistanceKm(
        { latitude: 28.197, longitude: 76.617 },
        { latitude: 28.205, longitude: 76.796 }
    );

    assert.ok(distance > 17);
    assert.ok(distance < 19);
});

test('calculateEtaForBus moves to next stop when bus is at current stop and returns multi-stop ETAs', () => {
    const now = new Date(2026, 6, 2, 8, 0, 0);
    const eta = calculateEtaForBus(
        {
            averageSpeedKmph: 40,
            currentStopIndex: 0,
            stops: sampleStops
        },
        [{ stopSequence: 1, arrivalTime: '09:00' }],
        { latitude: 28.197, longitude: 76.617 },
        now
    );

    assert.equal(eta.nextStopIndex, 1);
    assert.equal(eta.nextStopName, 'Dharuhera');
    assert.ok(eta.etaMinutes > 25);
    assert.equal(eta.stopEtas.length, 3);
    assert.ok(eta.stopEtas[2].etaMinutes > eta.stopEtas[0].etaMinutes);
});

test('calculateDelayMinutes detects late buses accurately without +1 day rollover bug', () => {
    const now = new Date(2026, 6, 2, 8, 40, 0); // 08:40 local
    const delay = calculateDelayMinutes(10, { arrivalTime: '08:30' }, now);
    // Scheduled 10 min ago + 10 min ETA = 20 min delayed
    assert.equal(delay, 20);
});

test('smoothSpeedKmph dampens sudden traffic stops without crashing speed to zero', () => {
    const afterStop = smoothSpeedKmph(45, 0);
    assert.ok(afterStop > 35 && afterStop < 45);

    const accelerating = smoothSpeedKmph(30, 60);
    assert.equal(accelerating, 39);
});

test('isPlausibleGpsReading rejects low-accuracy cell-tower noise and >160 km/h teleportation', () => {
    const noisy = isPlausibleGpsReading({
        nextLocation: { latitude: 28.205, longitude: 76.796 },
        accuracyMeters: 350
    });
    assert.equal(noisy.valid, false);

    const teleport = isPlausibleGpsReading({
        previousLocation: { latitude: 28.197, longitude: 76.617 },
        previousTimestamp: new Date('2026-07-02T08:00:00Z'),
        nextLocation: { latitude: 28.459, longitude: 77.026 }, // ~50 km away
        nextTimestamp: new Date('2026-07-02T08:01:00Z'), // 1 min later -> 3000 km/h
        accuracyMeters: 15
    });
    assert.equal(teleport.valid, false);

    const validHighway = isPlausibleGpsReading({
        previousLocation: { latitude: 28.197, longitude: 76.617 },
        previousTimestamp: new Date('2026-07-02T08:00:00Z'),
        nextLocation: { latitude: 28.205, longitude: 76.796 }, // ~17.6 km away
        nextTimestamp: new Date('2026-07-02T08:20:00Z'), // 20 min later -> ~53 km/h
        accuracyMeters: 12
    });
    assert.equal(validHighway.valid, true);
    assert.ok(validHighway.distanceKm > 17);
});

test('resolveNextStopIndex recovers downstream stop progression after cellular dead zone', () => {
    // Bus was stuck at index 0 (Rewari), GPS returns at Manesar (index 2)
    const recoveredIndex = resolveNextStopIndex(
        sampleStops,
        { latitude: 28.351, longitude: 76.94 },
        0
    );
    // Entered Manesar geofence -> next target is Gurgaon Bus Stand (index 3)
    assert.equal(recoveredIndex, 3);
});
