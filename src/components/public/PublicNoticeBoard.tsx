import React, { useState, useMemo } from 'react';
import {
  Bell,
  Calendar,
  FileText,
  ChevronRight,
  ExternalLink,
  X,
  AlertCircle,
  Pin,
} from 'lucide-react';
import { Notice } from '../../types';

interface PublicNoticeBoardProps {
  notices: Notice[];
}

export const PublicNoticeBoard: React.FC<PublicNoticeBoardProps> = ({ notices }) => {
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [activeNotice, setActiveNotice] = useState<Notice | null>(null);

  const categories = ['ALL', 'ACADEMIC', 'EXAMINATION', 'EVENT', 'GENERAL'];

  const deduplicatedNotices = useMemo(() => {
    if (!Array.isArray(notices)) return [];
    const seen = new Set<string>();
    return notices.filter((n) => {
      const id = n?.id || (n as any)?._id;
      if (!id || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  }, [notices]);

  const filteredNotices = useMemo(() => {
    let list = deduplicatedNotices;
    if (selectedCategory !== 'ALL') {
      list = list.filter((n) => {
        const cat = (n.category || 'GENERAL').toUpperCase();
        if (selectedCategory === 'EXAMINATION') {
          return cat === 'EXAMINATION' || cat === 'EXAM' || cat === 'RESULT';
        }
        return cat === selectedCategory;
      });
    }
    return list;
  }, [deduplicatedNotices, selectedCategory]);

  const tickerNotices = useMemo(() => {
    return deduplicatedNotices.slice(0, 5);
  }, [deduplicatedNotices]);

  const formatDate = (dateStr?: string) => {
    try {
      if (!dateStr) return { day: '--', month: '---', year: '----' };
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return { day: '--', month: '---', year: '----' };
      const day = d.getDate().toString().padStart(2, '0');
      const month = d.toLocaleString('en-US', { month: 'short' }).toUpperCase();
      const year = d.getFullYear().toString();
      return { day, month, year };
    } catch {
      return { day: '--', month: '---', year: '----' };
    }
  };

  return (
    <section id="notices" className="py-14 sm:py-20 bg-white border-b border-[#E4E7EC]">
      {/* Latest Announcements Ticker Strip */}
      <div className="bg-[#0B1F4B] text-white py-2.5 px-4 mb-8 sm:mb-12 border-y border-[#123B8C]">
        <div className="max-w-7xl mx-auto flex items-center gap-3">
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#D9A441] text-[#0B1F4B] font-bold text-[11px] uppercase tracking-wider shrink-0 shadow-2xs">
            <Bell className="w-3.5 h-3.5" />
            <span>Latest Announcements</span>
          </div>

          <div className="overflow-x-auto whitespace-nowrap scrollbar-none flex gap-6 text-xs text-slate-200 py-0.5">
            {tickerNotices.length > 0 ? (
              tickerNotices.map((n, idx) => (
                <button
                  key={n.id ? `ticker-${n.id}-${idx}` : `ticker-idx-${idx}`}
                  type="button"
                  onClick={() => setActiveNotice(n)}
                  className="inline-flex items-center gap-2 hover:text-[#F3D27A] transition-colors cursor-pointer text-left"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-[#D9A441] shrink-0" />
                  <strong className="font-semibold text-white">{n.title}:</strong>
                  <span className="text-slate-300 truncate max-w-xs">{n.content.substring(0, 60)}...</span>
                </button>
              ))
            ) : (
              <span className="text-slate-400 italic text-xs">No latest announcements available.</span>
            )}
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
          <div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 border border-blue-200 text-[#123B8C] text-xs font-bold uppercase tracking-wider mb-2 font-heading">
              <Pin className="w-3.5 h-3.5 text-[#1D5FD1]" />
              <span>Official Circulars</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-[#101828] tracking-tight font-heading">
              School Notice Board & Circulars
            </h2>
            <p className="text-xs sm:text-sm text-[#667085] mt-1 max-w-xl">
              Stay updated with the latest academic schedules, examinations, admissions, and administrative circulars from the Principal&apos;s office.
            </p>
          </div>

          {/* Filter Categories */}
          <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1.5 rounded-xl border border-[#E4E7EC]">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  selectedCategory === cat
                    ? 'bg-white text-[#123B8C] shadow-xs'
                    : 'text-[#667085] hover:text-[#101828]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Notices Grid */}
        {filteredNotices.length === 0 ? (
          <div className="text-center py-12 bg-slate-50 rounded-2xl border border-[#E4E7EC] p-6">
            <AlertCircle className="w-8 h-8 text-slate-400 mx-auto mb-2" />
            <p className="text-sm font-semibold text-[#101828]">No latest announcements available.</p>
            <p className="text-xs text-[#667085] mt-0.5">Please check &quot;ALL&quot; for complete school circulars.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredNotices.map((notice, idx) => {
              const { day, month, year } = formatDate(notice.publishedDate || notice.date || (notice as any).publishDate);
              const isUrgent = notice.isUrgent || notice.priority === 'HIGH' || notice.priority === 'URGENT';
              return (
                <div
                  key={notice.id ? `notice-${notice.id}-${idx}` : `notice-idx-${idx}`}
                  onClick={() => setActiveNotice(notice)}
                  className="p-5 rounded-2xl border border-[#E4E7EC] bg-white hover:border-[#123B8C] hover:shadow-md transition-all duration-200 flex flex-col justify-between cursor-pointer group"
                >
                  <div>
                    {/* Top Row: Date Badge & Category Tag */}
                    <div className="flex items-start justify-between gap-3 mb-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-12 h-12 rounded-xl bg-blue-50 border border-blue-100 flex flex-col items-center justify-center text-center shrink-0">
                          <span className="text-sm font-black text-[#123B8C] leading-none font-heading">{day}</span>
                          <span className="text-[10px] font-bold text-[#1D5FD1] uppercase leading-none mt-1">
                            {month}
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] font-mono text-[#667085] block">{year}</span>
                          <span className="text-[11px] font-bold text-[#123B8C] uppercase tracking-wider">
                            {notice.category || 'General'}
                          </span>
                        </div>
                      </div>

                      {isUrgent && (
                        <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[10px] font-bold tracking-wide animate-pulse">
                          IMPORTANT
                        </span>
                      )}
                    </div>

                    {/* Notice Title */}
                    <h4 className="text-sm font-bold text-[#101828] group-hover:text-[#123B8C] transition-colors leading-snug line-clamp-2 mb-2 font-heading">
                      {notice.title}
                    </h4>

                    {/* Notice Content Snippet */}
                    <p className="text-xs text-[#667085] line-clamp-3 leading-relaxed">
                      {notice.content}
                    </p>
                  </div>

                  <div className="pt-3 mt-4 border-t border-slate-100 flex items-center justify-between text-xs text-[#1D5FD1] font-semibold">
                    <span>Read Circular</span>
                    <ChevronRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Notice Inspection Modal */}
      {activeNotice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 shadow-2xl border border-slate-200 max-h-[85vh] flex flex-col">
            <div className="flex items-start justify-between pb-3 border-b border-slate-100 shrink-0">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-blue-100 text-[#123B8C] flex items-center justify-center shrink-0">
                  <FileText className="w-4 h-4" />
                </div>
                <div>
                  <span className="text-[10px] font-bold text-[#1D5FD1] uppercase tracking-wider">
                    {activeNotice.category || 'School Circular'}
                  </span>
                  <div className="text-xs text-[#667085]">
                    Dated: {new Date(activeNotice.publishedDate || (activeNotice as any).date || Date.now()).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveNotice(null)}
                className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto py-4 space-y-3">
              <h3 className="text-base sm:text-lg font-bold text-[#101828] font-heading">
                {activeNotice.title}
              </h3>
              <div className="text-xs text-slate-700 leading-relaxed whitespace-pre-line p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                {activeNotice.content}
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-between shrink-0">
              <span className="text-[11px] text-[#667085]">Residential PDS Public School Sheohar</span>
              <button
                type="button"
                onClick={() => setActiveNotice(null)}
                className="px-4 py-2 rounded-xl bg-[#0B1F4B] text-white text-xs font-bold hover:bg-[#123B8C] transition-colors cursor-pointer"
              >
                Close Notice
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
