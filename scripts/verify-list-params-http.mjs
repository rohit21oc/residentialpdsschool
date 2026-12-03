// Live-server checks for the optional list parameters, delta, ETag/304 and the summaries (Part 2).
// Needs a server on the seeded audit data: JWT_SECRET=<the server's secret> node scripts/verify-list-params-http.mjs
// Reads the server at 127.0.0.1:3000.
import http from 'node:http'; import zlib from 'node:zlib';
const { default: jwt } = await import('jsonwebtoken');
const tok = jwt.sign({ userId: 'ui-setup', role: 'SUPER_ADMIN', iat: Math.floor(Date.now() / 1000) }, process.env.JWT_SECRET, { expiresIn: '1h' });
const get = (path, headers = {}) => new Promise((resolve) => { const t0 = performance.now(); http.get({ host: '127.0.0.1', port: 3000, path, headers: { Authorization: `Bearer ${tok}`, 'Accept-Encoding': 'gzip', ...headers } }, (res) => { const ch = []; res.on('data', (d) => ch.push(d)); res.on('end', () => { let b = Buffer.concat(ch); try { if (res.headers['content-encoding'] === 'gzip') b = zlib.gunzipSync(b); } catch {} let json = null; try { json = JSON.parse(b.toString()); } catch {} resolve({ status: res.statusCode, ms: performance.now() - t0, raw: b.length, json, headers: res.headers }); }); }); });
let fail = 0; const check = (n, ok, extra = '') => { if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  -> ' + extra}`); };
const kb = (n) => (n / 1024).toFixed(0) + ' KB';

// old behaviour untouched
const oldAtt = await get('/api/attendance'); check('attendance without params: plain array, all records', Array.isArray(oldAtt.json) && oldAtt.json.length >= 80500, `${oldAtt.status} ${oldAtt.json?.length}`);
const oldLed = await get('/api/fee-ledgers'); check('ledgers without params: plain array, all records', Array.isArray(oldLed.json) && oldLed.json.length >= 8050);
const oldPay = await get('/api/fees/payments'); check('payments without params: plain array', Array.isArray(oldPay.json) && oldPay.json.length >= 4830);
const oldMarks = await get('/api/marks'); check('marks without params: plain array', Array.isArray(oldMarks.json) && oldMarks.json.length >= 12075);
check('old requests carry no new cache header', !String(oldAtt.headers['cache-control'] || '').includes('no-cache'));

// date window
const month = await get('/api/attendance?from=2026-05-01&to=2026-05-31'); check('attendance month window', Array.isArray(month.json) && month.json.length > 0 && month.json.every((r) => r.date >= '2026-05-01' && r.date <= '2026-05-31'), month.json?.length);
console.log(`      month window: ${month.json.length} records, ${kb(month.raw)} (all: ${oldAtt.json.length} records, ${kb(oldAtt.raw)})`);
// fields
const lite = await get('/api/attendance?from=2026-05-01&to=2026-05-31&fields=studentId,status,date'); check('fields projection keeps id + asked fields', Object.keys(lite.json[0]).sort().join() === 'date,id,status,studentId', Object.keys(lite.json[0]).join());
// limit
const lim = await get('/api/fees/payments?limit=5'); check('payments limit=5', Array.isArray(lim.json) && lim.json.length === 5);
const pagedOld = await get('/api/fees/payments?page=1&limit=5'); check('old page+limit still paginates as before', pagedOld.json?.pagination?.limit === 5 && pagedOld.json.data.length === 5);
// session
const led = await get('/api/fee-ledgers?academicSession=current'); check('ledgers academicSession=current', Array.isArray(led.json) && led.json.length > 0 && led.json.length <= oldLed.json.length, led.json?.length);
// delta + tombstone via HTTP
const t0 = new Date().toISOString();
const d0 = await get(`/api/attendance?from=2026-04-01&updatedSince=${encodeURIComponent(t0)}`);
check('delta right now: empty records, no deletions, serverTime present', d0.json && Array.isArray(d0.json.records) && d0.json.records.length === 0 && Array.isArray(d0.json.deleted) && typeof d0.json.serverTime === 'string' && d0.json.fullResync === false, JSON.stringify(d0.json).slice(0, 120));
const dOld = await get(`/api/attendance?updatedSince=${encodeURIComponent('2020-01-01T00:00:00Z')}`);
check('delta older than server start asks for a full resync', dOld.json?.fullResync === true && dOld.json.records.length === 0, JSON.stringify(dOld.json).slice(0, 100));
// ETag / 304
const e1 = await get('/api/attendance?from=2026-05-01&to=2026-05-31'); const etag = e1.headers.etag;
check('ETag + private,no-cache on a parameterised list', !!etag && /no-cache/.test(e1.headers['cache-control'] || ''), `${etag} ${e1.headers['cache-control']}`);
const e2 = await get('/api/attendance?from=2026-05-01&to=2026-05-31', { 'If-None-Match': etag }); check('repeat load with If-None-Match -> 304, empty body', e2.status === 304 && e2.raw === 0, `${e2.status} ${e2.raw}`);
// summaries
const sum = await get('/api/attendance/summary?from=2026-05-01&to=2026-05-31'); check('attendance summary', sum.status === 200 && sum.json.totals.total > 0 && Object.keys(sum.json.perStudent).length > 0 && Array.isArray(sum.json.byClass), `${sum.status}`);
console.log(`      attendance summary: ${kb(sum.raw)} for ${Object.keys(sum.json.perStudent).length} students, ${sum.ms.toFixed(0)} ms`);
const manual = {}; for (const r of oldAtt.json) { if (r.date >= '2026-05-01' && r.date <= '2026-05-31') { const o = (manual[r.studentId] ||= { p: 0, t: 0 }); o.t++; if (r.status === 'PRESENT') o.p++; } }
const sid = Object.keys(manual)[0]; check('summary percentage equals the browser rule (present/total)', sum.json.perStudent[sid].percentage === Math.round((manual[sid].p / manual[sid].t) * 100), `${sum.json.perStudent[sid].percentage} vs ${manual[sid].p}/${manual[sid].t}`);
const fsum = await get('/api/fee-ledgers/summary'); check('fee outstanding summary', fsum.status === 200 && typeof fsum.json.totalPending === 'number' && fsum.json.studentsWithDues >= 0, `${fsum.status}`);
const dash = await get('/api/dashboard/summary'); const dp = dash.json?.feeStats?.totalPending ?? dash.json?.fees?.totalPending ?? dash.json?.pendingFees ?? null;
console.log(`      fee summary: totalPending ${fsum.json.totalPending}, studentsWithDues ${fsum.json.studentsWithDues}; dashboard says ${JSON.stringify(dp)}`);
const bad = await get('/api/fee-ledgers/summary', { Authorization: 'Bearer nope' }); check('summary needs a valid login', bad.status === 401 || bad.status === 403, bad.status);
console.log(fail === 0 ? '\nALL SERVER HTTP CHECKS PASSED' : `\n${fail} CHECK(S) FAILED`);
process.exit(fail ? 1 : 0);
