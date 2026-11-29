# ApniBus QA & Production Readiness Report

Date: 2026-11-29

## 1. Automated & Build Verification

- **Backend Automated Unit Tests (`npm --prefix backend test`)**: 12 / 12 passed (`verifyToken`, `signToken`, `haversineDistanceKm`, `calculateEtaForBus`, `validateCoordinates`, `Bus` seat derivation & clamping, `Stop` GeoJSON sync, `LocationHistory` GeoJSON sync).
- **Frontend Production Build (`npm --prefix frontend run build`)**: Passed with Vite (`dist/` bundle generated with route-level code splitting for `HomePage`, `PassengerPage`, `SearchResultsPage`, `LiveStatusPage`, `DriverPage`, `AuthorityPage`, and `AuthorityBusStatusPage`).
- **Database & Bootstrap Health**: Connected to MongoDB (`mongoState: 1`, `mongoStatus: "connected"`), automatically synchronizing default `authority` (`admin@apnibus.com`), `driver` (`DRIVER_001`), 4 corridor stops (`Rewari Stand`, `Dharuhera`, `Manesar`, `Gurgaon Bus Stand`), `Route_101`, `HR47-1001`, and stop schedules.

## 2. Bugs Found & Fixed

| # | Bug | Root Cause | Fix & Verification |
| :- | :--- | :--- | :--- |
| 1 | **Mongoose 9 `pre('validate')` Crash (`TypeError: next is not a function`)** | `Bus.js`, `Stop.js`, and `LocationHistory.js` declared `pre('validate', function(next) { ... next(); })`. Mongoose 9 (`^9.9.1`) no longer passes a `next` callback to synchronous `pre('validate')` hooks. | Removed `next` callback invocation from all three models and added unit tests in `backend/tests/validate.test.js`. |
| 2 | **`seatsAvailable` Ignored on Bus Creation** | `BusSchema` defaulted `occupiedSeats` to `0`, so `this.occupiedSeats !== undefined` was always `true` during validation, overwriting `seatsAvailable` with `totalSeats`. | Checked `this.isModified('seatsAvailable') && !this.isModified('occupiedSeats')` in `Bus.js` and normalized seat payloads in `routes/buses.js`. |
| 3 | **Unmatched Search Query Returning All Buses** | In `routes/search.js`, when `from`, `to`, or `query` matched zero stops/routes, `busConditions` was empty (`[]`) and `Bus.find({})` returned every bus in the database. | Short-circuited `GET /api/search` to return `results: []` when a search filter is active and `busConditions` is empty, plus added single-bound `from` / `to` route filtering. |
| 4 | **Mass Assignment on `PATCH /api/buses/:id`** | `Object.assign(bus, updates)` merged un-whitelisted `req.body` fields onto `Bus`, allowing driver sessions to mutate administrative fields. | Added explicit `AUTHORITY_MUTABLE_FIELDS` and `DRIVER_MUTABLE_FIELDS` whitelists in `routes/buses.js`. |
| 5 | **`stop-trip` Missing Broadcast & `manual-check-in` Offline State** | `stop-trip` in `server.js` only emitted `trip-stopped` to the driver socket instead of broadcasting `emitBusPayload` to route watchers; `manual-check-in` did not set `liveStatus: 'online'`. | Broadcast `emitBusPayload` on `stop-trip` and updated `manual-check-in` to mark the vehicle `online` with active timestamps. |
| 6 | **Stale Default Accounts & Missing Self-Service Auth UI** | Pre-existing `admin@apnibus.com` and `DRIVER_001` records in MongoDB had mismatched password hashes, and the frontend lacked Signup, Password Reset, and Operator Provisioning UI. | Added startup credential synchronization in `utils/bootstrap.js`, flexible `driverId`/email lookup in `POST /api/users/login`, `POST /api/users/reset-password`, and UI tabs for Sign In, Bootstrap/Provisioning, and Password Reset. |

## 3. Functional & UI/UX Verification Matrix

- **Gateway (`/`)**: Verified live `API Online` and `DB Ready` indicators, hero Quick Search (`HR47-1001`), popular stop chips, telemetry architecture diagram, and role workspace cards.
- **Passenger Planner (`/passenger`)**: Verified Station-to-Station search (`Rewari Stand` to `Gurgaon Bus Stand`), 1-click Origin/Destination Swap button, Popular Corridor cards, Direct Bus Lookup, Recent Lookups, and Nearby Boarding Stations GPS trigger.
- **Search Results (`/search-results`)**: Verified 3-column visual transit cards, route progress diagram, `SeatOccupancyBar`, filter pills (`All`, `Live GPS Online`, `Seats Available`, `On Time`), and sorting (`Live & Recommended`, `Fastest ETA`, `Most Seats Free`, `Bus Number A–Z`).
- **Live Status (`/live-status`)**: Verified Journey Progress bar, 4 visual KPI cards (Approaching Stop, Estimated Arrival, Schedule Status, Conic Seat Capacity ring), Leaflet map toggle, and Vertical Route Timeline.
- **Driver Cockpit (`/driver`)**: Verified invalid-credential error handling, `Sign In` and `Change / Reset PIN` modes, `DRIVER_001` login, vehicle & route selector, cruising speed bar, 1-tap stop check-in, and `-1`/`+1` seat occupancy controls.
- **Authority Command Center (`/authority` & `/authority/bus/:busNumber`)**: Verified `Sign In` / `Bootstrap Admin` / `Reset Password` tabs, 8 KPI metric cards, 4 accessible workspace tabs (`Overview & Live Radar`, `Fleet & Assignments`, `Routes, Stops & Schedules`, `Operations & Audit`), fleet sorting/pagination, operator provisioning, and straight-line corridor inspector.
- **Error Handling & Responsiveness**: Verified custom 404 Not Found page on invalid paths and responsive layout across mobile (`390x844`), tablet (`768x1024`), and desktop (`1440x900`) viewports.

## 4. Deployment

- **Production URL**: [https://apnibus-fuao.onrender.com](https://apnibus-fuao.onrender.com)
- **GitHub Branch**: `main`
