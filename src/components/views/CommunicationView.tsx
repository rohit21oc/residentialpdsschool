import React, { useState } from 'react';
import {
  Bell,
  CheckCircle2,
  Filter,
  Megaphone,
  MessageSquare,
  PlusCircle,
  Send,
  Sparkles,
} from 'lucide-react';
import { Notice, UserRole } from '../../types';
import { api } from '../../services/api';
import { useRealtimeListener } from '../../hooks/useRealtime';

interface CommunicationViewProps {
  userRole: UserRole;
}

export const CommunicationView: React.FC<CommunicationViewProps> = ({ userRole }) => {
  const [notices, setNotices] = useState<Notice[]>(() => api.getNotices());

  // Live real-time sync for notices & communications
  useRealtimeListener(['NOTICE', 'SESSION'], () => {
    setNotices([...api.getNotices()]);
  });

  // Modal / composer state
  const [isComposerOpen, setIsComposerOpen] = useState(false);
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeContent, setNoticeContent] = useState('');
  const [noticeAudience, setNoticeAudience] = useState<
    'ALL' | 'TEACHERS' | 'STUDENTS' | 'PARENTS'
  >('ALL');
  const [isUrgent, setIsUrgent] = useState(false);
  const [noticeCategory, setNoticeCategory] = useState('ACADEMIC');

  // SMS Broadcast trigger
  const [smsSuccessMsg, setSmsSuccessMsg] = useState<string | null>(null);

  const handleCreateNotice = (e: React.FormEvent) => {
    e.preventDefault();
    if (!noticeTitle || !noticeContent) return;

    const newNotice = api.publishNotice({
      title: noticeTitle,
      content: noticeContent,
      targetAudience: noticeAudience,
      isUrgent,
      category: noticeCategory as any,
    });

    setNotices(api.getNotices());
    setIsComposerOpen(false);
    setNoticeTitle('');
    setNoticeContent('');
  };

  const handleBroadcastSms = (type: string) => {
    setSmsSuccessMsg(`Broadcast SMS successfully dispatched to all registered parent numbers!`);
    setTimeout(() => setSmsSuccessMsg(null), 4000);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Communication & Official Circulars</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Broadcast institutional circulars, academic notices, and automated SMS alerts to parents.
          </p>
        </div>

        {userRole !== 'STUDENT' && userRole !== 'PARENT' && (
          <div className="flex items-center gap-2">
            <button
              onClick={() => setIsComposerOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold shadow-xs transition-colors"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>Publish Circular / Notice</span>
            </button>
          </div>
        )}
      </div>

      {smsSuccessMsg && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          <span>{smsSuccessMsg}</span>
        </div>
      )}

      {/* SMS Quick Dispatch Bar for Staff */}
      {userRole !== 'STUDENT' && userRole !== 'PARENT' && (
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
          <div className="flex items-center gap-2 mb-2">
            <MessageSquare className="w-4 h-4 text-blue-700" />
            <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
              Quick SMS Gateway Triggers
            </h3>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <button
              onClick={() => handleBroadcastSms('ABSENT')}
              className="px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 font-semibold text-slate-700"
            >
              Notify Daily Absentees via SMS
            </button>
            <button
              onClick={() => handleBroadcastSms('FEE_DUE')}
              className="px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 font-semibold text-slate-700"
            >
              Dispatch Quarter 2 Fee Reminders
            </button>
            <button
              onClick={() => handleBroadcastSms('HOLIDAY')}
              className="px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 font-semibold text-amber-900"
            >
              Emergency Weather / Holiday Circular
            </button>
          </div>
        </div>
      )}

      {/* Notices Feed */}
      <div className="space-y-4">
        {notices.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-slate-500">
            <Bell className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <p className="font-bold text-slate-700 text-sm">No circulars or notices published</p>
            <p className="text-xs text-slate-400 mt-1">Institutional circulars and announcements will appear here once published.</p>
          </div>
        ) : (
          notices.map((n, idx) => (
            <div
              key={n.id ? `comm-notice-${n.id}-${idx}` : `comm-notice-idx-${idx}`}
              className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-2 hover:border-slate-300 transition-all"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700">
                    {n.category}
                  </span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-50 text-blue-800 border border-blue-200">
                    Audience: {n.targetAudience}
                  </span>
                  {n.isUrgent && (
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-red-100 text-red-800">
                      URGENT
                    </span>
                  )}
                </div>
                <span className="text-[11px] text-slate-400 font-medium">
                  Published: {n.publishedDate}
                </span>
              </div>

              <h3 className="text-sm font-bold text-slate-900">{n.title}</h3>
              <p className="text-xs text-slate-600 leading-relaxed">{n.content}</p>

              <div className="pt-2 border-t border-slate-100 text-[11px] text-slate-400">
                Authority: <strong className="text-slate-700">{n.publishedBy}</strong>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Publish Notice Modal */}
      {isComposerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-lg p-6 space-y-4">
            <div className="flex items-start justify-between pb-3 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900">Publish Official Circular</h3>
              <button
                onClick={() => setIsComposerOpen(false)}
                className="text-slate-400 hover:text-slate-600 font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateNotice} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Circular Title *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Schedule for Annual Science Olympiad 2026"
                  value={noticeTitle}
                  onChange={(e) => setNoticeTitle(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden font-semibold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Target Audience</label>
                  <select
                    value={noticeAudience}
                    onChange={(e) => setNoticeAudience(e.target.value as any)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden"
                  >
                    <option value="ALL">Entire School Community</option>
                    <option value="PARENTS">Parents Only</option>
                    <option value="STUDENTS">Students Only</option>
                    <option value="TEACHERS">Faculty & Staff Only</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Category</label>
                  <select
                    value={noticeCategory}
                    onChange={(e) => setNoticeCategory(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden"
                  >
                    <option value="ACADEMIC">Academic</option>
                    <option value="EXAMINATION">Examination</option>
                    <option value="ADMINISTRATIVE">Administrative</option>
                    <option value="HOLIDAY">Holiday</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Circular Body *</label>
                <textarea
                  rows={4}
                  required
                  placeholder="Detailed text of circular or notice..."
                  value={noticeContent}
                  onChange={(e) => setNoticeContent(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden"
                ></textarea>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="urgentCheck"
                  checked={isUrgent}
                  onChange={(e) => setIsUrgent(e.target.checked)}
                  className="w-4 h-4 rounded text-blue-600"
                />
                <label htmlFor="urgentCheck" className="text-slate-700 font-semibold cursor-pointer">
                  Mark as High Priority / Urgent Notice
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsComposerOpen(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-lg font-semibold shadow-xs"
                >
                  Publish Notice
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
