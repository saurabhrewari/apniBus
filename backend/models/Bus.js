// backend/models/Bus.js
const mongoose = require('mongoose');

const LocationSchema = new mongoose.Schema(
    {
        latitude: {
            type: Number,
            required: true
        },
        longitude: {
            type: Number,
            required: true
        }
    },
    { _id: false }
);

const BusSchema = new mongoose.Schema({
    busNumber: {
        type: String,
        required: true,
        unique: true
    },
    model: {
        type: String,
        trim: true
    },
    busType: {
        type: String,
        trim: true,
        default: 'Standard'
    },
    routeId: {
        type: String,
        trim: true,
        index: true
    },
    route: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Route',
        index: true
    },
    stops: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Stop'
    }],
    departureTime: {
        type: String
    },
    arrivalTime: {
        type: String
    },
    seatsAvailable: {
        type: Number,
        default: 30
    },
    occupiedSeats: {
        type: Number,
        default: 0,
        min: 0
    },
    totalSeats: {
        type: Number,
        default: 30
    },
    assignedDriverId: {
        type: String,
        trim: true
    },
    gpsDeviceId: {
        type: String,
        trim: true,
        sparse: true,
        index: true
    },
    heading: {
        type: Number,
        min: 0,
        max: 360,
        default: null
    },
    ignitionOn: {
        type: Boolean,
        default: null
    },
    batteryPercent: {
        type: Number,
        min: 0,
        max: 100,
        default: null
    },
    lastGpsAccuracyMeters: {
        type: Number,
        min: 0,
        default: null
    },
    odometerKm: {
        type: Number,
        default: 0,
        min: 0
    },
    averageSpeedKmph: {
        type: Number,
        default: 28,
        min: 1
    },
    currentStopIndex: {
        type: Number,
        default: 0
    },
    currentLocation: {
        type: LocationSchema,
        default: null
    },
    isJourneyActive: {
        type: Boolean,
        default: false
    },
    isActive: {
        type: Boolean,
        default: true,
        index: true
    },
    liveStatus: {
        type: String,
        enum: ['offline', 'online', 'idle'],
        default: 'offline',
        index: true
    },
    lastActiveAt: {
        type: Date,
        default: null,
        index: true
    },
    lastEta: {
        nextStopId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Stop'
        },
        nextStopName: String,
        distanceKm: Number,
        etaMinutes: Number,
        status: String,
        delayMinutes: Number,
        calculatedAt: Date
    }
}, { timestamps: true });

BusSchema.pre('validate', function normalizeSeats() {
    const totalSeats = Math.max(Number(this.totalSeats) || 0, 0);
    const availableModified = this.isModified('seatsAvailable') && !this.isModified('occupiedSeats');
    const hasOccupiedSeats =
        !availableModified &&
        this.occupiedSeats !== undefined &&
        this.occupiedSeats !== null;

    const derivedOccupiedSeats = hasOccupiedSeats
        ? Number(this.occupiedSeats)
        : totalSeats - (Number(this.seatsAvailable) || 0);
    const occupiedSeats = Math.min(Math.max(derivedOccupiedSeats || 0, 0), totalSeats);

    this.totalSeats = totalSeats;
    this.occupiedSeats = occupiedSeats;
    this.seatsAvailable = Math.max(totalSeats - occupiedSeats, 0);
});

BusSchema.index({ routeId: 1, isActive: 1 });

module.exports = mongoose.model('Bus', BusSchema);
