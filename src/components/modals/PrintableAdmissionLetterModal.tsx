import React, { useRef, useState, useEffect } from 'react';
import {
  Printer,
  X,
  Download,
  School,
  Building2,
  CheckCircle2,
  CreditCard,
  QrCode,
  ShieldCheck,
  Calendar,
  Landmark,
} from 'lucide-react';
import QRCode from 'qrcode';
import { Student, SchoolSettings, StudentFeeProfileData } from '../../types';
import { getSchoolLogoSrc, handleLogoError } from '../../constants/schoolLogo';
import { api } from '../../services/api';
import { fileUploadService } from '../../services/fileUploadService';
import { safePrint } from '../../utils/printUtils';
import { downloadAdmissionLetterPdf } from '../../utils/admissionLetterPdf';

interface PrintableAdmissionLetterModalProps {
  isOpen: boolean;
  onClose: () => void;
  student: Student;
  settings?: SchoolSettings;
}

export const PrintableAdmissionLetterModal: React.FC<PrintableAdmissionLetterModalProps> = ({
  isOpen,
  onClose,
  student,
  settings: propSettings,
}) => {
  const settings = propSettings || api.getSettings();
  const printAreaRef = useRef<HTMLDivElement>(null);
  const [generatedUpiQr, setGeneratedUpiQr] = useState<string>('');
  const [printNotice, setPrintNotice] = useState<string | null>(null);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState<boolean>(false);

  // Isolate print view completely when modal is open
  useEffect(() => {
    if (isOpen) {
      document.body.classList.add('admission-letter-modal-active');
    } else {
      document.body.classList.remove('admission-letter-modal-active');
    }
    return () => {
      document.body.classList.remove('admission-letter-modal-active');
    };
  }, [isOpen]);

  const payment = settings.paymentOptions || {
    accountHolderName: 'RESIDENTIAL PDS PUBLIC SCHOOL',
    bankName: 'State Bank of India (SBI)',
    accountNumber: '38947291054',
    ifsc: 'SBIN0002124',
    branch: 'Sheohar Main Branch, Collectorate Road, Sheohar',
    upiId: 'residentialpdspublicschool@sbi',
    instructions: 'Please mention Student Admission Number in the payment narration. Send payment receipt or UTR screenshot on WhatsApp 9507595491.',
  };

  // Generate dynamic QR code if upiQrCode image isn't explicitly uploaded
  useEffect(() => {
    if (!isOpen || !student) return;
    if (payment.upiQrCode) {
      setGeneratedUpiQr(payment.upiQrCode);
    } else if (payment.upiId) {
      const schoolName = settings.schoolName || 'Residential PDS Public School';
      const upiUrl = `upi://pay?pa=${payment.upiId}&pn=${encodeURIComponent(schoolName)}&cu=INR&tn=Admission%20Fee%20${student.admissionNumber || ''}`;
      QRCode.toDataURL(upiUrl, { width: 180, margin: 1 })
        .then((url) => setGeneratedUpiQr(url))
        .catch(() => setGeneratedUpiQr(''));
    }
  }, [isOpen, payment.upiId, payment.upiQrCode, settings.schoolName, student?.admissionNumber]);

  if (!isOpen || !student) return null;

  // Retrieve fee profile from student record or synthesize from effective class config
  const feeProfile: StudentFeeProfileData = student.feeProfile || (() => {
    const cfg = api.getEffectiveFeeConfig(student.classId, student.section, student.academicSession, student.category);
    const admFee = Number(cfg?.admissionFee ?? 5000);
    const monthlySchool = Number(cfg?.monthlySchoolFee ?? 1800);
    const tuition = Number(cfg?.monthlyTuitionFee ?? 0);
    const exam = Number(cfg?.examFee ?? 1000);
    const comp = Number(cfg?.computerFee ?? 250);
    const sports = Number(cfg?.sportsFee ?? 150);
    const uniform = Number(cfg?.dressCodeFee ?? 2200);
    const books = Number(cfg?.booksFee ?? 1500);
    const idCard = Number(cfg?.idCardFee ?? 200);
    const medical = Number(cfg?.medicalFee ?? 100);
    const transport = student.transportRequired ? Number(student.transportMonthlyFee || 800) : 0;
    const hostel = student.hostelRequired ? Number(student.hostelMonthlyFee || cfg?.hostelFee || 5500) : 0;
    const mess = student.hostelRequired ? Number(student.messMonthlyFee || cfg?.messFee || 3000) : 0;

    const heads = [
      { head: 'Admission Fee', category: 'ONE_TIME' as const, frequency: 'One Time' as const, amount: admFee, selected: true },
      { head: 'School Fee', category: 'MONTHLY' as const, frequency: 'Monthly' as const, amount: monthlySchool, selected: true },
      ...(tuition > 0 ? [{ head: 'Tuition Fee', category: 'MONTHLY' as const, frequency: 'Monthly' as const, amount: tuition, selected: true }] : []),
      { head: 'Exam Fee', category: 'EXAMINATION' as const, frequency: 'Yearly' as const, amount: exam, selected: true },
      { head: 'Computer / Smart Class', category: 'MONTHLY' as const, frequency: 'Monthly' as const, amount: comp, selected: true },
      { head: 'Sports Fee', category: 'YEARLY' as const, frequency: 'Yearly' as const, amount: sports, selected: true },
      { head: 'Uniform / Dress Code', category: 'ONE_TIME' as const, frequency: 'One Time' as const, amount: uniform, selected: true },
      { head: 'Books & Stationery', category: 'ONE_TIME' as const, frequency: 'One Time' as const, amount: books, selected: true },
      { head: 'ID Card Fee', category: 'ONE_TIME' as const, frequency: 'One Time' as const, amount: idCard, selected: true },
      { head: 'Medical / Health Care', category: 'YEARLY' as const, frequency: 'Yearly' as const, amount: medical, selected: true },
      ...(student.transportRequired ? [{ head: 'Transport Fee', category: 'FACILITY' as const, frequency: 'Monthly' as const, amount: transport, selected: true }] : []),
      ...(student.hostelRequired ? [
        { head: 'Hostel Residency Fee', category: 'FACILITY' as const, frequency: 'Monthly' as const, amount: hostel, selected: true },
        { head: 'Hostel Mess Fee', category: 'FACILITY' as const, frequency: 'Monthly' as const, amount: mess, selected: true },
      ] : []),
    ];

    const oneTime = admFee + uniform + books + idCard;
    const monthly = monthlySchool + tuition + comp + transport + hostel + mess;
    const yearly = exam + sports + medical;

    return {
      className: student.className,
      section: student.section,
      academicSession: student.academicSession,
      feeHeads: heads,
      totalOneTimeFee: oneTime,
      totalMonthlyFee: monthly,
      totalYearlyFee: yearly,
      monthlyPayableAmount: monthly,
      totalApplicableFee: oneTime + monthly * 12 + yearly,
    };
  })();

  const activeHeads = feeProfile.feeHeads.filter((h) => h.selected);
  const oneTimeHeads = activeHeads.filter((h) => h.category === 'ONE_TIME' || h.frequency === 'One Time');
  const monthlyHeads = activeHeads.filter(
    (h) => h.category === 'MONTHLY' || h.frequency === 'Monthly'
  );
  const yearlyHeads = activeHeads.filter(
    (h) => !oneTimeHeads.includes(h) && !monthlyHeads.includes(h)
  );

  const handleDownloadPdf = async () => {
    setIsGeneratingPdf(true);
    try {
      await downloadAdmissionLetterPdf({
        student,
        settings,
        feeProfile,
        upiQrCodeDataUrl: generatedUpiQr,
      });
    } catch (err) {
      console.error('Error generating admission letter PDF:', err);
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handlePrint = () => {
    const executed = safePrint(() => {
      setPrintNotice('Direct browser print was blocked or suppressed by the iframe sandbox. Click "Download PDF" for the official, ultra-sharp vector document.');
      handleDownloadPdf();
    });
    if (executed) {
      setPrintNotice(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-300 w-full max-w-4xl overflow-hidden flex flex-col max-h-[96vh]">
        {/* Top Action Header (Hidden during print) */}
        <div className="p-4 bg-slate-900 text-white flex items-center justify-between print:hidden">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-blue-600 rounded-lg">
              <School className="w-5 h-5 text-white" />
            </div>
            <div>
              <h3 className="text-sm font-bold tracking-tight">Official Student Admission Letter</h3>
              <p className="text-[11px] text-slate-300">
                Candidate: <strong className="text-white">{student.name}</strong> • Admission No: <strong className="font-mono text-amber-300">{student.admissionNumber}</strong>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-md shadow-blue-600/20 transition-all cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Print Admission Letter</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={isGeneratingPdf}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold shadow-md shadow-emerald-600/20 transition-all cursor-pointer"
              title="Download ultra-sharp multi-page vector PDF"
            >
              <Download className="w-4 h-4" />
              <span>{isGeneratingPdf ? 'Generating PDF...' : 'Download PDF'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Sandboxed Print Notice Banner */}
        {printNotice && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 py-2.5 text-xs text-amber-800 flex items-center justify-between gap-3 animate-fadeIn print:hidden">
            <div className="flex items-center gap-2">
              <span className="font-bold">ℹ️ Note:</span>
              <span>{printNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => setPrintNotice(null)}
              className="text-amber-600 hover:text-amber-900 font-bold text-xs p-1"
            >
              ✕
            </button>
          </div>
        )}

        {/* Printable Paper Canvas Area (A4 Layout) */}
        <div className="overflow-y-auto p-6 sm:p-8 bg-slate-100/50 print:bg-white print:p-0 print:overflow-visible">
          <div
            id="printable-admission-letter-container"
            ref={printAreaRef}
            className="bg-white text-slate-900 p-8 sm:p-10 max-w-[210mm] mx-auto shadow-lg print:shadow-none border border-slate-200 print:border-none rounded-xl print:rounded-none font-sans"
            style={{ minHeight: '297mm' }}
          >
            {/* School Master Header */}
            <div className="flex items-center gap-5 pb-5 border-b-2 border-slate-900">
              {getSchoolLogoSrc(settings.schoolLogo) ? (
                <img
                  src={getSchoolLogoSrc(settings.schoolLogo)}
                  alt="School Emblem"
                  className="w-20 h-20 object-contain shrink-0"
                  onError={handleLogoError}
                />
              ) : (
                <div className="w-20 h-20 rounded-xl bg-blue-900 text-amber-300 flex items-center justify-center shrink-0">
                  <School className="w-10 h-10 text-amber-400" />
                </div>
              )}

              <div className="flex-1 text-center">
                <h1 className="text-2xl font-black uppercase tracking-tight text-slate-950 font-serif">
                  {settings.schoolName || 'RESIDENTIAL PDS PUBLIC SCHOOL'}
                </h1>
                <p className="text-xs text-slate-700 font-semibold mt-0.5">
                  Affiliated to {settings.affiliatedBoard || 'BSEB'} (CBSE Pattern of Education) • Affiliation Code:{' '}
                  {settings.affiliationCode || settings.affiliationNumber || '10030206405'} • School Code: {settings.schoolCode || 'PDS-SHR-6405'}
                </p>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  {settings.schoolAddress || 'BRC Near Shahpur Road, Sheohar, Bihar - 843329'}
                </p>
                <p className="text-[10px] text-slate-500 font-mono mt-0.5">
                  Phone: {(settings.headerContacts && settings.headerContacts.join(', ')) || settings.contactNumber || '9507595491, 8271676713'} • Email:{' '}
                  {settings.email || 'residentialpdspublicschool@gmail.com'} • Web: {settings.website || 'https://residentialpdspublicschool.com'}
                </p>
              </div>
            </div>

            {/* Letter Title Banner */}
            <div className="text-center py-2.5 bg-slate-900 text-white my-4 rounded-lg">
              <h2 className="text-sm font-black uppercase tracking-widest text-amber-300">
                OFFICIAL ADMISSION CONFIRMATION LETTER & FEE DOSSIER
              </h2>
              <span className="text-[10px] text-slate-300 font-medium">
                Academic Session: {student.academicSession} • Ref No: PDS/ADM/{student.admissionNumber}
              </span>
            </div>

            {/* Formal Greeting */}
            <div className="text-xs text-slate-700 leading-relaxed mb-4">
              <p>
                To,
                <br />
                <strong>Parent / Guardian of {student.name}</strong>,
                <br />
                {student.address}, {student.city}, {student.state} - {student.pincode}
              </p>
              <p className="mt-2 text-justify">
                We take immense pleasure in confirming the admission of your ward,{' '}
                <strong className="text-slate-950 uppercase">{student.name}</strong>, into{' '}
                <strong className="text-slate-950 font-bold">{student.className} (Section {student.section})</strong> for the Academic Session{' '}
                <strong className="text-slate-950 font-bold">{student.academicSession}</strong>. Your ward has been assigned permanent institutional
                admission credentials. Below are the verified candidate records, applicable class fee blueprint, and authorized payment channels.
              </p>
            </div>

            {/* Candidate & Enrolment Particulars Table */}
            <div className="admission-letter-section mb-5 break-inside-avoid print:break-inside-avoid">
              <div className="bg-slate-100 px-3 py-1.5 rounded-t-md border-t border-x border-slate-300 font-bold text-[11px] text-slate-900 uppercase flex items-center justify-between">
                <span>Section A: Candidate Enrolment Particulars</span>
                <span className="text-[10px] text-slate-500 font-medium">Institutional Record</span>
              </div>
              <div className="flex border border-slate-300">
                <table className="flex-1 text-xs border-collapse">
                  <tbody>
                    <tr className="border-b border-slate-200">
                      <td className="p-2 font-bold bg-slate-50 w-1/4 border-r border-slate-300">Official Admission No.</td>
                      <td className="p-2 font-mono font-black text-blue-900 text-sm">{student.admissionNumber}</td>
                      <td className="p-2 font-bold bg-slate-50 w-1/4 border-r border-slate-300 border-l">Registration Code</td>
                      <td className="p-2 font-mono font-bold text-slate-900">{student.registrationNumber}</td>
                    </tr>
                    <tr className="border-b border-slate-200">
                      <td className="p-2 font-bold bg-slate-50 border-r border-slate-300">Candidate Full Name</td>
                      <td className="p-2 font-bold uppercase text-slate-950">{student.name}</td>
                      <td className="p-2 font-bold bg-slate-50 border-r border-slate-300 border-l">Class & Section</td>
                      <td className="p-2 font-bold">{student.className} — Section {student.section} (Roll #{student.rollNumber})</td>
                    </tr>
                    <tr className="border-b border-slate-200">
                      <td className="p-2 font-bold bg-slate-50 border-r border-slate-300">Date of Birth & Gender</td>
                      <td className="p-2">{student.dob} • {student.gender}</td>
                      <td className="p-2 font-bold bg-slate-50 border-r border-slate-300 border-l">Social Category & Blood</td>
                      <td className="p-2">{student.category || 'GENERAL'} • {student.bloodGroup || 'B+'}</td>
                    </tr>
                    <tr className="border-b border-slate-200">
                      <td className="p-2 font-bold bg-slate-50 border-r border-slate-300">Father / Guardian</td>
                      <td className="p-2">{student.fatherName || student.parentName} ({student.fatherOccupation || student.parentOccupation || 'Business'})</td>
                      <td className="p-2 font-bold bg-slate-50 border-r border-slate-300 border-l">Mother's Name</td>
                      <td className="p-2">{student.motherName || 'N/A'} ({student.motherOccupation || 'Homemaker'})</td>
                    </tr>
                    <tr className="border-b border-slate-200">
                      <td className="p-2 font-bold bg-slate-50 border-r border-slate-300">Registered Mobile</td>
                      <td className="p-2 font-mono font-bold">{student.parentPhone || student.fatherMobile || student.mobile}</td>
                      <td className="p-2 font-bold bg-slate-50 border-r border-slate-300 border-l">Date of Admission</td>
                      <td className="p-2 font-bold">{student.admissionDate}</td>
                    </tr>
                    <tr>
                      <td className="p-2 font-bold bg-slate-50 border-r border-slate-300">Transport & Boarding</td>
                      <td colSpan={3} className="p-2">
                        {student.transportRequired
                          ? `School Bus: Route ${student.transportRouteId} (${student.transportStopName})`
                          : 'Day Scholar (No Bus)'}{' '}
                        •{' '}
                        {student.hostelRequired
                          ? `Hostel Residency: ${student.hostelName} (Room ${student.hostelRoomId}, Bed ${student.hostelBedNumber})`
                          : 'Resides at Home'}
                      </td>
                    </tr>
                  </tbody>
                </table>
                {(student.photo || student.photoFileKey) && (
                  <div className="w-28 border-l border-slate-300 bg-slate-50 p-2 flex flex-col items-center justify-center text-center shrink-0">
                    <img
                      src={fileUploadService.getFileUrl(student.photo || student.photoFileKey)}
                      alt={student.name}
                      className="w-24 h-28 object-cover rounded border border-slate-300 shadow-2xs bg-white"
                    />
                    <span className="text-[8px] text-slate-500 font-semibold uppercase mt-1">Candidate Photo</span>
                  </div>
                )}
              </div>
            </div>

            {/* Applicable Fee Structure & Schedule Table */}
            <div className="admission-letter-section mb-5 break-inside-avoid print:break-inside-avoid">
              <div className="bg-slate-100 px-3 py-1.5 rounded-t-md border-t border-x border-slate-300 font-bold text-[11px] text-slate-900 uppercase flex items-center justify-between">
                <span>Section B: Applicable Fee Structure & Payment Breakdown</span>
                <span className="text-[10px] text-slate-500 font-medium lowercase">session {student.academicSession}</span>
              </div>
              <table className="w-full text-xs border-collapse border border-slate-300">
                <thead className="bg-slate-50 text-slate-700 font-bold uppercase text-[9px]">
                  <tr className="border-b border-slate-300">
                    <th className="p-2 text-left border-r border-slate-300 w-12 text-center">S.No.</th>
                    <th className="p-2 text-left border-r border-slate-300">Fee Head / Description</th>
                    <th className="p-2 text-left border-r border-slate-300 w-28">Category</th>
                    <th className="p-2 text-left border-r border-slate-300 w-24">Billing Schedule</th>
                    <th className="p-2 text-right w-28">Amount (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {/* One-Time Heads */}
                  {oneTimeHeads.length > 0 && (
                    <>
                      <tr className="bg-blue-50/60 font-bold text-blue-900">
                        <td colSpan={5} className="p-1.5 px-3 uppercase text-[10px]">
                          1. One-Time Onboarding & Admission Charges (Payable at Admission)
                        </td>
                      </tr>
                      {oneTimeHeads.map((h, i) => (
                        <tr key={h.head}>
                          <td className="p-2 text-center border-r border-slate-300 font-mono text-slate-500">{i + 1}</td>
                          <td className="p-2 font-medium border-r border-slate-300">{h.head}</td>
                          <td className="p-2 border-r border-slate-300 text-slate-600">{h.category}</td>
                          <td className="p-2 border-r border-slate-300 text-slate-600">{h.frequency}</td>
                          <td className="p-2 text-right font-mono font-bold">₹{h.amount.toLocaleString('en-IN')}</td>
                        </tr>
                      ))}
                    </>
                  )}

                  {/* Monthly Heads */}
                  {monthlyHeads.length > 0 && (
                    <>
                      <tr className="bg-emerald-50/60 font-bold text-emerald-900">
                        <td colSpan={5} className="p-1.5 px-3 uppercase text-[10px]">
                          2. Monthly Recurring Tuition & Facility Charges (Payable Monthly by 10th)
                        </td>
                      </tr>
                      {monthlyHeads.map((h, i) => (
                        <tr key={h.head}>
                          <td className="p-2 text-center border-r border-slate-300 font-mono text-slate-500">{i + 1}</td>
                          <td className="p-2 font-medium border-r border-slate-300">{h.head}</td>
                          <td className="p-2 border-r border-slate-300 text-slate-600">{h.category}</td>
                          <td className="p-2 border-r border-slate-300 text-slate-600">{h.frequency}</td>
                          <td className="p-2 text-right font-mono font-bold">₹{h.amount.toLocaleString('en-IN')}</td>
                        </tr>
                      ))}
                    </>
                  )}

                  {/* Yearly Heads */}
                  {yearlyHeads.length > 0 && (
                    <>
                      <tr className="bg-purple-50/60 font-bold text-purple-900">
                        <td colSpan={5} className="p-1.5 px-3 uppercase text-[10px]">
                          3. Annual / Examination & Assessment Charges (Periodic Dues)
                        </td>
                      </tr>
                      {yearlyHeads.map((h, i) => (
                        <tr key={h.head}>
                          <td className="p-2 text-center border-r border-slate-300 font-mono text-slate-500">{i + 1}</td>
                          <td className="p-2 font-medium border-r border-slate-300">{h.head}</td>
                          <td className="p-2 border-r border-slate-300 text-slate-600">{h.category}</td>
                          <td className="p-2 border-r border-slate-300 text-slate-600">{h.frequency}</td>
                          <td className="p-2 text-right font-mono font-bold">₹{h.amount.toLocaleString('en-IN')}</td>
                        </tr>
                      ))}
                    </>
                  )}
                </tbody>
                {/* Summary Totals Footer */}
                <tfoot className="bg-slate-100 font-bold border-t-2 border-slate-800 text-xs">
                  <tr className="border-b border-slate-300">
                    <td colSpan={4} className="p-2 text-right border-r border-slate-300 uppercase">
                      One-Time Admission Dues:
                    </td>
                    <td className="p-2 text-right font-mono text-blue-900 font-black">
                      ₹{feeProfile.totalOneTimeFee.toLocaleString('en-IN')}
                    </td>
                  </tr>
                  <tr className="border-b border-slate-300 bg-emerald-50">
                    <td colSpan={4} className="p-2 text-right border-r border-slate-300 uppercase text-emerald-900">
                      Regular Monthly Payable Amount:
                    </td>
                    <td className="p-2 text-right font-mono text-emerald-800 font-black text-sm">
                      ₹{feeProfile.monthlyPayableAmount.toLocaleString('en-IN')} / mo
                    </td>
                  </tr>
                  <tr className="bg-slate-200">
                    <td colSpan={4} className="p-2 text-right border-r border-slate-300 uppercase font-black">
                      Total Applicable Annual Commitment:
                    </td>
                    <td className="p-2 text-right font-mono text-slate-950 font-black text-sm">
                      ₹{feeProfile.totalApplicableFee.toLocaleString('en-IN')}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Section C: Official School Payment Channels (Bank Details + UPI Details) */}
            <div className="admission-letter-section mb-5 border border-slate-300 rounded-lg overflow-hidden break-inside-avoid print:break-inside-avoid">
              <div className="bg-slate-900 text-white px-3 py-1.5 font-bold text-[11px] uppercase flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <CreditCard className="w-3.5 h-3.5 text-amber-300" />
                  Section C: Institutional Fee Payment Details & Remittance Channels
                </span>
                <span className="text-[10px] text-amber-300 font-medium">Auto-Fetched from School Settings</span>
              </div>

              <div className="p-4 bg-slate-50/70 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                {/* Bank Account Details Box */}
                <div className="md:col-span-2 space-y-2 bg-white p-3.5 rounded-lg border border-slate-300">
                  <div className="flex items-center gap-1.5 pb-1.5 border-b border-slate-200 font-bold text-slate-900 uppercase text-[11px]">
                    <Landmark className="w-4 h-4 text-blue-700" />
                    <span>Bank Transfer (NEFT / RTGS / IMPS)</span>
                  </div>

                  <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11px]">
                    <div>
                      <span className="text-slate-500 block">Account Holder:</span>
                      <strong className="text-slate-950 font-bold uppercase">{payment.accountHolderName}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Bank Name:</span>
                      <strong className="text-slate-950 font-bold">{payment.bankName}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Account Number:</span>
                      <strong className="font-mono text-sm text-blue-900 font-black">{payment.accountNumber}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block">IFSC Code:</span>
                      <strong className="font-mono text-sm text-slate-950 font-black">{payment.ifsc}</strong>
                    </div>
                    <div className="col-span-2">
                      <span className="text-slate-500 block">Branch Name:</span>
                      <strong className="text-slate-800">{payment.branch || 'Sheohar Main Branch'}</strong>
                    </div>
                  </div>

                  {payment.instructions && (
                    <div className="mt-2 pt-2 border-t border-slate-100 text-[10px] text-slate-600 italic">
                      Note: {payment.instructions}
                    </div>
                  )}
                </div>

                {/* UPI QR Code Box */}
                <div className="bg-white p-3.5 rounded-lg border border-slate-300 flex flex-col items-center justify-center text-center">
                  <span className="font-bold text-[11px] text-slate-900 uppercase block mb-1">
                    Instant UPI Scan & Pay
                  </span>

                  {generatedUpiQr ? (
                    <img
                      src={generatedUpiQr}
                      alt="UPI QR Code"
                      className="w-28 h-28 object-contain border border-slate-200 rounded p-1 bg-white shadow-2xs"
                    />
                  ) : (
                    <div className="w-28 h-28 border border-dashed border-slate-300 rounded flex items-center justify-center bg-slate-50">
                      <QrCode className="w-12 h-12 text-slate-400" />
                    </div>
                  )}

                  <div className="mt-2 font-mono text-[11px] font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 truncate max-w-full">
                    {payment.upiId}
                  </div>
                  <span className="text-[9px] text-slate-500 mt-1">
                    Google Pay • PhonePe • Paytm • BHIM
                  </span>
                </div>
              </div>
            </div>

            {/* Section D: Portal Access & Mandatory Directives */}
            <div className="admission-letter-section mb-5 border border-slate-300 rounded-lg p-3 bg-slate-50 break-inside-avoid print:break-inside-avoid">
              <div className="font-bold text-[10px] uppercase text-slate-900 pb-1.5 border-b border-slate-200 mb-2 flex items-center justify-between">
                <span>Section D: Institutional ERP Portal Access & Directives</span>
                <span className="text-[9px] text-slate-500 font-mono">Confidential Credentials</span>
              </div>
              <div className="grid grid-cols-2 gap-4 text-xs mb-3">
                <div className="bg-white p-2.5 rounded border border-slate-200">
                  <span className="font-bold text-slate-900 block text-[11px] uppercase">
                    Student Portal Access:
                  </span>
                  <span className="text-slate-600 block text-[10px] mt-0.5">
                    User ID: <strong className="font-mono text-blue-900">{student.admissionNumber}</strong> | Password:{' '}
                    <strong className="font-mono text-slate-800">{student.dob}</strong> (DOB)
                  </span>
                </div>
                <div className="bg-white p-2.5 rounded border border-slate-200">
                  <span className="font-bold text-slate-900 block text-[11px] uppercase">
                    Parent Portal Access:
                  </span>
                  <span className="text-slate-600 block text-[10px] mt-0.5">
                    User ID: <strong className="font-mono text-purple-900">{student.parentPhone || student.fatherMobile || 'Registered Mobile'}</strong> | Password:{' '}
                    <strong className="font-mono text-slate-800">PDS123</strong>
                  </span>
                </div>
              </div>
              <div className="text-[9.5px] text-slate-600 space-y-1 bg-white p-2.5 rounded border border-slate-200">
                <p className="font-bold text-slate-800 uppercase text-[9px]">Mandatory Institutional Directives & Terms:</p>
                <p>1. <strong>Monthly Fee Remittance:</strong> Regular tuition & facility dues must be remitted by the 10th of every calendar month.</p>
                <p>2. <strong>Admission Verification:</strong> Enrolment is provisional and confirmed upon physical verification of original Transfer Certificate (TC), birth certificate, and previous academic records.</p>
                <p>3. <strong>Attendance Discipline:</strong> Minimum 75% biometric/digital attendance is mandatory for academic term evaluation and board compliance.</p>
                <p>4. <strong>Facility Opt-out Policy:</strong> Transport or hostel facility changes require minimum 30 days prior written notice.</p>
              </div>
            </div>

            {/* Section E: Signatures & Seal */}
            <div className="admission-letter-section pt-6 grid grid-cols-3 gap-6 text-center text-xs break-inside-avoid print:break-inside-avoid">
              <div>
                <div className="border-t border-slate-500 pt-1 font-bold text-slate-900">
                  Parent / Guardian Signature
                </div>
                <span className="text-[10px] text-slate-500">I accept institutional rules & fee schedule</span>
              </div>

              <div>
                <div className="border-t border-slate-500 pt-1 font-bold text-slate-900">
                  Accounts & Admission Incharge
                </div>
                <span className="text-[10px] text-slate-500">Fees Desk Verification</span>
              </div>

              <div className="flex flex-col items-center">
                {settings.principalSignature ? (
                  <img
                    src={getSchoolLogoSrc(settings.principalSignature)}
                    alt="Principal Signature"
                    className="h-10 object-contain mb-1"
                  />
                ) : (
                  <div className="h-10" />
                )}
                <div className="w-full border-t border-slate-500 pt-1 font-bold text-slate-900">
                  {settings.principalName || 'Principal / Head of Institution'}
                </div>
                <span className="text-[10px] text-slate-500">{settings.schoolName || 'Residential PDS Public School'}</span>
              </div>
            </div>

            {/* Document Verification & System Generation Footer */}
            <div className="admission-letter-section mt-6 pt-3 border-t border-slate-300 flex items-center justify-between text-[9px] text-slate-500 break-inside-avoid print:break-inside-avoid">
              <span>Official Institutional Document • Generated on {new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })} • Residential PDS Public School</span>
              <span className="font-mono">Ref: PDS/ADM/{student.admissionNumber}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
