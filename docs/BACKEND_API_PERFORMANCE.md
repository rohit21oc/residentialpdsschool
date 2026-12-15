# Backend API performance pass (dashboard, reports, students)

Scope: server-side CPU work in handlers that scan whole in-memory collections. No API contract, RBAC rule, MongoDB
index, payment or fee-settlement logic was changed. No `syncIndexes()` / `dropIndex()`.

## Changes (`server.ts`)
| Handler | Change |
|---|---|
| `GET /api/dashboard/summary` | Recent-payments ordering parses each timestamp once (it parsed two dates per comparison). Class distribution counts students in one pass (id, name and both, so a student matching by id and name still counts once). Hosteller count computed once. |
| `GET /api/reports/analytics` | Attendance totals in one pass instead of three filters. Rows grouped by student once; the class-wise attendance table sums per section from that grouping instead of re-scanning all attendance for every class section. |
| `GET /api/students` (teacher role) | Class/section authorization is evaluated once per distinct class id + class name + section instead of once per student. Same rule, same function. |
| `GET /api/students/stats` | Per-class counts from one pass. |

## Measuring
`npm run bench:api -- run --server dist/server.cjs --label after --out <dir>` then
`npm run bench:api -- compare before.json after.json`.

The harness copies `data/` to a temp dir, scales it by cloning the repo's own records (1,200 students, 167,400 attendance
rows, 11,160 fee bills, 8,090 payments, 2,500 homework), boots the server in JSON mode, and records median latency
(9 runs after 2 warm-up), size and a hash of the response body. It excludes `createdAt`/`updatedAt` and strips the
13-digit timestamp the fee engine appends to ids minted at boot, because those differ between any two boots of the same
build.

Limits: loopback only, no MongoDB (none available), single machine with noisy timings (differences under ~2 ms or ~20%
are noise). Payments-dashboard endpoints need MongoDB and answer 503 in this mode, so they were not measured.

## Results (same dataset, base `d947753` vs this patch)
| Endpoint | before ms | after ms | body |
|---|---:|---:|---|
| dashboard summary (accountant) | 46.1 | 16.1 | identical |
| dashboard summary (admin) | 50.9 | 43.1 | identical |
| reports analytics | 117.8 | 57.4 | identical |
| reports analytics, date window | 40.3 | 29.4 | identical |
| students list, teacher | 12.7 | 5.8 | identical |
| 20 concurrent dashboard requests (wall) | 1158 | 493 | n/a |
| 10 concurrent reports requests (wall) | 1294 | 784 | n/a |

All other measured endpoints are unchanged within noise. Of 37 compared responses, 35 are byte-identical after
normalisation. The two others (`/api/fee-ledgers`, with and without `academicSession=current`) differ by 50 ledgers
that the fee engine mints at boot in a different order; field-level comparison found 0 differences, and two runs of the
*unpatched* build differ from each other the same way. That code is untouched.

## Not changed, noticed
* First parent session after boot hashes one bcrypt password synchronously per phone that has no stored parent account
  (about 85-140 ms each here), blocking the event loop. Left alone to preserve parent-login behaviour.
* Staff reads of `/api/students` can wait on a full MongoDB re-read (15 s throttle). Not measured, not changed.
