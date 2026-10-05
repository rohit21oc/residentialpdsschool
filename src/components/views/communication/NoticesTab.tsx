import React, { useState, useEffect } from 'react';
import {
  Bell,
  Search,
  Filter,
  PlusCircle,
  RefreshCw,
  Trash2,
  AlertCircle,
  CheckCircle2,
  Clock,
  Layers,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
} from 'lucide-react';
import { Notice, UserRole, AcademicClass } from '../../../types';
import { api } from '../../../services/api';
import { NoticeRow } from './NoticeRow';
import { NoticeComposerModal } from './NoticeComposerModal';
import { NoticeDetailsModal } from './NoticeDetailsModal';

interface NoticesTabProps {
  userRole: UserRole;
  notices: Notice[];
  onRefresh: () => void;
  onOpenComposer: () => void;
}

export const NoticesTab: React.FC<NoticesTabProps> = ({
  userRole,
  notices,
  onRefresh,
  onOpenComposer,
}) => {
  const isStaff = userRole !== 'STUDENT' && userRole !== 'PARENT';

  // View state: 'COMPACT_DASHBOARD' vs 'VIEW_ALL'
  const [viewMode, setViewMode] = useState<'DASHBOARD' | 'ALL'>('DASHBOARD');

  // Selected Notice for viewing details
  const [selectedNotice, setSelectedNotice] = useState<Notice | null>(null);

  // Notice for editing
  const [editingNotice, setEditingNotice] = useState<Notice | null>(null);

  // Filters for 'VIEW_ALL'
  const [search, setSearch] = useState('');
  const [audienceFilter, setAudienceFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [classFilter, setClassFilter] = useState('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  // Cleanup action
  const [cleanupSuccessMsg, setCleanupSuccessMsg] = useState<string | null>(null);
  const [isCleaning, setIsCleaning] = useState(false);

  const [classes, setClasses] = useState<AcademicClass[]>(() => api.getClasses());

  useEffect(() => {
    setClasses(api.getClasses());
  }, []);

  const handleTogglePublish = async (n: Notice) => {
    try {
      const nextStatus = n.status === 'PUBLISHED' ? 'DRAFT' : 'PUBLISHED';
      await api.updateNotice(n.id, { status: nextStatus });
      onRefresh();
    } catch (err: any) {
      alert(err?.message || 'Failed to toggle notice status');
    }
  };

  const handleDelete = async (n: Notice) => {
    if (!window.confirm(`Are you sure you want to permanently delete the circular "${n.title}"?`)) {
      return;
    }
    try {
      await api.deleteNotice(n.id);
      onRefresh();
    } catch (err: any) {
      alert(err?.message || 'Failed to delete notice');
    }
  };

  const handleCleanupDuplicates = async () => {
    try {
      setIsCleaning(true);
      const res = await api.cleanupDuplicateNotices();
      setCleanupSuccessMsg(res.message);
      onRefresh();
      setTimeout(() => setCleanupSuccessMsg(null), 5000);
    } catch (err: any) {
      alert(err?.message || 'Failed to clean duplicates');
    } finally {
      setIsCleaning(false);
    }
  };

  // Filtered list for VIEW_ALL
  const filteredNotices = notices.filter((n) => {
    // For students and parents, backend already strips drafts and non-target notices.
    if (audienceFilter !== 'ALL') {
      if (String(n.targetAudience || '').toUpperCase() !== audienceFilter) return false;
    }
    if (statusFilter !== 'ALL') {
      const st = n.status || 'PUBLISHED';
      if (st !== statusFilter) return false;
    }
    if (typeFilter !== 'ALL') {
      const tp = String(n.noticeType || n.category || '').toUpperCase();
      if (tp !== typeFilter) return false;
    }
    if (classFilter !== 'ALL') {
      if (n.targetClass !== classFilter) return false;
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      const match =
        (n.title || '').toLowerCase().includes(q) ||
        (n.content || '').toLowerCase().includes(q) ||
        (n.publishedBy || '').toLowerCase().includes(q);
      if (!match) return false;
    }
    return true;
  });

  const totalFiltered = filteredNotices.length;
  const totalPages = Math.max(1, Math.ceil(totalFiltered / itemsPerPage));
  const paginatedNotices = filteredNotices.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  // Compact dashboard list: Latest 4-5 notices
  const dashboardNotices = notices.slice(0, 5);

  // Stats
  const publishedCount = notices.filter((n) => (n.status || 'PUBLISHED') === 'PUBLISHED').length;
  const draftCount = notices.filter((n) => n.status === 'DRAFT').length;
  const urgentCount = notices.filter((n) => n.priority === 'URGENT' || n.isUrgent).length;

  return (
    <div className="space-y-4">
      {/* Top Banner & Quick Stats */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 sm:p-5 rounded-xl border border-slate-200 shadow-2xs">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-sm sm:text-base font-bold text-slate-900">
              Institutional Circulars & Official Notices
            </h3>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800">
              {notices.length} Total
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Published circulars are dynamically distributed across Student, Parent, Staff Portals and Public Notice Boards.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isStaff && (
            <>
              <button
                onClick={handleCleanupDuplicates}
                disabled={isCleaning}
                title="Remove duplicate / test verification entries"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors"
              >
                <Sparkles className={`w-3.5 h-3.5 text-amber-600 ${isCleaning ? 'animate-spin' : ''}`} />
                <span>Cleanup Duplicates</span>
              </button>

              <button
                onClick={onOpenComposer}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold shadow-2xs transition-colors"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>Publish Notice</span>
              </button>
            </>
          )}

          <button
            onClick={onRefresh}
            className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors"
            title="Refresh Circulars"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {cleanupSuccessMsg && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{cleanupSuccessMsg}</span>
        </div>
      )}

      {/* Metrics Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="p-3 bg-white border border-slate-200 rounded-xl shadow-2xs">
          <span className="text-[10px] text-slate-400 font-semibold uppercase block">Published Circulars</span>
          <span className="text-base font-bold text-emerald-700">{publishedCount}</span>
        </div>
        <div className="p-3 bg-white border border-slate-200 rounded-xl shadow-2xs">
          <span className="text-[10px] text-slate-400 font-semibold uppercase block">Urgent Priority</span>
          <span className="text-base font-bold text-rose-700">{urgentCount}</span>
        </div>
        {isStaff && (
          <div className="p-3 bg-white border border-slate-200 rounded-xl shadow-2xs">
            <span className="text-[10px] text-slate-400 font-semibold uppercase block">Drafts (Unpublished)</span>
            <span className="text-base font-bold text-slate-700">{draftCount}</span>
          </div>
        )}
        <div className="p-3 bg-white border border-slate-200 rounded-xl shadow-2xs">
          <span className="text-[10px] text-slate-400 font-semibold uppercase block">Audience Targeting</span>
          <span className="text-xs font-bold text-blue-700">Dynamic RBAC</span>
        </div>
      </div>

      {/* DASHBOARD MODE: Latest 4-5 Compact Rows */}
      {viewMode === 'DASHBOARD' ? (
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 shadow-2xs space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <div>
              <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                Latest Official Circulars (Latest 4–5)
              </h4>
              <p className="text-[11px] text-slate-500">
                Compact row format showing the most recent institutional updates.
              </p>
            </div>
            <button
              onClick={() => {
                setViewMode('ALL');
                setCurrentPage(1);
              }}
              className="inline-flex items-center gap-1 text-xs font-bold text-blue-700 hover:text-blue-900 bg-blue-50 hover:bg-blue-100 px-3 py-1.5 rounded-lg transition-colors"
            >
              <span>View All Notices ({notices.length})</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {dashboardNotices.length === 0 ? (
            <div className="py-10 text-center text-slate-400 space-y-1">
              <Bell className="w-8 h-8 mx-auto text-slate-300" />
              <p className="text-xs font-semibold text-slate-600">No circulars published at this moment.</p>
              <p className="text-[11px] text-slate-400">Published notices will appear here automatically.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {dashboardNotices.map((n) => (
                <NoticeRow
                  key={n.id}
                  notice={n}
                  userRole={userRole}
                  onView={(notice) => setSelectedNotice(notice)}
                  onEdit={(notice) => setEditingNotice(notice)}
                  onDelete={handleDelete}
                  onTogglePublish={handleTogglePublish}
                />
              ))}
            </div>
          )}

          {notices.length > 5 && (
            <div className="pt-2 text-center">
              <button
                onClick={() => setViewMode('ALL')}
                className="text-xs font-bold text-blue-700 hover:underline"
              >
                + See all {notices.length} circulars with filters and search
              </button>
            </div>
          )}
        </div>
      ) : (
        /* VIEW ALL MODE with Search, Filters, and Pagination */
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 shadow-2xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                All Circulars Directory & Archives
              </h4>
              <p className="text-[11px] text-slate-500">
                Search, filter by audience/type/status, and browse historical notices.
              </p>
            </div>
            <button
              onClick={() => setViewMode('DASHBOARD')}
              className="self-start sm:self-auto inline-flex items-center gap-1 text-xs font-bold text-slate-700 hover:bg-slate-100 border border-slate-300 px-3 py-1.5 rounded-lg transition-colors"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Back to Compact Dashboard</span>
            </button>
          </div>

          {/* Filter Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 text-xs">
            {/* Search */}
            <div className="sm:col-span-2 relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              <input
                type="text"
                placeholder="Search title, content, or author..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full pl-8 pr-3 py-1.5 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden bg-white text-xs"
              />
            </div>

            {/* Audience Filter */}
            <div>
              <select
                value={audienceFilter}
                onChange={(e) => {
                  setAudienceFilter(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden bg-white text-xs"
              >
                <option value="ALL">All Audiences</option>
                <option value="ALL">Entire School (ALL)</option>
                <option value="STUDENTS">Students Only</option>
                <option value="PARENTS">Parents Only</option>
                <option value="STAFF">Staff Only</option>
                <option value="CLASS">Class Specific</option>
                <option value="INDIVIDUAL">Individual</option>
              </select>
            </div>

            {/* Type Filter */}
            <div>
              <select
                value={typeFilter}
                onChange={(e) => {
                  setTypeFilter(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden bg-white text-xs"
              >
                <option value="ALL">All Categories</option>
                <option value="GENERAL">General</option>
                <option value="ACADEMIC">Academic</option>
                <option value="EXAM">Examination</option>
                <option value="RESULT">Results</option>
                <option value="HOLIDAY">Holiday</option>
                <option value="EVENT">Event</option>
                <option value="FEE">Fee Notice</option>
                <option value="ADMISSION">Admission</option>
                <option value="EMERGENCY">Emergency</option>
              </select>
            </div>

            {/* Status Filter */}
            <div>
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden bg-white text-xs"
              >
                <option value="ALL">All Statuses</option>
                <option value="PUBLISHED">Published</option>
                {isStaff && <option value="DRAFT">Draft</option>}
                <option value="EXPIRED">Expired</option>
              </select>
            </div>
          </div>

          {/* List of Notices */}
          {paginatedNotices.length === 0 ? (
            <div className="py-12 text-center text-slate-400 space-y-1">
              <AlertCircle className="w-8 h-8 mx-auto text-slate-300" />
              <p className="text-xs font-semibold text-slate-600">No circulars match your active filters.</p>
              <button
                onClick={() => {
                  setSearch('');
                  setAudienceFilter('ALL');
                  setStatusFilter('ALL');
                  setTypeFilter('ALL');
                  setClassFilter('ALL');
                }}
                className="text-xs text-blue-700 underline font-semibold mt-1"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              {paginatedNotices.map((n) => (
                <NoticeRow
                  key={n.id}
                  notice={n}
                  userRole={userRole}
                  onView={(notice) => setSelectedNotice(notice)}
                  onEdit={(notice) => setEditingNotice(notice)}
                  onDelete={handleDelete}
                  onTogglePublish={handleTogglePublish}
                />
              ))}
            </div>
          )}

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-3 border-t border-slate-100 text-xs">
              <span className="text-slate-500">
                Showing {(currentPage - 1) * itemsPerPage + 1} to{' '}
                {Math.min(currentPage * itemsPerPage, totalFiltered)} of {totalFiltered} notices
              </span>

              <div className="flex items-center gap-1">
                <button
                  disabled={currentPage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="p-1.5 border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="px-3 py-1 font-bold text-slate-800">
                  Page {currentPage} of {totalPages}
                </span>
                <button
                  disabled={currentPage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="p-1.5 border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Details Modal */}
      {selectedNotice && (
        <NoticeDetailsModal
          notice={selectedNotice}
          canEdit={isStaff}
          onEdit={(notice) => setEditingNotice(notice)}
          onClose={() => setSelectedNotice(null)}
        />
      )}

      {/* Edit Notice Modal */}
      {editingNotice && (
        <NoticeComposerModal
          initialNotice={editingNotice}
          onClose={() => setEditingNotice(null)}
          onSaved={() => {
            setEditingNotice(null);
            onRefresh();
          }}
        />
      )}
    </div>
  );
};
