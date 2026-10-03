import React, { useState } from 'react';
import {
  Inbox,
  Search,
  Filter,
  Phone,
  Mail,
  Calendar,
  Eye,
  CheckCircle2,
  Clock,
  UserCheck,
  XCircle,
  FileText,
  Download,
  Printer,
  ExternalLink,
  MessageSquare,
  Sparkles,
} from 'lucide-react';
import { AdmissionEnquiry } from '../../../types';

interface EnquiriesManagementTabProps {
  enquiries: AdmissionEnquiry[];
  onUpdateStatus: (
    id: string,
    status: AdmissionEnquiry['status'],
    notes?: string
  ) => Promise<void>;
}

export const EnquiriesManagementTab: React.FC<EnquiriesManagementTabProps> = ({
  enquiries = [],
  onUpdateStatus,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [classFilter, setClassFilter] = useState('ALL');
  const [selectedEnquiry, setSelectedEnquiry] = useState<AdmissionEnquiry | null>(null);
  const [adminNotes, setAdminNotes] = useState('');
  const [isUpdating, setIsUpdating] = useState(false);

  const safeEnquiries = Array.isArray(enquiries) ? enquiries : [];
  const filteredEnquiries = safeEnquiries.filter((enq) => {
    const term = searchTerm.toLowerCase();
    const matchesSearch =
      enq.studentName.toLowerCase().includes(term) ||
      enq.parentName.toLowerCase().includes(term) ||
      enq.mobile.includes(term) ||
      (enq.referenceNumber && enq.referenceNumber.toLowerCase().includes(term));
    const matchesStatus = statusFilter === 'ALL' || enq.status === statusFilter;
    const matchesClass = classFilter === 'ALL' || enq.classApplying === classFilter;
    return matchesSearch && matchesStatus && matchesClass;
  });

  const openDetailDrawer = (enq: AdmissionEnquiry) => {
    setSelectedEnquiry(enq);
    setAdminNotes(enq.notes || '');
  };

  const handleStatusChange = async (
    enq: AdmissionEnquiry,
    newStatus: AdmissionEnquiry['status']
  ) => {
    try {
      setIsUpdating(true);
      await onUpdateStatus(enq.id, newStatus, enq.notes);
      if (selectedEnquiry?.id === enq.id) {
        setSelectedEnquiry({ ...selectedEnquiry, status: newStatus });
      }
    } catch (err: any) {
      alert(`Failed to update status: ${err.message}`);
    } finally {
      setIsUpdating(false);
    }
  };

  const handleSaveNotes = async () => {
    if (!selectedEnquiry) return;
    try {
      setIsUpdating(true);
      await onUpdateStatus(selectedEnquiry.id, selectedEnquiry.status, adminNotes);
      setSelectedEnquiry({ ...selectedEnquiry, notes: adminNotes });
      alert('Internal notes saved successfully!');
    } catch (err: any) {
      alert(`Failed to save notes: ${err.message}`);
    } finally {
      setIsUpdating(false);
    }
  };

  const exportToCsv = () => {
    if (enquiries.length === 0) return;
    const headers = [
      'Reference No',
      'Student Name',
      'Parent Name',
      'Mobile',
      'Email',
      'Class',
      'Status',
      'Date Submitted',
      'Message',
    ];
    const rows = filteredEnquiries.map((e) => [
      `"${e.referenceNumber || e.id}"`,
      `"${e.studentName}"`,
      `"${e.parentName}"`,
      `"${e.mobile}"`,
      `"${e.email || ''}"`,
      `"${e.classApplying}"`,
      `"${e.status}"`,
      `"${e.createdAt || ''}"`,
      `"${(e.message || '').replace(/"/g, '""')}"`,
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `admission_enquiries_${new Date().toISOString().substring(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const getStatusBadge = (status: AdmissionEnquiry['status']) => {
    switch (status) {
      case 'SUBMITTED':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800">
            <Clock className="w-3 h-3" />
            <span>New Submission</span>
          </span>
        );
      case 'UNDER_REVIEW':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-100 text-blue-800">
            <Eye className="w-3 h-3" />
            <span>Under Review</span>
          </span>
        );
      case 'CONTACTED':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-purple-100 text-purple-800">
            <Phone className="w-3 h-3" />
            <span>Parent Contacted</span>
          </span>
        );
      case 'ADMITTED':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">
            <UserCheck className="w-3 h-3" />
            <span>Admitted</span>
          </span>
        );
      case 'CLOSED':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-700">
            <XCircle className="w-3 h-3" />
            <span>Closed</span>
          </span>
        );
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h3 className="text-lg font-black text-slate-900 flex items-center gap-2">
            <Inbox className="w-5 h-5 text-indigo-600" />
            <span>Parent Admission Enquiries Desk</span>
          </h3>
          <p className="text-xs text-slate-500">
            Review online application submissions from prospective students and parents.
          </p>
        </div>
        <button
          onClick={exportToCsv}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 font-bold text-xs sm:text-sm shadow-xs transition cursor-pointer"
        >
          <Download className="w-4 h-4 text-slate-500" />
          <span>Export to CSV</span>
        </button>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search student, parent, mobile, ref#..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-4 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 placeholder-slate-400 focus:outline-hidden focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-700 font-bold focus:outline-hidden"
          >
            <option value="ALL">All Statuses ({enquiries.length})</option>
            <option value="SUBMITTED">New Submissions</option>
            <option value="UNDER_REVIEW">Under Review</option>
            <option value="CONTACTED">Parent Contacted</option>
            <option value="ADMITTED">Admitted</option>
            <option value="CLOSED">Closed</option>
          </select>

          {/* Class Filter */}
          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-700 font-bold focus:outline-hidden"
          >
            <option value="ALL">All Classes</option>
            {Array.from(new Set(safeEnquiries.map((e) => e.classApplying))).map((cls) => (
              <option key={cls} value={cls}>
                Class {cls}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Enquiries Table */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider text-[10px]">
              <tr>
                <th className="px-4 py-3">Applicant & Class</th>
                <th className="px-4 py-3">Parent Details</th>
                <th className="px-4 py-3">Contact</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Submitted</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(filteredEnquiries || []).map((enq) => (
                <tr
                  key={enq.id}
                  className="hover:bg-slate-50/80 transition cursor-pointer"
                  onClick={() => openDetailDrawer(enq)}
                >
                  <td className="px-4 py-3">
                    <div className="font-black text-slate-900">{enq.studentName}</div>
                    <div className="text-[11px] text-slate-500">
                      Class: <span className="font-bold text-indigo-700">{enq.classApplying}</span>
                      {enq.referenceNumber && (
                        <span className="ml-2 font-mono text-[10px] text-slate-400">
                          #{enq.referenceNumber}
                        </span>
                      )}
                    </div>
                  </td>

                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-800">{enq.parentName}</div>
                    {enq.currentSchool && (
                      <div className="text-[11px] text-slate-400 truncate max-w-xs">
                        Prev: {enq.currentSchool}
                      </div>
                    )}
                  </td>

                  <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                    <div className="flex items-center gap-2">
                      <a
                        href={`tel:${enq.mobile}`}
                        className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 font-bold text-[11px] flex items-center gap-1"
                        title="Call Parent"
                      >
                        <Phone className="w-3 h-3" />
                        <span>{enq.mobile}</span>
                      </a>
                    </div>
                    {enq.email && (
                      <div className="text-[10px] text-slate-400 truncate max-w-[150px] pt-0.5">
                        {enq.email}
                      </div>
                    )}
                  </td>

                  <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                    <select
                      value={enq.status}
                      onChange={(e) =>
                        handleStatusChange(enq, e.target.value as AdmissionEnquiry['status'])
                      }
                      className="px-2 py-1 rounded-lg border border-slate-200 bg-white font-bold text-xs text-slate-800 focus:outline-hidden"
                    >
                      <option value="SUBMITTED">New Submission</option>
                      <option value="UNDER_REVIEW">Under Review</option>
                      <option value="CONTACTED">Contacted</option>
                      <option value="ADMITTED">Admitted</option>
                      <option value="CLOSED">Closed</option>
                    </select>
                  </td>

                  <td className="px-4 py-3 text-slate-500 whitespace-nowrap">
                    {enq.createdAt ? enq.createdAt.substring(0, 10) : 'Recent'}
                  </td>

                  <td className="px-4 py-3 text-right">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        openDetailDrawer(enq);
                      }}
                      className="px-3 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold transition"
                    >
                      View Details
                    </button>
                  </td>
                </tr>
              ))}

              {filteredEnquiries.length === 0 && (
                <tr>
                  <td colSpan={6} className="p-12 text-center text-slate-400">
                    <Inbox className="w-10 h-10 mx-auto mb-2 opacity-50" />
                    <p className="font-bold text-slate-700">No matching admission enquiries</p>
                    <p className="text-xs text-slate-400">
                      Try resetting filters or checking the search query.
                    </p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Detail Drawer Modal */}
      {selectedEnquiry && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-xl max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="space-y-0.5">
                <span className="text-[10px] font-mono uppercase bg-slate-100 text-slate-600 px-2 py-0.5 rounded">
                  Ref: {selectedEnquiry.referenceNumber || selectedEnquiry.id}
                </span>
                <h3 className="text-lg font-black text-slate-900 pt-1">
                  {selectedEnquiry.studentName}
                </h3>
              </div>
              <button
                onClick={() => setSelectedEnquiry(null)}
                className="text-slate-400 hover:text-slate-700 p-1.5 rounded-lg text-sm font-bold"
              >
                ✕
              </button>
            </div>

            {/* Applicant Summary */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs">
              <div>
                <span className="text-slate-400 block text-[10px]">Class Applying</span>
                <span className="font-black text-indigo-700 text-sm">
                  Class {selectedEnquiry.classApplying}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px]">Parent / Guardian</span>
                <span className="font-bold text-slate-800">{selectedEnquiry.parentName}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px]">Date of Birth</span>
                <span className="font-medium text-slate-700">
                  {selectedEnquiry.dob || 'Not provided'}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px]">Gender</span>
                <span className="font-medium text-slate-700">
                  {selectedEnquiry.gender || 'Not specified'}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px]">Submitted Date</span>
                <span className="font-medium text-slate-700">
                  {selectedEnquiry.createdAt || 'Recent'}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px]">Current Status</span>
                <div>{getStatusBadge(selectedEnquiry.status)}</div>
              </div>
            </div>

            {/* Contact Actions */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <a
                href={`tel:${selectedEnquiry.mobile}`}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-xs transition"
              >
                <Phone className="w-3.5 h-3.5" />
                <span>Call {selectedEnquiry.mobile}</span>
              </a>

              <a
                href={`https://wa.me/91${(selectedEnquiry.mobile || '').replace(/[^0-9]/g, '')}?text=${encodeURIComponent(
                  `Namaste ${selectedEnquiry.parentName}, regards from Residential PDS Public School Sheohar regarding your admission enquiry for ${selectedEnquiry.studentName} in Class ${selectedEnquiry.classApplying}.`
                )}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-green-500 hover:bg-green-600 text-white font-bold text-xs shadow-xs transition"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>WhatsApp Message</span>
              </a>

              {selectedEnquiry.email && (
                <a
                  href={`mailto:${selectedEnquiry.email}`}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-xs transition"
                >
                  <Mail className="w-3.5 h-3.5 text-slate-400" />
                  <span>Email Parent</span>
                </a>
              )}
            </div>

            {/* Parent Message */}
            {selectedEnquiry.message && (
              <div className="space-y-1 text-xs">
                <label className="font-bold text-slate-700">Parent Query / Note</label>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 leading-relaxed italic">
                  &quot;{selectedEnquiry.message}&quot;
                </div>
              </div>
            )}

            {/* Internal Administrative Notes */}
            <div className="space-y-2 text-xs">
              <label className="font-bold text-slate-700 block">
                Internal Administrative Remarks (Follow-up notes)
              </label>
              <textarea
                rows={3}
                value={adminNotes}
                onChange={(e) => setAdminNotes(e.target.value)}
                placeholder="e.g. Called parent on 22nd. Scheduled entrance interaction on Monday at 10 AM..."
                className="w-full px-3 py-2 rounded-lg border border-slate-200 leading-relaxed focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
              />
              <button
                type="button"
                onClick={handleSaveNotes}
                disabled={isUpdating}
                className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs transition cursor-pointer"
              >
                Save Notes
              </button>
            </div>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-end">
              <button
                type="button"
                onClick={() => setSelectedEnquiry(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 font-bold text-xs text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Close Drawer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
