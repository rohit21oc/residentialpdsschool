import React from 'react';
import {
  FileText,
  Paperclip,
  Eye,
  Edit3,
  Trash2,
  AlertCircle,
  Clock,
  CheckCircle2,
  Users,
} from 'lucide-react';
import { Notice, UserRole } from '../../../types';

interface NoticeRowProps {
  notice: Notice;
  userRole: UserRole;
  onView: (notice: Notice) => void;
  onEdit?: (notice: Notice) => void;
  onDelete?: (notice: Notice) => void;
  onTogglePublish?: (notice: Notice) => void;
}

export const NoticeRow: React.FC<NoticeRowProps> = ({
  notice,
  userRole,
  onView,
  onEdit,
  onDelete,
  onTogglePublish,
}) => {
  const isStaff = userRole !== 'STUDENT' && userRole !== 'PARENT';

  const getPriorityBadge = () => {
    if (notice.priority === 'URGENT' || notice.isUrgent) {
      return (
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-extrabold bg-rose-100 text-rose-800 border border-rose-200">
          <AlertCircle className="w-3 h-3" />
          <span>URGENT</span>
        </span>
      );
    }
    if (notice.priority === 'IMPORTANT' || notice.isImportant) {
      return (
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
          <span>IMPORTANT</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-600">
        NORMAL
      </span>
    );
  };

  const getStatusBadge = () => {
    const status = notice.status || 'PUBLISHED';
    if (status === 'DRAFT') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-300">
          <Clock className="w-2.5 h-2.5" />
          <span>DRAFT</span>
        </span>
      );
    }
    if (status === 'EXPIRED') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-zinc-100 text-zinc-600 border border-zinc-200">
          <span>EXPIRED</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
        <CheckCircle2 className="w-2.5 h-2.5" />
        <span>PUBLISHED</span>
      </span>
    );
  };

  const getAudienceDisplay = () => {
    const aud = String(notice.targetAudience || 'ALL').toUpperCase();
    if (aud === 'CLASS') {
      return `Class: ${notice.targetClass || 'All Classes'}${notice.targetSection ? ` (${notice.targetSection})` : ''}`;
    }
    if (aud === 'INDIVIDUAL') {
      const count = notice.targetStudentIds?.length || 0;
      return `Individual (${count} student${count === 1 ? '' : 's'})`;
    }
    return aud;
  };

  const hasAttachment = Boolean(notice.attachmentUrl || notice.attachmentFileKey);
  const displayDate = notice.publishDate || notice.publishedDate || notice.date || 'Today';

  return (
    <div className="group flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl transition-all shadow-2xs hover:border-slate-300">
      {/* Left Info: Meta + Title + Snippet */}
      <div className="flex-1 min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          {/* Status */}
          {getStatusBadge()}

          {/* Priority */}
          {getPriorityBadge()}

          {/* Category / Type */}
          <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-blue-50 text-blue-800 border border-blue-100">
            {notice.noticeType || notice.category || 'GENERAL'}
          </span>

          {/* Target Audience */}
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-700">
            <Users className="w-2.5 h-2.5 text-slate-400" />
            <span>{getAudienceDisplay()}</span>
          </span>

          {/* Attachment Icon */}
          {hasAttachment && (
            <span
              title="Has attached document"
              className="inline-flex items-center gap-1 text-[10px] font-medium text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200"
            >
              <Paperclip className="w-2.5 h-2.5" />
              <span>Attachment</span>
            </span>
          )}

          {/* Date */}
          <span className="text-[11px] text-slate-400 ml-auto sm:ml-0">
            {displayDate}
          </span>
        </div>

        {/* Title */}
        <h4
          onClick={() => onView(notice)}
          className="text-xs sm:text-sm font-bold text-slate-900 group-hover:text-blue-700 cursor-pointer truncate transition-colors"
        >
          {notice.title}
        </h4>

        {/* Snippet */}
        <p className="text-xs text-slate-600 line-clamp-1 leading-relaxed">
          {notice.content}
        </p>

        {/* Author / Expiry footer */}
        <div className="flex items-center gap-3 text-[10px] text-slate-400">
          <span>
            By: <strong className="text-slate-600 font-semibold">{notice.publishedBy || notice.author || 'Admin'}</strong>
          </span>
          {notice.expiryDate && (
            <span>
              Expires: <strong className="text-slate-600">{notice.expiryDate}</strong>
            </span>
          )}
        </div>
      </div>

      {/* Right Actions */}
      <div className="flex items-center gap-1.5 self-end sm:self-center shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100 w-full sm:w-auto justify-end">
        <button
          onClick={() => onView(notice)}
          title="View circular details"
          className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors"
        >
          <Eye className="w-3.5 h-3.5" />
          <span className="sm:hidden">View</span>
        </button>

        {isStaff && (
          <>
            {onTogglePublish && (
              <button
                onClick={() => onTogglePublish(notice)}
                title={notice.status === 'PUBLISHED' ? 'Convert to Draft' : 'Publish Circular'}
                className={`px-2 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                  notice.status === 'PUBLISHED'
                    ? 'text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200'
                    : 'text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200'
                }`}
              >
                {notice.status === 'PUBLISHED' ? 'Unpublish' : 'Publish'}
              </button>
            )}

            {onEdit && (
              <button
                onClick={() => onEdit(notice)}
                title="Edit circular"
                className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg text-xs transition-colors"
              >
                <Edit3 className="w-3.5 h-3.5" />
              </button>
            )}

            {onDelete && (
              <button
                onClick={() => onDelete(notice)}
                title="Delete circular"
                className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg text-xs transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
};
