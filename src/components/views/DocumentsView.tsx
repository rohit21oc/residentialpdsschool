import React, { useState } from 'react';
import {
  Award,
  Cloud,
  Download,
  ExternalLink,
  FileCheck,
  FileText,
  FolderOpen,
  GraduationCap,
  Plus,
  Printer,
  QrCode,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { SchoolSettings, Student, TeacherStaff, StudyMaterial } from '../../types';
import { api } from '../../services/api';
import { fileUploadService, UploadResult } from '../../services/fileUploadService';
import { FileUploadComponent } from '../common/FileUploadComponent';
import { PrintableIdCardModal } from '../modals/PrintableIdCardModal';
import { PrintableReportCardModal } from '../modals/PrintableReportCardModal';
import { PrintableCertificateModal } from '../modals/PrintableCertificateModal';

interface DocumentsViewProps {
  settings: SchoolSettings;
}

export const DocumentsView: React.FC<DocumentsViewProps> = ({ settings }) => {
  const students = api.getStudents();
  const staff = api.getStaff();
  const [studyMaterials, setStudyMaterials] = useState<StudyMaterial[]>(() => api.getStudyMaterials());

  const [activeDocType, setActiveDocType] = useState<
    'STUDENT_ID' | 'STAFF_ID' | 'REPORT_CARDS' | 'TC_BONAFIDE' | 'R2_REPOSITORY'
  >('STUDENT_ID');

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);

  // New Study Material Form state
  const [uploadFormData, setUploadFormData] = useState({
    title: '',
    description: '',
    className: 'Class 10',
    subject: 'Mathematics',
    category: 'STUDY_MATERIAL' as 'STUDY_MATERIAL' | 'HOMEWORK' | 'SYLLABUS' | 'CIRCULAR',
    fileKey: '',
    originalFileName: '',
    fileSize: 0,
    contentType: 'application/pdf',
  });

  // Printable dialog states
  const [selectedStudentForId, setSelectedStudentForId] = useState<Student | null>(null);
  const [selectedStaffForId, setSelectedStaffForId] = useState<TeacherStaff | null>(null);
  const [selectedStudentForReport, setSelectedStudentForReport] = useState<Student | null>(null);
  const [certData, setCertData] = useState<{ student: Student; type: 'TC' | 'BONAFIDE' | 'CHARACTER' } | null>(
    null
  );

  const filteredStudents = students.filter(
    (s) =>
      s.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      s.admissionNumber.includes(searchTerm) ||
      s.rollNumber.includes(searchTerm)
  );

  const filteredStaff = staff.filter(
    (st) =>
      st.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      st.employeeId.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const filteredMaterials = studyMaterials.filter((m) => {
    const matchesCategory = selectedCategory === 'ALL' || m.category === selectedCategory;
    const matchesSearch =
      m.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
      m.subject.toLowerCase().includes(searchTerm.toLowerCase()) ||
      m.className.toLowerCase().includes(searchTerm.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  const handleDownloadFile = async (fileKey: string, fileName: string) => {
    try {
      const url = await fileUploadService.getDownloadUrl(fileKey);
      if (!url) {
        alert('Could not retrieve presigned download URL for file.');
        return;
      }
      const win = window.open(url, '_blank');
      if (!win) {
        window.location.href = url;
      }
    } catch (err: any) {
      alert(`Download failed: ${err.message}`);
    }
  };

  const handleDeleteMaterial = async (material: StudyMaterial) => {
    if (window.confirm(`Delete "${material.title}" permanently from Cloudflare R2?`)) {
      if (material.fileKey) {
        await fileUploadService.deleteFile(material.fileKey);
      }
      api.deleteStudyMaterial(material.id);
      setStudyMaterials(api.getStudyMaterials());
    }
  };

  const handleMaterialUploadComplete = (res: UploadResult) => {
    setUploadFormData((prev) => ({
      ...prev,
      fileKey: res.fileKey,
      originalFileName: res.originalFileName,
      fileSize: res.fileSize,
      contentType: res.contentType,
      title: prev.title || (res.originalFileName || 'Document').replace(/\.[^/.]+$/, ''),
    }));
  };

  const handleSaveMaterial = (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFormData.title || !uploadFormData.fileKey) {
      alert('Please upload a file to Cloudflare R2 and specify a title.');
      return;
    }

    const created = api.addStudyMaterial({
      title: uploadFormData.title,
      description: uploadFormData.description,
      className: uploadFormData.className,
      subject: uploadFormData.subject,
      category: uploadFormData.category,
      fileKey: uploadFormData.fileKey,
      originalFileName: uploadFormData.originalFileName,
      fileSize: uploadFormData.fileSize,
      contentType: uploadFormData.contentType,
      uploadedBy: 'Mrs. Sunita Verma',
    });

    fileUploadService.confirmFileAssociation(uploadFormData.fileKey, {
      type: 'STUDY_MATERIAL',
      id: created.id,
    });

    setStudyMaterials(api.getStudyMaterials());
    setIsUploadModalOpen(false);
    setUploadFormData({
      title: '',
      description: '',
      className: 'Class 10',
      subject: 'Mathematics',
      category: 'STUDY_MATERIAL',
      fileKey: '',
      originalFileName: '',
      fileSize: 0,
      contentType: 'application/pdf',
    });
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Institutional Documents & Digital Repository</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Official QR-verified credentials, report cards, and secure storage repository for study materials and circulars.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {activeDocType === 'R2_REPOSITORY' ? (
            <button
              onClick={() => setIsUploadModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold shadow-xs transition-colors"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload Document</span>
            </button>
          ) : (
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold shadow-xs transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Quick Print Sheet</span>
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-200 text-xs font-semibold text-slate-600 overflow-x-auto">
        <button
          onClick={() => setActiveDocType('STUDENT_ID')}
          className={`py-3 px-4 border-b-2 whitespace-nowrap transition-colors ${
            activeDocType === 'STUDENT_ID'
              ? 'border-blue-700 text-blue-900 font-bold'
              : 'border-transparent hover:text-slate-900'
          }`}
        >
          Student ID Cards (with QR)
        </button>
        <button
          onClick={() => setActiveDocType('STAFF_ID')}
          className={`py-3 px-4 border-b-2 whitespace-nowrap transition-colors ${
            activeDocType === 'STAFF_ID'
              ? 'border-blue-700 text-blue-900 font-bold'
              : 'border-transparent hover:text-slate-900'
          }`}
        >
          Staff & Faculty ID Cards
        </button>
        <button
          onClick={() => setActiveDocType('REPORT_CARDS')}
          className={`py-3 px-4 border-b-2 whitespace-nowrap transition-colors ${
            activeDocType === 'REPORT_CARDS'
              ? 'border-blue-700 text-blue-900 font-bold'
              : 'border-transparent hover:text-slate-900'
          }`}
        >
          CBSE Report Cards
        </button>
        <button
          onClick={() => setActiveDocType('TC_BONAFIDE')}
          className={`py-3 px-4 border-b-2 whitespace-nowrap transition-colors ${
            activeDocType === 'TC_BONAFIDE'
              ? 'border-blue-700 text-blue-900 font-bold'
              : 'border-transparent hover:text-slate-900'
          }`}
        >
          TC & Bonafide Certificates
        </button>
        <button
          onClick={() => setActiveDocType('R2_REPOSITORY')}
          className={`py-3 px-4 border-b-2 whitespace-nowrap transition-colors flex items-center gap-1.5 ${
            activeDocType === 'R2_REPOSITORY'
              ? 'border-blue-700 text-blue-900 font-bold'
              : 'border-transparent hover:text-slate-900'
          }`}
        >
          <Cloud className="w-3.5 h-3.5 text-blue-600" />
          <span>Institutional Digital Repository</span>
        </button>
      </div>

      {/* Search and Filters */}
      <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-3 w-full sm:w-auto flex-1">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            type="text"
            placeholder={
              activeDocType === 'R2_REPOSITORY'
                ? 'Search documents by title, subject, or class...'
                : 'Filter by name, roll number, or identifier...'
            }
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full focus:outline-hidden text-slate-800"
          />
        </div>

        {activeDocType === 'R2_REPOSITORY' && (
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <span className="text-slate-500 font-medium">Category:</span>
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-medium focus:ring-1 focus:ring-blue-600"
            >
              <option value="ALL">All Categories</option>
              <option value="STUDY_MATERIAL">Study Materials</option>
              <option value="SYLLABUS">Syllabus</option>
              <option value="CIRCULAR">Circulars & Notices</option>
              <option value="HOMEWORK">Homework Sheets</option>
            </select>
          </div>
        )}
      </div>

      {/* Tab: Student ID Cards */}
      {activeDocType === 'STUDENT_ID' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredStudents.map((st) => (
            <div
              key={st.id}
              className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs hover:border-blue-300 transition-all flex items-center justify-between"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-blue-900 text-white flex items-center justify-center font-bold text-sm">
                  {st.name.charAt(0)}
                </div>
                <div>
                  <h4 className="text-xs font-bold text-slate-900">{st.name}</h4>
                  <p className="text-[11px] text-slate-500">
                    {st.className}-{st.section} • Roll {st.rollNumber}
                  </p>
                  <p className="font-mono text-[10px] text-blue-900 font-semibold mt-0.5">
                    Adm No: {st.admissionNumber}
                  </p>
                </div>
              </div>

              <button
                onClick={() => setSelectedStudentForId(st)}
                className="p-2 text-blue-700 hover:bg-blue-50 rounded-lg transition-colors border border-blue-200"
                title="Print ID Card"
              >
                <QrCode className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Tab: Staff ID Cards */}
      {activeDocType === 'STAFF_ID' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredStaff.map((st) => (
            <div
              key={st.id}
              className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs hover:border-purple-300 transition-all flex items-center justify-between"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-purple-900 text-white flex items-center justify-center font-bold text-sm">
                  {st.name.charAt(0)}
                </div>
                <div>
                  <h4 className="text-xs font-bold text-slate-900">{st.name}</h4>
                  <p className="text-[11px] text-slate-500">{st.designation}</p>
                  <p className="font-mono text-[10px] text-purple-900 font-bold mt-0.5">
                    {st.employeeId}
                  </p>
                </div>
              </div>

              <button
                onClick={() => setSelectedStaffForId(st)}
                className="p-2 text-purple-700 hover:bg-purple-50 rounded-lg transition-colors border border-purple-200"
                title="Print Faculty Card"
              >
                <QrCode className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Tab: Report Cards */}
      {activeDocType === 'REPORT_CARDS' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
              <tr>
                <th className="p-3">Student Name</th>
                <th className="p-3">Class & Section</th>
                <th className="p-3">Admission No</th>
                <th className="p-3">Session</th>
                <th className="p-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredStudents.map((st) => (
                <tr key={st.id} className="hover:bg-slate-50">
                  <td className="p-3 font-bold text-slate-900">{st.name}</td>
                  <td className="p-3 text-slate-700">{st.className} - {st.section}</td>
                  <td className="p-3 font-mono text-blue-900">{st.admissionNumber}</td>
                  <td className="p-3 text-slate-600">{settings.currentAcademicSession}</td>
                  <td className="p-3 text-right">
                    <button
                      onClick={() => setSelectedStudentForReport(st)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-semibold text-xs transition-colors"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Print Marksheet</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Tab: TC & Bonafide Certificates */}
      {activeDocType === 'TC_BONAFIDE' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
              <tr>
                <th className="p-3">Student Name</th>
                <th className="p-3">Class</th>
                <th className="p-3">Admission No</th>
                <th className="p-3">Parent Name</th>
                <th className="p-3 text-right">Certificates</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredStudents.map((st) => (
                <tr key={st.id} className="hover:bg-slate-50">
                  <td className="p-3 font-bold text-slate-900">{st.name}</td>
                  <td className="p-3 text-slate-700">{st.className}-{st.section}</td>
                  <td className="p-3 font-mono text-blue-900">{st.admissionNumber}</td>
                  <td className="p-3 text-slate-700">{st.parentName}</td>
                  <td className="p-3 text-right space-x-2">
                    <button
                      onClick={() => setCertData({ student: st, type: 'TC' })}
                      className="px-2.5 py-1 rounded border border-slate-300 hover:bg-slate-100 font-semibold text-slate-700"
                    >
                      Issue TC
                    </button>
                    <button
                      onClick={() => setCertData({ student: st, type: 'BONAFIDE' })}
                      className="px-2.5 py-1 rounded border border-slate-300 hover:bg-slate-100 font-semibold text-slate-700"
                    >
                      Bonafide
                    </button>
                    <button
                      onClick={() => setCertData({ student: st, type: 'CHARACTER' })}
                      className="px-2.5 py-1 rounded border border-slate-300 hover:bg-slate-100 font-semibold text-slate-700"
                    >
                      Character
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Tab: Cloudflare R2 Digital Repository */}
      {activeDocType === 'R2_REPOSITORY' && (
        <div className="space-y-4">
          {/* Architecture info callout */}
          <div className="p-4 bg-orange-50/70 border border-orange-200 rounded-xl flex items-start gap-3">
            <div className="p-2 rounded-lg bg-orange-100 text-orange-700 mt-0.5">
              <Cloud className="w-4 h-4" />
            </div>
            <div className="text-xs">
              <h4 className="font-bold text-slate-900">
                Secure Cloud Document Vault & Digital Library
              </h4>
              <p className="text-slate-600 mt-0.5 leading-relaxed">
                All study materials, syllabus files, circulars, and student documents are stored in a secure cloud repository with high availability, encrypted transfers, and instant access across all devices.
              </p>
            </div>
          </div>

          {/* Documents Table */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            {filteredMaterials.length === 0 ? (
              <div className="p-12 text-center">
                <FolderOpen className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                <h4 className="text-sm font-bold text-slate-700">No documents found</h4>
                <p className="text-xs text-slate-500 mt-1">
                  Upload PDF guides, assignments, or circulars to the digital library.
                </p>
                <button
                  onClick={() => setIsUploadModalOpen(true)}
                  className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Upload First Document</span>
                </button>
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <tr>
                    <th className="p-3">Document Title & Details</th>
                    <th className="p-3">Category</th>
                    <th className="p-3">Class & Subject</th>
                    <th className="p-3">R2 File Key & Size</th>
                    <th className="p-3">Uploaded By</th>
                    <th className="p-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredMaterials.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50">
                      <td className="p-3">
                        <div className="flex items-start gap-2.5">
                          <div className="p-2 rounded-lg bg-blue-50 text-blue-700 border border-blue-100 shrink-0">
                            <FileText className="w-4 h-4" />
                          </div>
                          <div>
                            <span className="font-bold text-slate-900 block">{m.title}</span>
                            {m.description && (
                              <p className="text-[11px] text-slate-500 line-clamp-1 mt-0.5">
                                {m.description}
                              </p>
                            )}
                            <span className="text-[10px] text-slate-400 block font-mono mt-0.5">
                              {m.originalFileName}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="p-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            m.category === 'STUDY_MATERIAL'
                              ? 'bg-blue-100 text-blue-800'
                              : m.category === 'SYLLABUS'
                              ? 'bg-purple-100 text-purple-800'
                              : m.category === 'CIRCULAR'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {(m.category || '').replace('_', ' ')}
                        </span>
                      </td>
                      <td className="p-3 text-slate-700">
                        <span className="font-semibold block">{m.className}</span>
                        <span className="text-[11px] text-slate-500">{m.subject}</span>
                      </td>
                      <td className="p-3">
                        <span className="font-mono text-[10px] text-slate-600 block truncate max-w-[180px]" title={m.fileKey}>
                          {m.fileKey}
                        </span>
                        <span className="text-[10px] text-slate-400">
                          {(m.fileSize / 1024).toFixed(1)} KB • Direct R2
                        </span>
                      </td>
                      <td className="p-3 text-slate-600">
                        <span className="block font-medium">{m.uploadedBy}</span>
                        <span className="text-[10px] text-slate-400">{m.uploadedAt}</span>
                      </td>
                      <td className="p-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => handleDownloadFile(m.fileKey, m.originalFileName)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-blue-200 bg-blue-50/60 hover:bg-blue-100 text-blue-800 font-semibold text-xs transition-colors"
                            title="Download using secure presigned URL"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Download</span>
                          </button>
                          <button
                            onClick={() => handleDeleteMaterial(m)}
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                            title="Delete file from Cloudflare R2"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* Upload Modal for Study Materials */}
      {isUploadModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 shadow-2xl border border-slate-200 my-8">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-lg bg-blue-100 text-blue-800">
                  <Cloud className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Upload Institutional Document
                  </h3>
                  <p className="text-xs text-slate-500">
                    Upload study materials, syllabus guides, or circulars to the school library.
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsUploadModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveMaterial} className="space-y-4 pt-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Document Title <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. CBSE Class 10 Physics Ray Diagrams Guide"
                  value={uploadFormData.title}
                  onChange={(e) =>
                    setUploadFormData({ ...uploadFormData, title: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden font-medium"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Category</label>
                  <select
                    value={uploadFormData.category}
                    onChange={(e) =>
                      setUploadFormData({
                        ...uploadFormData,
                        category: e.target.value as any,
                      })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600"
                  >
                    <option value="STUDY_MATERIAL">Study Material</option>
                    <option value="SYLLABUS">Syllabus</option>
                    <option value="CIRCULAR">Circular</option>
                    <option value="HOMEWORK">Homework</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Applicable Class</label>
                  <select
                    value={uploadFormData.className}
                    onChange={(e) =>
                      setUploadFormData({ ...uploadFormData, className: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600"
                  >
                    {api.getClasses().map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Subject</label>
                  <select
                    value={uploadFormData.subject}
                    onChange={(e) =>
                      setUploadFormData({ ...uploadFormData, subject: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600"
                  >
                    {api.getSubjects().map((s) => (
                      <option key={s.id} value={s.name}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Description (Optional)</label>
                <textarea
                  rows={2}
                  placeholder="Summary of contents or instructions for students..."
                  value={uploadFormData.description}
                  onChange={(e) =>
                    setUploadFormData({ ...uploadFormData, description: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden"
                />
              </div>

              {/* R2 Direct Upload Drag-and-drop Component */}
              <div className="pt-2">
                <label className="block font-semibold text-slate-700 mb-1.5">
                  Select File for Upload <span className="text-red-500">*</span>
                </label>
                <FileUploadComponent
                  uploadType={
                    uploadFormData.category === 'HOMEWORK'
                      ? 'homework'
                      : 'study-material'
                  }
                  currentFileKey={uploadFormData.fileKey}
                  onUploadComplete={handleMaterialUploadComplete}
                  onRemove={() =>
                    setUploadFormData((prev) => ({
                      ...prev,
                      fileKey: '',
                      originalFileName: '',
                      fileSize: 0,
                    }))
                  }
                  label="Drop document here or click to browse"
                  hint="PDF, DOCX, XLSX, or Images up to 25MB supported."
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsUploadModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!uploadFormData.fileKey}
                  className={`px-5 py-2 rounded-lg text-white text-xs font-semibold shadow-xs ${
                    uploadFormData.fileKey
                      ? 'bg-blue-700 hover:bg-blue-800'
                      : 'bg-slate-300 cursor-not-allowed'
                  }`}
                >
                  Save to Repository
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modals */}
      {selectedStudentForId && (
        <PrintableIdCardModal
          student={selectedStudentForId}
          isOpen={true}
          onClose={() => setSelectedStudentForId(null)}
          settings={settings}
        />
      )}

      {selectedStaffForId && (
        <PrintableIdCardModal
          staff={selectedStaffForId}
          isOpen={true}
          onClose={() => setSelectedStaffForId(null)}
          settings={settings}
        />
      )}

      {selectedStudentForReport && (
        <PrintableReportCardModal
          student={selectedStudentForReport}
          isOpen={true}
          onClose={() => setSelectedStudentForReport(null)}
          settings={settings}
        />
      )}

      {certData && (
        <PrintableCertificateModal
          student={certData.student}
          certType={certData.type}
          isOpen={true}
          onClose={() => setCertData(null)}
          settings={settings}
        />
      )}
    </div>
  );
};
