import fs from 'node:fs';
import path from 'node:path';
import { fetchAllPages, PageResult } from '../src/utils/pagedFetch';

let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) { passed++; console.log(`  PASS: ${name}`); } else { failed++; console.log(`  FAIL: ${name} ${detail}`); }
};
const src = (rel: string) => fs.readFileSync(path.join(__dirname, '..', 'src', rel), 'utf8');
const count = (s: string, needle: string) => s.split(needle).length - 1;

(async () => {
  console.log('--- fetchAllPages (student roster loading) ---');
  const mk = (pages: number, failPage = 0) => {
    const log = { calls: [] as number[], inFlight: 0, maxInFlight: 0 };
    const fetchPage = async (page: number): Promise<PageResult<string>> => {
      log.calls.push(page);
      log.inFlight++; log.maxInFlight = Math.max(log.maxInFlight, log.inFlight);
      await new Promise((r) => setTimeout(r, 15 - page)); // later pages answer first, to prove the order is kept
      log.inFlight--;
      if (page === failPage) return { ok: false, status: 500, data: [], totalPages: pages, error: 'boom' };
      return { ok: true, status: 200, data: [`p${page}a`, `p${page}b`], totalPages: pages };
    };
    return { fetchPage, log };
  };

  let t = mk(4);
  let r = await fetchAllPages(t.fetchPage);
  check('all pages are returned in page order', r.ok && r.data.join() === 'p1a,p1b,p2a,p2b,p3a,p3b,p4a,p4b', r.data.join());
  check('page 1 is asked first, the rest at the same time', t.log.calls[0] === 1 && t.log.maxInFlight === 3, `maxInFlight=${t.log.maxInFlight}`);

  t = mk(1);
  r = await fetchAllPages(t.fetchPage);
  check('a single page makes exactly one request', r.ok && t.log.calls.length === 1 && r.data.length === 2);

  t = mk(5, 1);
  r = await fetchAllPages(t.fetchPage);
  check('a failed first page fails the load with no data', !r.ok && r.data.length === 0 && r.status === 500 && t.log.calls.length === 1);

  t = mk(4, 3);
  r = await fetchAllPages(t.fetchPage);
  check('a failed later page fails the load (never a silently short list)', !r.ok && r.status === 500 && r.error === 'boom');
  check('pages before the failed one are kept, like the old loop', r.data.join() === 'p1a,p1b,p2a,p2b', r.data.join());

  t = mk(50);
  r = await fetchAllPages(t.fetchPage, 30);
  check('never asks for more than the page cap', r.ok && Math.max(...t.log.calls) === 30 && t.log.calls.length === 30);

  console.log('--- screens keep their behaviour and gain the fixes ---');
  const mgmt = src('screens/StudentManagementScreen.tsx');
  check('student list rows are memoised', mgmt.includes('const StudentRow = React.memo('));
  check('student list is not requested before the session is known', mgmt.includes('if (!sessionReady) return;'));
  check('student list still loads after a short cap if the summary is slow', mgmt.includes('setTimeout(() => setSessionReady(true), 4000)'));
  check('student list is virtualised with bounded batches', mgmt.includes('windowSize={7}') && mgmt.includes('removeClippedSubviews'));
  check('stats refresh after a student change bypasses the cache', mgmt.includes('getDashboardSummary({ fresh: true })'));

  const mine = src('screens/MyStudentsScreen.tsx');
  check('teacher student rows are memoised', mine.includes('const StudentRow = React.memo('));
  check('teacher student list is virtualised', mine.includes('windowSize={7}'));
  check('teacher list still only shows active students of assigned sections', mine.includes('isActiveStudent(st)') && mine.includes('getStudentsForSection'));

  const rep = src('screens/ReportsScreen.tsx');
  check('report is not requested before the session is known', rep.includes('if (!sessionReady) return;'));
  check('report request still bypasses the cache (live figures)', src('services/apiService.ts').includes("timeoutMs: 45000, skipCache: true"));

  const hw = src('screens/HomeworkScreen.tsx');
  check('homework cards are memoised', hw.includes('const HomeworkCard = React.memo('));
  check('edit/delete are still limited to canWrite && canManage', hw.includes('canWrite && h.canManage'));
  check('homework card handlers are stable', hw.includes('cardHandlers.current') && count(hw, 'useCallback((h: HomeworkItem)') === 2);

  const dash = src('screens/DashboardScreen.tsx');
  check('dashboard timetable, notices and period list load together', /Promise\.all\(\[\s*apiService\.getTimetables\([\s\S]*?apiService\.getNotices\(\)[\s\S]*?apiService\.getTimetablePeriods\(\)\s*,?\s*\]\)/.test(dash));
  check('dashboard still skips the generic loader for teachers/admins', dash.includes("user.role === 'TEACHER' || isAdmin"));
  check('admin dashboard pull-to-refresh bypasses the cache', src('screens/AdminDashboardScreen.tsx').includes('getDashboardSummary({ fresh: isRefresh })'));

  console.log('--- API layer ---');
  const api = src('services/apiService.ts');
  check('dashboard summary cache is short (20 s) and per signed-in user', api.includes('cacheTtlMs: 20000, skipCache: !!o.fresh') && api.includes("const cacheKey = `${token || 'anon'}|"));
  check('saving attendance clears the dashboard cache', /saveAttendance[\s\S]{0,900}clearCache\('\/api\/dashboard'\)/.test(api));
  check('student status change still clears student + dashboard caches', /setStudentStatus[\s\S]{0,500}clearCache\('\/api\/students'\)[\s\S]{0,80}clearCache\('\/api\/dashboard'\)/.test(api));
  check('roster loader uses the parallel page fetch', api.includes('fetchAllPages<Student>('));
  check('payment, receipt and online-payment calls are not cached', !/(createBillPaymentOrder|createFullPaymentOrder|getOnlinePaymentStatus|getReceiptDownloadUrl)[\s\S]{0,400}cacheTtlMs/.test(api));
  check('fee ledger / payment lists keep their existing 30 s cache with a fresh bypass', (api.match(/cacheTtlMs: 30000, skipCache: o\.fresh/g) || []).length >= 2);

  console.log('--- images ---');
  check('list avatars decode at display size on Android', src('components/ui/Avatar.tsx').includes('resizeMethod="resize"'));

  console.log(`\nMOBILE PERFORMANCE: ${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
})();
