# CampusPulse

**Your Campus. Your Events. One Pulse.**

CampusPulse is a full-stack college event discovery, registration, digital QR ticketing, volunteer check-in, analytics, and Gemini AI-assisted FAQ/drafting platform built with JavaScript (React + Vite, Node.js + Express, and Firebase).

---

## 1. Main Features

- **Google Authentication & Role-Based Access Control:** Sign in with any Google account via Firebase Authentication; server-verified profiles in Cloud Firestore (`Users`) with `student`, `organizer`, and `volunteer` roles.
- **Event Management & Live Discovery:** Organizers create, save as draft, edit, publish, and cancel events. Students browse published events with combined title search, category, date, and venue filtering, upcoming-date sorting, and real-time seat availability (`onSnapshot`).
- **Individual & Team Event Registration:** Atomic seat allocation via Firestore transactions, verified teammate account lookup, duplicate-registration prevention, multi-day & team-wide schedule conflict warnings with explicit user confirmation, and idempotent cancellations.
- **Cryptographic QR Passes & Volunteer Check-In:** CSPRNG-issued pass tokens (`SHA-256` hashed in `EventPasses`), downloadable/printable QR passes (**My Passes**), organizer-assigned volunteer check-in desk with browser camera scanner (`html5-qrcode`) and manual token fallback, and duplicate-scan prevention.
- **AI Features (Backend-Only Gemini Integration):**
  - **Fest Concierge:** Context-aware student event Q&A grounded strictly in published Firestore events.
  - **Event Draft Generator:** Organizer assistant generating editable draft titles, summaries, descriptions, agendas, and participant requirements (never auto-published).
- **Organizer Dashboard & CSV Export:** Real-time summary cards, registration and attendance analytics, interactive Recharts visualizations, multi-criteria filters, and Excel-safe UTF-8 BOM CSV exports with formula-injection protection.

---

## 2. Technology Stack

- **Language:** JavaScript (ES Modules & JSX — no TypeScript)
- **Frontend (`client/`):** React 19, Vite 8, React Router DOM 7, Firebase Modular Web SDK 13, `qrcode`, `html5-qrcode`, `recharts`
- **Backend (`server/`):** Node.js, Express 5, Firebase Admin SDK 14, Google GenAI SDK (`@google/genai`), Helmet, CORS, dotenv
- **Database & Auth:** Firebase Cloud Firestore & Firebase Authentication

---

## 3. Project Folder Structure

```text
CampusPulse/
├── client/
│   ├── public/images/
│   ├── src/
│   │   ├── assets/{images,icons}/
│   │   ├── components/
│   │   │   ├── ai/                  # EventDraftGenerator.jsx, FestConciergePanel.jsx
│   │   │   ├── common/              # AppNavbar.jsx, ProtectedRoute.jsx
│   │   │   ├── dashboard/           # AnalyticsCharts.jsx, DashboardFilters.jsx, EventOverviewTable.jsx, SummaryCardsGrid.jsx
│   │   │   ├── events/              # EventCard.jsx, EventFilters.jsx, EventForm.jsx, SeatAvailabilityBar.jsx
│   │   │   ├── passes/              # PassCard.jsx
│   │   │   ├── registration/        # RegistrationPanel.jsx
│   │   │   └── scanner/             # QrScannerPanel.jsx
│   │   ├── context/                 # AuthContext.jsx
│   │   ├── hooks/                   # useAuth.js, useEventSeats.js
│   │   ├── pages/                   # Login, Student, Organizer, Volunteer, Registrations, Passes, Concierge, Details, 403/404
│   │   ├── services/                # api.js, firebase.js, authService.js, eventService.js, registrationService.js, passService.js, checkInService.js, aiService.js, organizerService.js
│   │   ├── utils/                   # eventHelpers.js, passTokenCache.js, roleRoutes.js
│   │   ├── App.jsx
│   │   ├── main.jsx
│   │   └── index.css
│   ├── .env.example
│   ├── .gitignore
│   ├── index.html
│   ├── package.json
│   └── vite.config.js
├── server/
│   ├── src/
│   │   ├── config/                  # aiConfig.js, firebaseAdmin.js
│   │   ├── controllers/             # ai, auth, checkIn, event, organizer, pass, registration controllers
│   │   ├── middleware/              # rateLimit.js, requireRole.js, verifyToken.js
│   │   ├── routes/                  # ai, auth, checkIn, event, organizer, pass, registration routes
│   │   ├── services/                # ai, checkIn, event, gemini, organizerDashboard, pass, registration, user services
│   │   ├── utils/                   # aiValidation.js, csvExport.js, eventValidation.js, scheduleConflict.js
│   │   ├── app.js
│   │   └── server.js
│   ├── tests/                       # Node.js test runner integration & unit suites
│   ├── .env.example
│   └── package.json
├── firestore.rules
├── firestore.indexes.json
├── .gitignore
└── README.md
```

---

## 4. Prerequisites

- **Node.js** (v18+ LTS; tested with v26.14.0) and **npm** (tested with 11.21.3)
- A **Firebase Project** (with Authentication and Cloud Firestore enabled)
- A **Google Gemini API Key** (from Google AI Studio, for Fest Concierge & Event Draft Generator)
- Modern web browser (Chrome, Edge, Firefox, or Safari; camera access requires `localhost` or HTTPS)

---

## 5. Installation & Running Locally

Install dependencies for both `client/` and `server/`:

```bash
# Terminal 1 - Frontend dependencies
cd client
npm install

# Terminal 2 - Backend dependencies
cd server
npm install
```

Run both development servers in **two separate terminals**:

**Terminal 1 — Frontend (`http://localhost:5173`):**
```bash
cd client
npm run dev
```

**Terminal 2 — Backend (`http://localhost:5000`):**
```bash
cd server
npm run dev
```

To start the backend without `nodemon`:
```bash
cd server
npm start
```

---

## 6. Firebase & Gemini Setup

### A. Firebase Project, Web App & Google Authentication
1. Open the [Firebase Console](https://console.firebase.google.com/) and create a project (e.g., `CampusPulse`).
2. Under **Project Overview**, click the **Web (`</>`)** icon to register a Web App and copy the `firebaseConfig` values into `client/.env`.
3. Navigate to **Authentication → Sign-in method**, enable **Google**, and confirm `localhost` is listed under **Authentication → Settings → Authorized domains**.
4. Navigate to **Firestore Database → Create database** and choose your region.

### B. Backend Firebase Admin SDK Credentials
1. In Firebase Console, open **Project Settings → Service accounts → Firebase Admin SDK**.
2. Select **Node.js** and click **Generate new private key** to download the service account JSON file.
3. Extract `project_id`, `client_email`, and `private_key` into `server/.env` (keep `FIREBASE_PRIVATE_KEY` wrapped in double quotes with `\n` line breaks intact).
4. **Never** place the service account JSON file inside `client/` or commit it to Git.

### C. Gemini API Key Setup
1. Generate an API key in [Google AI Studio](https://aistudio.google.com/).
2. Add it to `server/.env` as `GEMINI_API_KEY=...`.
3. Never put `GEMINI_API_KEY` into `client/.env` or any `VITE_*` variable.

---

## 7. Environment Variables

Copy each template to `.env` before populating values:

```bash
cp client/.env.example client/.env
cp server/.env.example server/.env
```

### Frontend (`client/.env`)
| Variable | Description | Default / Example |
| --- | --- | --- |
| `VITE_API_BASE_URL` | Express backend base URL | `http://localhost:5000` |
| `VITE_FIREBASE_API_KEY` | Firebase Web App API key | From Firebase Console |
| `VITE_FIREBASE_AUTH_DOMAIN` | Firebase Auth domain | `<project>.firebaseapp.com` |
| `VITE_FIREBASE_PROJECT_ID` | Firebase Project ID | `<project-id>` |
| `VITE_FIREBASE_STORAGE_BUCKET` | Firebase Storage bucket | `<project>.firebasestorage.app` |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Firebase Sender ID | Numeric ID |
| `VITE_FIREBASE_APP_ID` | Firebase Web App ID | `1:...:web:...` |

### Backend (`server/.env`)
| Variable | Description | Default / Example |
| --- | --- | --- |
| `PORT` | Express HTTP port | `5000` |
| `NODE_ENV` | Runtime mode | `development` |
| `CLIENT_URL` | Allowed CORS frontend origin | `http://localhost:5173` |
| `FIREBASE_PROJECT_ID` | Service account `project_id` | `<project-id>` |
| `FIREBASE_CLIENT_EMAIL` | Service account `client_email` | `firebase-adminsdk-...@...iam.gserviceaccount.com` |
| `FIREBASE_PRIVATE_KEY` | Service account `private_key` | `"-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"` |
| `GEMINI_API_KEY` | Google Gemini API key (backend-only) | From Google AI Studio |
| `GEMINI_MODEL` | Optional centralized Gemini model ID | `gemini-3.8-flash` |

---

## 8. Firestore Collections, Rules & Indexes

### Collections
- **`Users/{uid}`:** Canonical user profiles (`uid`, `name`, `email`, `photoURL`, `role`, `college`, `department`, `isActive`, `createdAt`, `updatedAt`). New sign-ins default to `role: "student"` and `isActive: true`.
- **`Events/{eventId}`:** Event details, schedules, seat counts (`totalSeats`, `registeredCount`, `availableSeats`), `participationMode` (`individual` | `team` | `both`), `minTeamSize`/`maxTeamSize`, `organizerId`, `assignedVolunteerIds`/`assignedVolunteers`, and `status` (`draft` | `published` | `completed` | `cancelled`).
- **`Registrations/{registrationId}`:** Individual and team registrations (`eventId`, `userId`, `registrationType`, `teamName`, `teamMembers`, `memberUids`, `participantCount`, `registrationStatus`, `conflictAcknowledged`, `conflictingEvents`, timestamps).
- **`EventPasses/{passId}`:** Digital check-in passes (`eventId`, `registrationId`, `participantId`, `qrTokenHash` [SHA-256 only], `status` [`valid` | `checked_in` | `cancelled`], `checkedInAt`, `checkedInBy`).
- **`EventRegistrationLocks/{eventId}_{uid}`:** Backend-only concurrency and duplicate-registration lock records.

### Rules & Indexes Deployment
- **Rules ([firestore.rules](file:///c:/Coding/CampusPulse/firestore.rules)):**
  - `Users`: Owner-only read; client `create`/`delete` denied; `uid`, `role`, `isActive`, `createdAt` immutable on client updates.
  - `Events`: Public/student read only for `status == 'published'`, or owning active organizer; client writes denied.
  - `Registrations`: Read only by `memberUids` participants or the owning event organizer; client writes denied.
  - `EventPasses` & `EventRegistrationLocks`: All client reads and writes denied (`qrTokenHash` never leaves the server).
- **Indexes ([firestore.indexes.json](file:///c:/Coding/CampusPulse/firestore.indexes.json)):**
  - All backend and client queries use single-field equality (`==`) or single-field `array-contains` filters (sorting and combined filters execute server-side after fetching), so **no custom composite indexes are required**.
- Deploy rules & indexes via Firebase CLI (or paste `firestore.rules` into **Firestore Database → Rules**):
  ```bash
  firebase deploy --only firestore:rules,firestore:indexes
  ```

---

## 9. API Endpoints

| Method & Path | Auth | Permitted Roles | Purpose |
| --- | --- | --- | --- |
| `GET /api/health` | Public | Any | API health check |
| `GET /api/config/status` | Public | Any | Boolean env/Firebase Admin status (no secrets) |
| `POST /api/auth/sync` | Bearer ID Token | Any active user | Create/sync `Users/{uid}` profile |
| `GET /api/auth/me` | `verifyToken` | Active users | Return canonical user profile & role |
| `GET /api/auth/role-check/:role` | `verifyToken` | Matching role | Verify `student`, `organizer`, or `volunteer` role |
| `GET /api/events` | Optional Token | Public / Any | List published events with search & filters |
| `GET /api/events/:id` | Optional Token | Public (published) / Owner | Event details (drafts hidden from non-owners) |
| `GET /api/events/organizer/my-events` | `verifyToken` | `organizer` | List organizer's own events |
| `POST /api/events` | `verifyToken` | `organizer` | Create draft or published event |
| `PUT /api/events/:id` | `verifyToken` | `organizer` (owner) | Update own event |
| `PATCH /api/events/:id/publish` | `verifyToken` | `organizer` (owner) | Publish draft event |
| `PATCH /api/events/:id/cancel` | `verifyToken` | `organizer` (owner) | Cancel event |
| `POST /api/events/:id/volunteers` | `verifyToken` | `organizer` (owner) | Assign volunteer by email |
| `DELETE /api/events/:id/volunteers/:volunteerUid` | `verifyToken` | `organizer` (owner) | Remove assigned volunteer |
| `POST /api/registrations/check-conflicts` | `verifyToken` | `student` | Verify teammates & detect schedule clashes |
| `POST /api/registrations` | `verifyToken` | `student` | Atomic individual/team registration |
| `GET /api/registrations/my` | `verifyToken` | `student` | List student's registrations |
| `GET /api/registrations/event/:eventId` | `verifyToken` | `organizer` (owner) | List registrations for own event |
| `GET /api/registrations/:id` | `verifyToken` | Participant / Event Owner | View single registration |
| `DELETE /api/registrations/:id` | `verifyToken` | Owner Student / Event Owner | Cancel registration & release seats |
| `POST /api/passes/generate` | `verifyToken` | `student` | Issue/reissue QR passes for confirmed registrations |
| `GET /api/passes/my` | `verifyToken` | `student` | List student's passes (no `qrTokenHash`) |
| `GET /api/passes/:passId` | `verifyToken` | Owner / Organizer / Volunteer | View authorized pass |
| `GET /api/check-in/events` | `verifyToken` | `volunteer`, `organizer` | List assigned/owned check-in events |
| `POST /api/check-in/verify` | `verifyToken` | `volunteer` (assigned) | Atomic QR token check-in |
| `GET /api/check-in/events/:eventId/stats` | `verifyToken` | `volunteer` (assigned), `organizer` (owner) | Check-in counts & recent activity |
| `POST /api/ai/concierge` | `verifyToken` | `student` | Grounded Fest Concierge Q&A |
| `POST /api/ai/generate-event-draft` | `verifyToken` | `organizer` | Generate editable AI event draft |
| `GET /api/organizer/dashboard` | `verifyToken` | `organizer` | Filtered dashboard summary & event rows |
| `GET /api/organizer/events` | `verifyToken` | `organizer` | Filtered organizer event metrics |
| `GET /api/organizer/analytics/registrations` | `verifyToken` | `organizer` | Registration & trend analytics |
| `GET /api/organizer/analytics/attendance` | `verifyToken` | `organizer` | Pass & check-in analytics |
| `GET /api/organizer/export/registrations` | `verifyToken` | `organizer` | Download filtered registrations CSV |
| `GET /api/organizer/export/attendance` | `verifyToken` | `organizer` | Download filtered attendance CSV |

---

## 10. User Workflows & Manual Role Provisioning

### Provisioning Organizer & Volunteer Accounts
1. Have the user sign in once at `/login` with Google — this automatically creates `Users/{uid}` with `role: "student"` and `isActive: true`.
2. In **Firebase Console → Firestore Database → `Users`**, open that user's document and change `role` from `"student"` to `"organizer"` or `"volunteer"`.
3. On their next sign-in or page refresh, Express reads the canonical role from Firestore and redirects them to `/organizer` or `/volunteer`.

### Role Workflows
- **Student (`/student`, `/events/:id`, `/student/registrations`, `/student/passes`, `/student/concierge`):** Browse and filter published events, view live seat counts, register individually or as a verified team (with schedule clash warnings), manage cancellations, download/print QR passes, and ask Fest Concierge.
- **Organizer (`/organizer`, `/organizer/events/:eventId/registrations`, `/organizer/events/:eventId/check-in`):** View analytics & Recharts visualizations, filter & export CSVs, draft events manually or with AI Draft Generator, publish/cancel events, manage registrations, and assign volunteers.
- **Volunteer (`/volunteer`):** Select an assigned event, open the camera QR scanner (or enter token manually), check in participants once, and view live attendance progress.

---

## 11. Running Tests & Production Build

```bash
# Run backend automated test suite (Node.js test runner)
cd server
npm test

# Build frontend production bundle (client/dist/)
cd client
npm run build
```

---

## 12. Security & Deployment Considerations

- **Never commit `.env` files or service account JSONs:** Protected via `.gitignore` and `client/.gitignore`.
- **Zero secrets in frontend:** Only `VITE_*` Firebase Web App public config is exposed in `client/`; `FIREBASE_PRIVATE_KEY`, `GEMINI_API_KEY`, and `qrTokenHash` remain strictly server-side.
- **Production checklist:** Set `NODE_ENV=production` and `CLIENT_URL` to your production HTTPS frontend URL (camera scanning via `html5-qrcode` requires HTTPS outside `localhost`), deploy `firestore.rules`, and monitor Gemini API quotas.

---

## 13. Troubleshooting

- **Google Sign-In button disabled on `/login`:** Ensure all `VITE_FIREBASE_*` keys are set in `client/.env` and restart `npm run dev`.
- **`HTTP 503` on backend endpoints:** Populate `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, and `FIREBASE_PRIVATE_KEY` (or `GEMINI_API_KEY` for AI routes) in `server/.env` and restart Express.
- **Popup blocked / unauthorized domain during Google login:** Allow popups in the browser and add `localhost` (or your domain) in Firebase Console → Authentication → Settings → Authorized domains.
- **Camera scanner unavailable:** Camera access requires `localhost` or HTTPS and browser camera permission; use the built-in **Manual Pass Token Fallback** when testing without a webcam.
