import React, { useMemo, useState } from 'react';
import { AlertTriangle, Loader2, X } from 'lucide-react';
import { api } from '../../services/api';
import { Student, StudentStatus, StudentStatusFeeNotes, StudentStatusRequest } from '../../types';
import {
  ALLOWED_TRANSITIONS,
  LIFECYCLE_STATUSES,
  READMITTABLE_STATUSES,
  STATUS_DESCRIPTIONS,
  STATUS_LABELS,
  statusOf,
  validateStatusChange,
  type StudentLifecycleStatus,
} from '../../utils/studentStatus';
import { StudentStatusBadge } from './StudentStatusBadge';

export interface StatusChangeResult {
  applied: boolean;
  student?: Student;
  request?: StudentStatusRequest;
  fees?: StudentStatusFeeNotes;
  message: string;
}

interface Props {
  student: Student;
  /** CHANGE: pick a new status. READMIT: enroll a student who left (or was deactivated) again. */
  mode: 'CHANGE' | 'READMIT';
  /** Status to preselect (e.g. from a menu). */
  initialStatus?: StudentStatus;
  /** True when the signed-in user's change takes effect at once; false when it goes for approval. */
  canApprove: boolean;
  onClose: () => void;
  onDone: (result: StatusChangeResult) => void;
}

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

/** What each status switches off, shown before the office confirms. */
const CONSEQUENCES: Record<StudentLifecycleStatus, string[]> = {
  ACTIVE: ['Attendance, fees, exams and all normal operations continue.'],
  SUSPENDED: [
    'Attendance cannot be marked and the student cannot take part in school activities.',
    'The enrollment stays open: monthly fees keep being generated, and the student keeps the hostel bed. The student is counted under Suspended, not in class strength.',
    'The student returns to Active on the end date (or when reactivated by the office).',
  ],
  WITHDRAWN: [
    'The current enrollment is closed.',
    'Attendance and monthly fee generation stop. Hostel bed and van seat are released.',
    'All earlier attendance, fees, payments, marks and documents are kept.',
  ],
  INACTIVE: [
    'The student is hidden from active lists, class strength and rosters.',
    'Attendance and fee generation stop. Hostel bed and van seat are released.',
    'The record and all history are kept. The student can be made Active again.',
  ],
  GRADUATED: [
    'The current enrollment is closed (only for the highest class).',
    'Attendance and fee generation stop. All academic records are preserved.',
  ],
  TRANSFERRED: [
    'The current enrollment is closed and the transfer / TC details are kept.',
    'Attendance and fee generation stop. Hostel bed and van seat are released.',
    'All earlier records are kept.',
  ],
};

const inputCls = 'w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-blue-600 focus:outline-hidden';
const labelCls = 'block text-xs font-bold text-slate-600 mb-1';

export const StudentStatusChangeModal: React.FC<Props> = ({ student, mode, initialStatus, canApprove, onClose, onDone }) => {
  const current = statusOf(student);
  const targets = useMemo(
    () => (ALLOWED_TRANSITIONS[current] || []).filter((s) => LIFECYCLE_STATUSES.includes(s as StudentLifecycleStatus)) as StudentLifecycleStatus[],
    [current]
  );
  const firstTarget = (initialStatus && targets.includes(initialStatus as StudentLifecycleStatus) ? initialStatus : targets[0]) as StudentLifecycleStatus | undefined;

  const [status, setStatus] = useState<StudentLifecycleStatus | ''>(firstTarget || '');
  const [effectiveDate, setEffectiveDate] = useState(today());
  const [reason, setReason] = useState('');
  const [remarks, setRemarks] = useState('');
  const [suspensionEndDate, setSuspensionEndDate] = useState('');
  const [autoReactivate, setAutoReactivate] = useState(true);
  const [approvingAuthority, setApprovingAuthority] = useState('');
  const [destinationSchool, setDestinationSchool] = useState('');
  const [tcNumber, setTcNumber] = useState('');
  const [tcIssueDate, setTcIssueDate] = useState('');
  // Re-admission
  const classes = useMemo(() => api.getClasses(undefined, false), []);
  const sessions = useMemo(() => api.getAcademicSessions().map((s) => s.name), []);
  const [classId, setClassId] = useState(student.classId || classes[0]?.id || '');
  const [section, setSection] = useState(student.section || 'A');
  const [session, setSession] = useState(api.getSettings()?.currentAcademicSession || sessions[0] || student.academicSession);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sections = useMemo(() => {
    const cls = classes.find((c) => c.id === classId);
    const list = (cls?.sections || []).map(String);
    return list.length ? list : ['A'];
  }, [classes, classId]);

  const isReadmit = mode === 'READMIT';
  const canReadmit = READMITTABLE_STATUSES.includes(current);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError(null);
    try {
      setBusy(true);
      if (isReadmit) {
        const out = await api.readmitStudentAsync(student.id, { reason: reason.trim(), remarks: remarks.trim(), effectiveDate, classId, section, academicSession: session });
        onDone({ ...out, message: out.applied ? `${student.name} was re-admitted.` : out.message || 'Re-admission sent for approval.' });
        return;
      }
      if (!status) return;
      const input = {
        status: status as StudentStatus,
        reason: reason.trim(),
        effectiveDate,
        remarks: remarks.trim(),
        ...(status === 'SUSPENDED' ? { suspensionEndDate, autoReactivate, approvingAuthority: approvingAuthority.trim() } : {}),
        ...(status === 'TRANSFERRED' ? { destinationSchool: destinationSchool.trim(), tcNumber: tcNumber.trim(), tcIssueDate: tcIssueDate || undefined } : {}),
      };
      // Same checks the server makes, so mistakes show up before the request is sent.
      const local = validateStatusChange(current, input, { today: today() });
      // The highest-class rule is checked by the server, which knows the class order.
      const blocking = local.errors.filter((m) => !/highest class/i.test(m));
      if (blocking.length) {
        setError(blocking[0]);
        return;
      }
      const out = await api.changeStudentStatusAsync(student.id, input);
      onDone({
        ...out,
        message: out.applied ? `Status changed to ${STATUS_LABELS[status]}.` : out.message || 'Request sent for approval.',
      });
    } catch (err: any) {
      setError(err?.message || 'Could not change the status. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const noOptions = isReadmit ? !canReadmit : targets.length === 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs" role="dialog" aria-modal="true" aria-labelledby="status-change-title">
      <div className="bg-white rounded-2xl w-full max-w-lg shadow-2xl border border-slate-200 max-h-[92vh] flex flex-col">
        <div className="flex items-start justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h3 id="status-change-title" className="text-base font-bold text-slate-900">
              {isReadmit ? 'Re-admit student' : 'Change student status'}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-2 flex-wrap">
              <span className="font-semibold text-slate-700">{student.name}</span>
              <span>Adm {student.admissionNumber}</span>
              <StudentStatusBadge status={current} />
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        {noOptions ? (
          <div className="p-5 text-sm text-slate-600 space-y-3">
            <p>
              {isReadmit
                ? `A ${STATUS_LABELS[current].toLowerCase()} student cannot be re-admitted.`
                : `A ${STATUS_LABELS[current].toLowerCase()} student's status cannot be changed here. Use Re-admit to enroll the student again.`}
            </p>
            <div className="flex justify-end">
              <button type="button" onClick={onClose} className="px-4 py-2 bg-slate-100 hover:bg-slate-200 rounded-lg text-sm font-semibold cursor-pointer">
                Close
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={submit} className="overflow-y-auto p-5 space-y-4 text-sm">
            {!isReadmit && (
              <div>
                <label className={labelCls} htmlFor="ssc-status">New status *</label>
                <select id="ssc-status" value={status} onChange={(e) => setStatus(e.target.value as StudentLifecycleStatus)} className={`${inputCls} font-bold`}>
                  {targets.map((t) => (
                    <option key={t} value={t}>{STATUS_LABELS[t]}</option>
                  ))}
                </select>
                {status && <p className="text-xs text-slate-500 mt-1.5">{STATUS_DESCRIPTIONS[status]}</p>}
              </div>
            )}

            {isReadmit && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className={labelCls} htmlFor="ssc-class">Class *</label>
                  <select id="ssc-class" value={classId} onChange={(e) => { setClassId(e.target.value); setSection(''); }} className={inputCls}>
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelCls} htmlFor="ssc-section">Section *</label>
                  <select id="ssc-section" value={section} onChange={(e) => setSection(e.target.value)} className={inputCls}>
                    <option value="">Select</option>
                    {sections.map((x) => (
                      <option key={x} value={x}>{x}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelCls} htmlFor="ssc-session">Session *</label>
                  <select id="ssc-session" value={session} onChange={(e) => setSession(e.target.value)} className={inputCls}>
                    {sessions.map((x) => (
                      <option key={x} value={x}>{x}</option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            <div>
              <label className={labelCls} htmlFor="ssc-date">{isReadmit ? 'Re-admission date *' : 'Effective date *'}</label>
              <input id="ssc-date" type="date" required max={today()} value={effectiveDate} onChange={(e) => setEffectiveDate(e.target.value)} className={inputCls} />
            </div>

            {!isReadmit && status === 'SUSPENDED' && (
              <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={labelCls} htmlFor="ssc-end">Suspension end / review date *</label>
                    <input id="ssc-end" type="date" required min={effectiveDate} value={suspensionEndDate} onChange={(e) => setSuspensionEndDate(e.target.value)} className={inputCls} />
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="ssc-auth">Approving authority *</label>
                    <input id="ssc-auth" type="text" required value={approvingAuthority} onChange={(e) => setApprovingAuthority(e.target.value)} className={inputCls} placeholder="e.g. Principal" />
                  </div>
                </div>
                <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
                  <input type="checkbox" checked={autoReactivate} onChange={(e) => setAutoReactivate(e.target.checked)} className="mt-0.5" />
                  <span>Reactivate the student automatically after the end date. If unticked, the student stays suspended and is flagged for review.</span>
                </label>
              </div>
            )}

            {!isReadmit && status === 'TRANSFERRED' && (
              <div className="rounded-lg border border-purple-200 bg-purple-50/60 p-3 space-y-3">
                <div>
                  <label className={labelCls} htmlFor="ssc-dest">School the student is moving to *</label>
                  <input id="ssc-dest" type="text" required value={destinationSchool} onChange={(e) => setDestinationSchool(e.target.value)} className={inputCls} />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={labelCls} htmlFor="ssc-tc">TC number</label>
                    <input id="ssc-tc" type="text" value={tcNumber} onChange={(e) => setTcNumber(e.target.value)} className={inputCls} />
                  </div>
                  <div>
                    <label className={labelCls} htmlFor="ssc-tcdate">TC issue date</label>
                    <input id="ssc-tcdate" type="date" max={today()} value={tcIssueDate} onChange={(e) => setTcIssueDate(e.target.value)} className={inputCls} />
                  </div>
                </div>
              </div>
            )}

            <div>
              <label className={labelCls} htmlFor="ssc-reason">Reason *</label>
              <textarea id="ssc-reason" rows={2} required maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} className={inputCls} placeholder="The formal reason for this change" />
            </div>
            <div>
              <label className={labelCls} htmlFor="ssc-remarks">Remarks</label>
              <textarea id="ssc-remarks" rows={2} maxLength={1000} value={remarks} onChange={(e) => setRemarks(e.target.value)} className={inputCls} placeholder="Optional notes for the record" />
            </div>

            {!isReadmit && status && (
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                <p className="text-xs font-bold text-slate-700 mb-1.5">What happens</p>
                <ul className="list-disc pl-4 space-y-1 text-xs text-slate-600">
                  {CONSEQUENCES[status].map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>
            )}
            {isReadmit && (
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs text-slate-600">
                A new enrollment is opened for the chosen class and session. The earlier enrollment, history, attendance, fees and marks are kept as they are. Monthly fees start from the re-admission date.
              </div>
            )}

            <p className={`text-xs rounded-lg px-3 py-2 border ${canApprove ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-amber-50 border-amber-200 text-amber-800'}`}>
              {canApprove ? 'You can approve this, so it takes effect as soon as you confirm.' : 'This needs approval. It will be sent to the Principal or an administrator and takes effect once approved.'}
            </p>

            {error && (
              <p role="alert" className="flex items-start gap-2 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-px" />
                <span>{error}</span>
              </p>
            )}

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button type="button" onClick={onClose} disabled={busy} className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-sm font-semibold cursor-pointer disabled:opacity-60">
                Cancel
              </button>
              <button type="submit" disabled={busy} className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-semibold cursor-pointer disabled:opacity-60 inline-flex items-center gap-2">
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                {canApprove ? 'Confirm' : 'Send for approval'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

export default StudentStatusChangeModal;
