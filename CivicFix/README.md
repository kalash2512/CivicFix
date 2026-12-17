# CivicFix — Smart Public Issue Reporting and Resolution Platform

An MCA final-year major project: a server-rendered web application that connects citizens, municipal maintenance staff and administrators to report, assign, resolve and analyse civic problems.

**Quick start** (Node.js 20.19+ and a running MongoDB):

```bash
npm install
cp .env.example .env        # Windows: copy .env.example .env
npm run seed
npm start                   # open http://localhost:3000
```

---

## 1. Introduction
Citizens report problems such as potholes, garbage accumulation, broken streetlights, water leakage and blocked drains, with photographs and an exact map location. Administrators review and assign them, staff resolve them and attach evidence, and everyone follows the same history.

## 2. Problem statement
Public infrastructure complaints are usually made by phone, on paper or in person. They are hard to track, locations are vague, the same fault is reported repeatedly, deadlines are not visible and there is little accountability.

## 3. Objectives
- Make civic complaint reporting easy.
- Improve transparency and accountability.
- Reduce resolution delays.
- Let citizens track their complaints.
- Help authorities decide using data.

## 4. Existing system and its limitations
Telephone helplines, written applications, office visits or general-purpose messaging groups.

- No unique ID or reliable status for a complaint.
- Imprecise locations and no standard photographic evidence.
- Manual routing, with no view of staff workload.
- Duplicate reports waste effort.
- Missed deadlines go unnoticed.
- Little data for planning.

## 5. Proposed system and advantages
A single web platform with three roles, a controlled complaint lifecycle enforced on the server, GPS coordinates on OpenStreetMap, rule-based duplicate and overdue detection, in-app notifications and live dashboards.

Advantages: traceable history, exact locations, clear ownership, early warning on delays, fewer duplicate jobs and measurable performance.

## 6. Features
| Citizen | Maintenance staff | Administrator |
|---|---|---|
| Register, log in, profile | Dedicated dashboard | Dashboard with 10 counters and 6 charts |
| Submit with up to 3 photos and a map pin | Assigned complaints only | View, search and filter all complaints |
| Edit while *Submitted* | Priority task list | Assign and reassign staff |
| Withdraw while *Submitted*/*Under Review* | Start work, resolve with evidence | Change urgency, reject with reason |
| Track history, remarks, resolution photos | Progress remarks | Review duplicate flags |
| Search by complaint ID, filter, paginate | Pending / completed / overdue lists | Manage citizens, staff, categories |
| Browse public complaints and upvote | Assignment map, performance figures | Complaint map, workload, CSV export |
| In-app notifications | In-app notifications | In-app notifications |

## 7. Technology stack
| Layer | Technology |
|---|---|
| Views | EJS, HTML5, CSS3, Bootstrap 5, vanilla JavaScript, Font Awesome |
| Server | Node.js, Express 5, Express Router |
| Database | MongoDB, Mongoose |
| Sessions and security | express-session, connect-mongo, bcryptjs, express-validator, Helmet, express-rate-limit, custom CSRF middleware, dotenv |
| Features | Multer, Leaflet + OpenStreetMap (Nominatim search), Chart.js, csv-writer |
| Testing | Jest, Supertest |

All front-end libraries are served from `node_modules`, not from a CDN.

## 8. System architecture
```
Browser (EJS pages + Bootstrap + vanilla JS)
        |  HTTP
Express: Helmet -> rate limit -> body parsing -> sanitise -> session -> CSRF -> load user
        |
Routes (per role) -> Validators -> Controllers -> Services -> Mongoose models -> MongoDB
```
- **Routes** map URLs to handlers and apply role guards.
- **Controllers** translate HTTP requests into service calls and choose the view.
- **Services** hold the business rules (workflow, duplicates, analytics, voting, notifications).
- **Models** define schemas, validation and indexes.

### How a request works (useful for the viva)
1. A citizen submits the form (`multipart/form-data`) to `POST /citizen/complaints`.
2. Middleware confirms the session and the *citizen* role; Multer reads the files into memory.
3. The CSRF token is compared with the one in the session; text fields are sanitised and validated.
4. `complaintService.create` checks the category, verifies each file's leading bytes, saves the images, creates the document with a complaint ID, GeoJSON point and deadline, writes a `ComplaintUpdate`, runs duplicate detection and creates notifications.
5. The server redirects (Post/Redirect/Get) to the detail page, which EJS renders.

## 9. Folder structure
```
CivicFix/
├── app.js                 Express application factory (used by server and tests)
├── server.js              Connects to MongoDB and listens
├── config/                env.js, db.js
├── controllers/           HTTP handlers
├── middleware/            auth, csrf, upload, sanitize, validate, view, rateLimit, errorHandler
├── models/                User, Category, Complaint, ComplaintUpdate, Vote, Notification
├── routes/                index, auth, complaint, citizen, staff, admin
├── services/              business logic
├── validators/            express-validator rules
├── utils/                 constants, errors, helpers, similarity, files
├── views/                 layouts, partials, public, auth, admin, citizen, staff, complaints, errors
├── public/                css, js, images, uploads
├── scripts/               seed.js, createAdmin.js, seed-assets/
└── tests/                 Jest + Supertest suites
```

## 10. Database design
| Collection | Main fields | Indexes |
|---|---|---|
| `users` | name, email, password (hash), role, phone, address, isActive, timestamps | unique `email`; `role` |
| `categories` | name, description, isActive, timestamps | unique `name` (case-insensitive) |
| `complaints` | complaintId, user, title, description, category, urgency, address, area, latitude, longitude, location (GeoJSON), images, assignedStaff, assignedAt, status, expectedResolutionDate, resolvedAt, resolutionNotes, resolutionEvidence, rejectionReason, duplicate, withdrawal, voteCount, timestamps | unique `complaintId`; `2dsphere` on `location`; `user+createdAt`; `assignedStaff+status`; `status+expectedResolutionDate`; `category+createdAt` |
| `complaintupdates` | complaint, previousStatus, newStatus, updatedBy, remarks, timestamp | `complaint+timestamp` |
| `votes` | complaint, user, createdAt | **unique `complaint+user`** |
| `notifications` | user, complaint, message, type, isRead, createdAt | `user+isRead+createdAt` |

Relationships: a user has many complaints and notifications; a category has many complaints; a complaint has many updates and votes; a staff user has many assigned complaints. A `sessions` collection is also created by connect-mongo for login sessions.

## 11. Routes
Server-rendered pages use HTML forms. Requests sent with `Accept: application/json` receive JSON errors with proper status codes (401, 403, 404, 409, 422).

| Method and path | Access | Purpose |
|---|---|---|
| GET `/`, `/health` | Public | Landing page, health check |
| GET/POST `/auth/login`, `/auth/register` | Guest | Authentication |
| POST `/auth/logout` | Any user | End session |
| GET/POST `/profile`, POST `/profile/password` | Logged in | Profile |
| GET `/media/:id/:filename` | Authorised viewers | Complaint photographs |
| GET `/notifications`, `/notifications/unread-count` | Logged in | List, count |
| POST `/notifications/read-all`, `/:id/read`, `/:id/open` | Logged in | Mark read, open |
| GET `/complaints`, `/complaints/:id` | Citizen | Public browse and public view |
| POST / DELETE `/complaints/:id/vote` | Citizen | Add / remove upvote (JSON) |
| GET `/citizen/dashboard`, `/citizen/complaints`, `/citizen/complaints/new` | Citizen | Pages |
| POST `/citizen/complaints` | Citizen | Submit |
| GET `/citizen/complaints/:id`, `/:id/edit` | Owner | Detail, edit form |
| POST `/citizen/complaints/:id`, `/:id/withdraw` | Owner | Update, withdraw |
| GET `/staff/dashboard`, `/staff/complaints`, `/staff/map`, `/staff/complaints/:id` | Staff | Pages |
| POST `/staff/complaints/:id/status`, `/:id/remarks` | Assigned staff | Progress and resolve |
| GET `/admin/dashboard`, `/admin/complaints`, `/admin/complaints/:id` | Admin | Pages |
| GET `/admin/complaints/export.csv` | Admin | CSV (respects filters) |
| POST `/admin/complaints/:id/{status,assign,urgency,reject,remarks,duplicate}` | Admin | Actions |
| GET `/admin/{map,overdue,duplicates,workload}` | Admin | Monitoring |
| GET `/admin/citizens`, `/admin/citizens/:id`; POST `/:id/toggle` | Admin | Citizens |
| GET `/admin/staff`, `/staff/new`, `/staff/:id/edit`; POST `/admin/staff`, `/:id`, `/:id/toggle` | Admin | Staff accounts |
| GET/POST `/admin/categories`; POST `/:id`, `/:id/toggle`, `/:id/delete` | Admin | Categories |

## 12. Installation

### Node.js
Install Node.js **20.19 or newer** (the current LTS is suitable) from nodejs.org. Check with `node -v`.

### MongoDB
Use one of:
- **Local:** install MongoDB Community Server (7.0 or newer; this project was tested with 7.0) and start the service (on Windows it can run as a service from the installer). Default URI: `mongodb://127.0.0.1:27017/civicfix`.
- **Docker:** `docker run -d --name civicfix-mongo -p 27017:27017 mongo:7`
- **MongoDB Atlas:** create a free cluster and put its connection string in `MONGODB_URI`.

### Environment configuration
Copy `.env.example` to `.env`.

| Variable | Meaning |
|---|---|
| `NODE_ENV` | `development` or `production` |
| `PORT` | HTTP port |
| `MONGODB_URI` | Database connection string |
| `SESSION_SECRET` | Long random string. Required in production; if left as the placeholder in development a random one is generated at each start (users are logged out on restart) |
| `SESSION_HOURS` | Session lifetime |
| `TRUST_PROXY` | `1` behind an HTTPS reverse proxy |
| `APP_TIMEZONE` | Time zone for dates and monthly trends |
| `MAP_DEFAULT_LAT`, `MAP_DEFAULT_LNG` | Initial map centre |
| `SEED_PASSWORD` | Password for demo accounts |

In production, cookies are `Secure`, so the site must be served over HTTPS.

### Run
```bash
npm install
npm start          # or: npm run dev  (restarts on file changes)
```

An internet connection is needed for map tiles and address search. The rest of the application works offline.

## 13. Demo data
```bash
npm run seed
```
Creates 1 administrator, 3 citizens, 2 staff, 10 categories, 24 complaints around Pune, plus history, votes and notifications. Running it again adds nothing that already exists. Sample photographs are simple illustrations, not real photos. Dates are relative to the day you first seed; for a fresh set before a demonstration, drop the `civicfix` database and seed again.

For an empty system without demo data:
```bash
npm run create-admin -- "Your Name" admin@example.org "StrongPass123"
```
Then add categories and staff from the admin pages.

## 14. Demo login credentials
Password for all accounts: **`Demo@12345`** (or your `SEED_PASSWORD`).

| Role | Email |
|---|---|
| Administrator | admin@civicfix.demo |
| Citizen | amit@civicfix.demo |
| Citizen | priya@civicfix.demo |
| Citizen | rahul@civicfix.demo |
| Staff | suresh@civicfix.demo |
| Staff | neha@civicfix.demo |

These are for local demonstration only. The seed script refuses to run with `NODE_ENV=production` unless `--force` is given.

## 15. Complaint workflow
```
Submitted -> Under Review -> Assigned -> In Progress -> Resolved
    \______________\______________\___________\------> Rejected (admin, reason required)
```
| Change | Who |
|---|---|
| Submitted → Under Review | Admin |
| Under Review → Assigned | Admin (assign action) |
| Assigned → In Progress | Assigned staff or admin |
| In Progress → Resolved | Assigned staff or admin; resolution notes required, photos optional |
| Any open status → Rejected | Admin; reason required |

Rules enforced in the service layer:
- Any other change returns **409 Conflict**.
- Each change is applied atomically (the update only succeeds if the status has not changed meanwhile) and writes a `ComplaintUpdate` with previous status, new status, user, time and remarks. Edits, remarks, reassignment, urgency changes and withdrawal are also recorded.
- Citizens can edit only while *Submitted*, withdraw only while *Submitted* or *Under Review*.
- Withdrawal is a **soft delete**: the record stays, is hidden from staff and the public, and is excluded from statistics.
- Resolved and rejected complaints are final and keep their history.
- A staff account with open complaints cannot be deactivated until they are reassigned.

### Privacy
Other citizens see a public view only: title, description, category, location, photos, votes and status timeline. Reporter identity, contact details, remarks, resolution notes and withdrawn or rejected complaints are not shown. Photographs are served through an authorisation check, not as public static files.

## 16. Map integration
- Leaflet renders OpenStreetMap tiles.
- On the form, the citizen can click the map, drag the marker, search (Nominatim), type coordinates or use the browser Geolocation API (works on `localhost` or HTTPS).
- Reverse geocoding suggests the address and area; both remain editable.
- Coordinates are stored as numbers and as a GeoJSON point (`[longitude, latitude]`).
- Detail pages show the location and public reports within 500 m; admins and staff have overview maps.

The public OpenStreetMap and Nominatim services have usage policies suited to light use such as a demonstration. Use a commercial or self-hosted provider for real deployment.

## 17. Duplicate detection (rule-based, not AI)
On submission and edit, a `$geoNear` query finds complaints that are:
1. in the same category,
2. within **100 metres**,
3. submitted in the previous **30 days**,
4. not withdrawn or rejected.

Titles are then compared after removing punctuation and common words, using the larger of the **Jaccard** word-set index and the **Sørensen–Dice** character-pair coefficient. A score of **0.4** or more flags the complaint. The admin confirms or dismisses the flag. Nothing is deleted or rejected automatically. The thresholds are in `utils/constants.js`.

## 18. SLA-based overdue detection
| Urgency | Target |
|---|---|
| Critical | 3 days |
| High | 7 days |
| Medium | 14 days |
| Low | 14 days |

The deadline is stored at submission and recalculated from the submission date if urgency changes. A complaint is overdue when the deadline has passed and it is still open and not withdrawn. This is calculated when pages are requested, so no background job is needed.

## 19. Notification workflow
| Event | Recipient |
|---|---|
| Complaint submitted | Reporter and administrators |
| Assigned or reassigned | Staff member and reporter |
| Status or urgency change, remark | Reporter (staff also for urgency) |
| Resolved | Reporter |
| Rejected | Reporter and assigned staff |
| Withdrawn | Administrators |

The bell shows the unread count and checks for new items every 45 seconds. Opening a notification marks it read and leads to the complaint.

## 20. Security
- bcrypt password hashing (12 rounds); hashes are never selected by default.
- Server-side sessions in MongoDB; `httpOnly`, `SameSite=Lax`, `Secure` in production; ID regenerated at login.
- Role guards plus per-record ownership checks.
- CSRF synchroniser token on every state-changing request.
- Input forced to plain strings (blocks operator injection), validated, and HTML-escaped by EJS.
- Helmet headers including a Content Security Policy without inline scripts.
- Rate limits on login, registration and writes.
- Uploads: JPEG/PNG/WEBP only, checked by file signature, 5 MB and 3 files maximum, random file names.
- CSV cells are protected against spreadsheet formula injection.

## 21. Testing
MongoDB must be running. The tests use a separate database, `civicfix_test` (override with `MONGODB_URI_TEST`), and **erase it**.
```bash
npm test
```
49 tests cover authentication, sessions, CSRF, rate limiting, role access, submission and upload checks, edit and withdrawal rules, privacy, the lifecycle and invalid transitions, history, voting, notifications, duplicate detection, deadlines, dashboard figures, search, pagination, CSV export and administration.

## 22. Known limitations
- A status change and its history record are two separate writes (no multi-document transaction, which needs a replica set).
- Photographs are stored on the local disk.
- There is no email verification or forgotten-password flow; an admin can reset staff passwords.
- Notifications are polled rather than pushed.
- The interface is English only.

## 23. Future enhancements (not implemented)
- AI-based image classification.
- Email and SMS notifications.
- Real-time updates with Socket.IO.
- Android and iOS applications.
- Multi-language support.
- Predictive analytics.
- Integration with official municipal systems.
