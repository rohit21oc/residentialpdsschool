import React, { useState } from 'react';
import { X, AlertCircle } from 'lucide-react';
import type { AnnouncementPlan, PlanRow } from '../../../server/services/examAnnouncement';
import { AcademicClass, Exam } from '../../types';
import { api } from '../../services/api';
import { classSectionOptions } from '../../utils/classSections';
import { SectionAvailability } from './SectionAvailability';

interface Props {
  exam?: Exam | null;
  classes: AcademicClass[];
  examTypes: string[];
  sessions: string[];
  defaultSession: string;
  onClose: () => void;
  onSaved: (exam: Exam) => void;
  /** Present for a new record only: switch to the form that asks for dates right away. */
  onUseFullSchedule?: () => void;
}

const money = (n: number) => `₹${n.toLocaleString('en-IN')}`;
const field = 'w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:ring-2 focus:ring-blue-600 focus:outline-hidden';
const primary = 'px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer';
const secondary = 'px-4 py-2 rounded-lg border border-slate-300 hover:bg-slate-100 disabled:opacity-50 text-slate-700 text-sm font-semibold cursor-pointer';

const StudentList: React.FC<{ title: string; rows: PlanRow[] }> = ({ title, rows }) => (
  <details className="border border-slate-200 rounded-lg">
    <summary className="px-3 py-2 cursor-pointer text-sm font-semibold text-slate-800">{title}: {rows.length}</summary>
    <ul className="max-h-40 overflow-y-auto border-t border-slate-100 text-xs text-slate-700">
      {rows.length === 0 && <li className="px-3 py-2">None</li>}
      {rows.map((r) => (
        <li key={r.studentId} className="px-3 py-1.5 flex justify-between gap-3">
          <span>{r.name} · {r.className}-{r.section}{r.reason ? ` · ${r.reason}` : ''}</span>
          {r.amount > 0 && <span className="tabular-nums">{money(r.amount)}</span>}
        </li>
      ))}
    </ul>
  </details>
);

/** Stage 1: announce an examination and its fee. Dates come later on the same record. */
export const ExamAnnouncementForm: React.FC<Props> = ({ exam, classes, examTypes, sessions, defaultSession, onClose, onSaved, onUseFullSchedule }) => {
  const announced = !!exam?.announcedAt;
  const [id, setId] = useState(exam?.id);
  const [name, setName] = useState(exam?.name || exam?.title || '');
  const [examType, setExamType] = useState(exam?.examType || examTypes[0] || 'Quarterly Examination');
  const [academicSession, setSession] = useState(exam?.academicSession || defaultSession);
  const [classIds, setClassIds] = useState<string[]>(exam?.classIds || []);
  const [section, setSection] = useState(exam?.section || 'ALL');
  const [examFee, setFee] = useState(exam?.examFee !== undefined ? String(exam.examFee) : '');
  const [instructions, setInstructions] = useState(exam?.instructions || '');
  const [plan, setPlan] = useState<AnnouncementPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (err: any) {
      if (err.preview) setPlan(err.preview);
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const saveDraft = async () => {
    const saved = await api.saveExamAnnouncement({ name, examType, academicSession, classIds, section, examFee: examFee as any, instructions }, id);
    setId(saved.id);
    return saved;
  };

  // An announced exam is already saved and locked, so only the preview is refreshed.
  const review = () => run(async () => setPlan(await api.previewExamAnnouncement(announced ? id! : (await saveDraft()).id)));
  const confirm = () => run(async () => {
    const result = await api.announceExam(id!, plan!);
    onSaved(result.exam);
    onClose();
  });

  const sections = Array.from(new Set(classes.filter((c) => classIds.includes(c.id)).flatMap((c) => classSectionOptions(c)))).sort();

  React.useEffect(() => {
    if (announced) void review();
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 overflow-y-auto">
      <div role="dialog" aria-modal="true" aria-label="Examination announcement" className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900">
            {announced ? `Assign exam fee: ${name}` : plan ? 'Review before publishing' : 'Create Examination Schedule'}
          </h3>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"><X className="w-5 h-5" /></button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {error && (
            <p role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700 flex gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />{error}
            </p>
          )}

          {!plan && !announced && (
            <>
              <p className="text-sm text-slate-600">Announce the exam and its fee now. You can add dates, shifts and rooms to this same exam later.</p>
              {onUseFullSchedule && (
                <button type="button" onClick={onUseFullSchedule} className="text-sm font-semibold text-blue-700 hover:underline cursor-pointer">
                  Dates are already fixed? Enter the full schedule instead
                </button>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm font-semibold text-slate-700">
                <label className="sm:col-span-2">Examination name<input className={field} value={name} onChange={(e) => setName(e.target.value)} /></label>
                <label>Exam type
                  <select className={field} value={examType} onChange={(e) => setExamType(e.target.value)}>
                    {examTypes.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </label>
                <label>Academic session
                  <select className={field} value={academicSession} onChange={(e) => setSession(e.target.value)}>
                    {sessions.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </label>
                <label>Section
                  <select className={field} value={section} onChange={(e) => setSection(e.target.value)}>
                    <option value="ALL">All sections</option>
                    {sections.map((s) => <option key={s} value={s}>Section {s}</option>)}
                    {/* Keep a choice that no longer fits visible: silently showing "All sections" would mislead. */}
                    {section !== 'ALL' && !sections.includes(section) && <option value={section}>Section {section} (not available)</option>}
                  </select>
                </label>
                <label>Exam fee per student (₹)<input className={field} type="number" min="0" inputMode="decimal" value={examFee} onChange={(e) => setFee(e.target.value)} /></label>
              </div>
              <fieldset>
                <legend className="text-sm font-semibold text-slate-700 mb-2">Classes</legend>
                <div className="flex flex-wrap gap-2">
                  {classes.map((c) => (
                    <label key={c.id} className="flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 text-sm cursor-pointer">
                      <input type="checkbox" checked={classIds.includes(c.id)} onChange={(e) => setClassIds(e.target.checked ? [...classIds, c.id] : classIds.filter((x) => x !== c.id))} />
                      {c.name}
                    </label>
                  ))}
                </div>
              </fieldset>
              <SectionAvailability classes={classes} classIds={classIds} section={section} />
              <label className="block text-sm font-semibold text-slate-700">Instructions (optional)
                <textarea className={field} rows={2} value={instructions} onChange={(e) => setInstructions(e.target.value)} />
              </label>
            </>
          )}

          {plan && (
            <>
              <dl className="flex justify-between items-baseline gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200">
                <dt className="text-sm text-slate-600">{money(plan.examFee)} × {plan.eligible.length} students to be billed now</dt>
                <dd className="text-2xl font-bold tabular-nums text-slate-900">{money(plan.totalAmount)}</dd>
              </dl>
              <StudentList title="Eligible students" rows={plan.eligible} />
              <StudentList title="Exempt students" rows={plan.exempt} />
              <StudentList title="Existing bills (not charged again)" rows={plan.existing} />
            </>
          )}
        </div>

        <div className="px-5 py-4 border-t border-slate-200 flex flex-wrap justify-end gap-2">
          {!plan && !announced && (
            <>
              <button type="button" className={secondary} disabled={busy} onClick={() => run(async () => { onSaved(await saveDraft()); onClose(); })}>Save draft</button>
              <button type="button" className={primary} disabled={busy} onClick={review}>{busy ? 'Checking…' : 'Review and publish'}</button>
            </>
          )}
          {plan && (
            <>
              <button type="button" className={secondary} disabled={busy} onClick={() => (announced ? onClose() : setPlan(null))}>{announced ? 'Close' : 'Back'}</button>
              <button type="button" className={primary} disabled={busy || (announced && plan.eligible.length === 0)} onClick={confirm}>
                {busy ? 'Working…' : announced ? 'Add fees' : plan.examFee > 0 ? 'Publish and add fees' : 'Publish announcement'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
