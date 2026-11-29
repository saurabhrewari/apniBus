# ApniBus Change Log

## 2026-11-29

### Bug Fixes
- **Mongoose 9 `pre('validate')` Hook Crash (`Bus.js`, `Stop.js`, `LocationHistory.js`)**: Removed the legacy `next` callback parameter from synchronous `pre('validate')` hooks in `BusSchema`, `StopSchema`, and `LocationHistorySchema`, fixing `TypeError: next is not a function` under Mongoose 9 (`^9.9.1`) when creating or saving buses, stops, and GPS location history.
- **Seat Availability Normalization Precedence (`Bus.js`, `routes/buses.js`)**: Fixed `BusSchema.pre('validate')` and `POST /api/buses` where Mongoose's `occupiedSeats: { default: 0 }` caused `seatsAvailable` to be overwritten by `totalSeats` when creating a bus with only `totalSeats` and `seatsAvailable`.
- **Search API Unmatched Filter Fallback (`routes/search.js`)**: Fixed `GET /api/search` returning all buses in the database when a `query`, `from`, or `to` station filter matched zero stops/routes, and added single-bound station verification when only `from` or only `to` is specified.
- **Role-Based Field Whitelisting on `PATCH /api/buses/:id` (`routes/buses.js`)**: Restricted mutable fields by role (`AUTHORITY_MUTABLE_FIELDS` vs. `DRIVER_MUTABLE_FIELDS`) instead of merging raw `req.body` onto the `Bus` document.
- **Socket.IO `stop-trip` & `manual-check-in` Broadcasts (`server.js`)**: Broadcast `emitBusPayload(io, bus, stoppedPayload)` when a driver stops a trip so passenger and authority views immediately reflect the `idle` state, and updated `manual-check-in` to mark the bus `online` and sync stop coordinates when available.
- **Account Synchronization & Flexible Driver Login (`utils/bootstrap.js`, `routes/users.js`)**: Added idempotent startup synchronization for the documented default accounts (`admin@apnibus.com` / `Admin12345` and `DRIVER_001` / `Driver12345`), default corridor (`Route_101`), stops, bus (`HR47-1001`), and schedules, and allowed driver login via either `DRIVER_001` or `driver_001@apnibus.local`.

### Security & API Enhancements
- **NoSQL Operator Injection Hardening (`routes/operations.js`, `routes/buses.js`, `routes/users.js`)**: Coerced query and body string identifiers (`status`, `busNumber`, `routeNumber`, `driverId`, `entityType`, `action`, `actorRole`) to primitive strings.
- **Self-Service Auth & User Provisioning APIs (`routes/users.js`)**: Added `GET /api/users/bootstrap-status`, `GET /api/users` (authority-protected operator directory), and `POST /api/users/reset-password` (self-service PIN/password change with current password or authority override).

### UI/UX & Performance Redesign
- **Design System & Visual Primitives (`index.css`, `tailwind.config.js`, `AppNavbar.jsx`, `UiIcons.jsx`)**: Introduced a sticky top navigation bar with live API/DB/Socket indicators (`LiveDot`), mobile role switcher bar, custom transit SVG icons, visual `SeatOccupancyBar` progress meters, conic `.occupancy-ring` gauges, balanced headings (`text-wrap: balance`), accessible `:focus-visible` rings, and custom scrollbars.
- **Gateway, Passenger & Search Results (`HomePage.jsx`, `PassengerPage.jsx`, `SearchResultsPage.jsx`, `SearchDashboard.jsx`)**: Added an instant hero Quick Bus Finder, 1-click Origin/Destination Swap button, popular corridor presets, quick filter pills (`All`, `Live GPS Online`, `Seats Available`, `On Time`), sorting (`Live & Recommended`, `Fastest ETA`, `Most Seats Free`, `Bus Number A–Z`), loading skeletons, and 3-column visual transit cards.
- **Split-Pane Live Tracker & Driver Cockpit (`LiveStatusPage.jsx`, `RouteDetails.jsx`, `DriverPage.jsx`)**: Built a split-pane Leaflet map + vertical route timeline with 4 visual KPI cards, and redesigned `DriverPage` into an operator cockpit with cruising speed bar, 1-tap stop check-in button, touch-friendly `-1`/`+1` seat controls, and PIN reset tab.
- **Tabbed Authority Command Center & 404 Page (`AuthorityPage.jsx`, `AuthorityBusStatusPage.jsx`, `App.jsx`)**: Organized Authority management into four accessible workspace tabs (`Overview & Live Radar`, `Fleet & Assignments`, `Routes, Stops & Schedules`, `Operations & Audit`) with fleet sorting, pagination, operator account provisioning, and a dedicated 404 Not Found screen.

## 2026-09-08

- Hardened Socket.IO write events so live location, manual check-in, seat updates, and trip stop actions require an authenticated driver or authority when `REQUIRE_AUTH=true`.
- Sent the driver JWT in the Socket.IO handshake and kept passenger route subscriptions public.
- Added a 100 KB JSON request-body limit to reduce oversized request abuse.
- Made malformed JWTs fail safely without throwing timing-safe comparison or decoding errors.
- Added token verification tests and kept all tracking and coordinate tests passing.
- Added the bus favicon to remove the browser console 404 on `/favicon.ico`.
- Removed expected login-failure console errors from the driver and authority screens while preserving the visible error message.
- Applied npm security fixes; backend and frontend production dependency audits now report zero vulnerabilities.
- Protected legacy journey mutations and the bulk bus deletion endpoint with role-based authentication.
- Restricted public registration to passenger accounts after the one-time first-authority bootstrap.
- Enforced strict driver-to-bus ownership for Socket.IO and REST seat/location management, including unassigned buses.
- Added graceful SIGTERM/SIGINT shutdown, disabled the Express fingerprint header, added production HSTS, and made the frontend default to same-origin API calls in production.
- Added JWT header validation so only `HS256` JWT tokens are accepted.
- Made Render production mode and the deployed CORS origin explicit in `render.yaml`.
- Verified the deployed public/protected API status matrix and recorded it in the QA report.
- Added auth session restoration through `/api/users/me` and explicit logout controls for authority and driver consoles.
- Added responsive browser smoke coverage for mobile, tablet, and desktop passenger layouts.
- Added environment and deployed-commit version fields to `/api/health` for rollout verification.
