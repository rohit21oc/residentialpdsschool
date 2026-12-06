# Teacher attendance: loading and saving

## What was slow (found in the code)

| Where | Problem |
|---|---|
| Save (`POST /api/attendance`) | After every class save the server read, parsed, pretty-printed and rewrote the WHOLE `data/attendance.json` twice, synchronously. With the database connected in production that file is not a datastore, so this only froze the server. Measured on the development machine: **156 / 380 / 592 ms** of blocked event loop per class save at 20k / 60k / 120k attendance rows. |
| Save | Two requests for the same class day could interleave (there is an `await` between "delete old rows" and "add new rows") and leave duplicate rows. The app also re-sent a timed-out save automatically. |
| Load | Two or more requests (students in pages of 100, then attendance). For a teacher the server checked EVERY student of the school before filtering by class, and re-read the whole student collection from MongoDB every 15 s while the teacher waited. |
| App | No cache. The register was drawn without memoisation: one tap redrew every student row. |

## What changed

**Server**
- `GET /api/attendance/roster?classId&section&date[&rev]` (`server/routes/attendanceRosterRoutes.ts`, rules in `server/services/attendanceRoster.ts`): the eligible students of ONE class section and the marks saved for the date, in one request. Same access as saving attendance (office roles, or the teacher who is Class Incharge of that section; students and parents get 403). Eligibility uses `canStudentDo(student, 'attendance')`, the same rule the save uses. Only `id, name, rollNumber, admissionNumber` per student. If `rev` matches, the answer is just `{unchanged:true}`. It answers from memory and refreshes the student list in the background.
- `POST /api/attendance`: saves for the same class + section + date run one after another; a `requestId` (sent by the app) makes a resend return the first result (`duplicate:true`) instead of saving again (remembered 10 minutes, 500 entries); `Map`/`Set` lookups instead of nested scans.
- `data/attendance.json` is no longer rewritten when the database is connected in production (`jsonSeedBlocked()`); the JSON fallback for development / no database is unchanged.

**App (Android / iOS, Expo)**
- Cache-first: the roster saved on the phone is shown at once; ONE request then brings the server's version (or `unchanged`). Marks the teacher already touched are never overwritten by the refresh.
- Saved in `expo-secure-store` (already in the app, no new native module) in small pieces, last 6 class sections per teacher, wiped on logout / session expiry. The class list is cached the same way.
- One bulk request saves the whole class. No answer (offline, timeout, 5xx, 429): the marks are kept on the phone and sent automatically (app opens, app returns to the foreground, every 30 s, pull to refresh) with the SAME `requestId`, so they can never be saved twice. A refusal (400 / 401 / 403) is shown and not retried.
- Student rows are `React.memo`: a tap redraws one row.
- Older servers without the roster endpoint (404): the app falls back to the previous two-request way. Students and parents are unchanged.

Nothing in the Android build configuration, `app.json`, `eas.json`, signing or Play publishing was touched, and no dependency was added.

## Measured (local server, JSON mode, no MongoDB, no network latency)

`node scripts/verify-attendance-roster-api.mjs` against a local server (22 checks):

| Students | New (1 request) | Old (2 requests) | Payload new / old |
|---|---|---|---|
| 35 | 4.5 ms | 9.7 ms | 4.0 KB / 23.8 KB |
| 50 | 2.9 ms | 7.2 ms | 5.6 KB / 34.0 KB |
| 100 | 2.4 ms | 8.9 ms | 11.1 KB / 68.0 KB |

Bulk save of 99-100 students: 22-54 ms. 6 concurrent saves: still one row per student. 6 concurrent saves with the same `requestId`: 1 real save, 5 `duplicate`. A roster of 35 / 50 / 100 students is 6.7 / 9.5 / 18.9 KB in the phone store and reads back in under 1 ms.

**Not measured:** MilesWeb / MongoDB latency, the effect of the removed 15 s student re-read, real phone rendering speed, and secure-store behaviour on a real device. Check these on a test phone before release.

## Tests
- `npm run verify:attendance-roster` (rules: eligibility, ordering, one mark per student, revision, 35/50/100 students in a 1500-student school with 60 000 attendance rows, idempotency store).
- `npm run verify:attendance-roster-api` (needs a running LOCAL server; see the header of the script).
- `mobile`: `npx tsx test/verify-attendance-roster-cache.ts` (also part of `npm run test:offline`).
