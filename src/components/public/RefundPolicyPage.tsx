import React, { useEffect } from 'react';
import {
  Receipt,
  ArrowLeft,
  ShieldCheck,
  FileText,
  Clock,
  HelpCircle,
  Phone,
  Mail,
  MapPin,
  GraduationCap,
  Building,
  Bus,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { SchoolSettings } from '../../types';
import { getSchoolLogoSrc, handleLogoError } from '../../constants/schoolLogo';
import { navigate } from '../../services/routerService';

interface RefundPolicyPageProps {
  settings: SchoolSettings;
  onBackToHome?: () => void;
  onGoToLogin?: () => void;
}

export const RefundPolicyPage: React.FC<RefundPolicyPageProps> = ({
  settings,
  onBackToHome,
  onGoToLogin,
}) => {
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    document.title = 'Refund & Fee Cancellation Policy | RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR';
  }, []);

  const schoolName = 'RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR';
  const address = settings?.schoolAddress || 'BRC Near Shahpur Road, Sheohar, Bihar - 843329';
  const email = settings?.email || 'residentialpdspublicschool@gmail.com';
  const helpline = settings?.helplineNumber || '06222796505';
  const affiliationCode = settings?.affiliationCode || settings?.affiliationNumber || '10030206405';
  const primaryPhones = ['9507595491', '8271676713', '9939115492'];

  const handleHomeClick = () => {
    if (onBackToHome) {
      onBackToHome();
    } else {
      navigate('/');
    }
  };

  const handleLoginClick = () => {
    if (onGoToLogin) {
      onGoToLogin();
    } else {
      navigate('/login');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 font-sans flex flex-col justify-between">
      {/* Top Header */}
      <header className="sticky top-0 z-40 bg-white border-b border-slate-200 shadow-2xs">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleHomeClick}
              className="p-2 rounded-xl text-slate-600 hover:text-blue-900 hover:bg-slate-100 transition-colors cursor-pointer flex items-center gap-1.5 text-xs font-bold focus-visible:ring-2 focus-visible:ring-blue-600"
              aria-label="Return to school homepage"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden sm:inline">Back to Home</span>
            </button>
            <div className="h-6 w-px bg-slate-200 hidden sm:block" />
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 p-1 flex items-center justify-center shrink-0">
                {getSchoolLogoSrc(settings?.schoolLogo) ? (
                  <img
                    src={getSchoolLogoSrc(settings?.schoolLogo)}
                    alt={`${schoolName} logo`}
                    className="w-full h-full object-contain"
                    referrerPolicy="no-referrer"
                    onError={handleLogoError}
                  />
                ) : (
                  <GraduationCap className="w-6 h-6 text-blue-900" />
                )}
              </div>
              <div>
                <h1 className="text-xs sm:text-sm font-black text-slate-900 leading-tight uppercase">
                  {schoolName}
                </h1>
                <p className="text-[11px] text-blue-700 font-semibold">Institutional Fee & Refund Policy</p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleLoginClick}
              className="px-3.5 py-1.5 rounded-xl bg-blue-900 hover:bg-blue-800 text-white text-xs font-bold transition-colors cursor-pointer shadow-2xs focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              Portal Login
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-10 sm:py-14 w-full">
        {/* Policy Hero Header */}
        <div className="bg-white rounded-3xl p-6 sm:p-10 border border-slate-200 shadow-xs mb-8">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-50 text-blue-900 border border-blue-200 text-xs font-bold uppercase tracking-wider mb-4">
            <Receipt className="w-4 h-4 text-blue-700" />
            <span>Academic Fee Administration</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight mb-3">
            Refund & Fee Cancellation Policy
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            Effective Date: Academic Session 2026–2027 • Sheohar, Bihar
          </p>
          <p className="text-xs sm:text-sm text-slate-700 leading-relaxed mt-3">
            This policy outlines the financial guidelines, withdrawal procedures, and fee adjustment rules governing admissions, tuition, hostel boarding, and transport services at <strong>{schoolName}</strong> (Affiliation Code: <strong>{affiliationCode}</strong>). As an educational institution, all fees collected are budgeted directly toward faculty salaries, academic resources, classroom maintenance, and student welfare facilities.
          </p>
        </div>

        {/* Structured Policy Sections */}
        <div className="space-y-8 bg-white rounded-3xl p-6 sm:p-10 border border-slate-200 shadow-xs text-xs sm:text-sm text-slate-700 leading-relaxed">
          {/* Section 1: Core Institutional Rule */}
          <section className="space-y-3 pb-6 border-b border-slate-100">
            <div className="flex items-center gap-2.5 text-base sm:text-lg font-bold text-slate-900">
              <span className="w-7 h-7 rounded-lg bg-blue-100 text-blue-900 flex items-center justify-center text-xs font-black shrink-0">
                1
              </span>
              <h3>General Principles & Applicable Rules</h3>
            </div>
            <p>
              Refunds and fee adjustments are subject to the school&apos;s applicable fee rules and administrative policies. Parents and guardians are requested to carefully review the fee structure and regulations prior to completing admission.
            </p>
            <div className="p-4 rounded-xl bg-blue-50/70 border border-blue-200/80 text-blue-950 font-medium">
              &ldquo;All refund requests, fee adjustments, and student withdrawal settlements are subject to the school&apos;s applicable fee rules and administrative policies as determined by the School Management Committee.&rdquo;
            </div>
          </section>

          {/* Section 2: Fee Categories */}
          <section className="space-y-4 pb-6 border-b border-slate-100">
            <div className="flex items-center gap-2.5 text-base sm:text-lg font-bold text-slate-900">
              <span className="w-7 h-7 rounded-lg bg-blue-100 text-blue-900 flex items-center justify-center text-xs font-black shrink-0">
                2
              </span>
              <h3>Fee Category Breakdown & Refund Eligibility</h3>
            </div>

            <div className="space-y-3">
              {/* Category A */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
                  <FileText className="w-4 h-4 text-blue-700" />
                  <h4>Admission & Registration Charges</h4>
                </div>
                <p className="text-xs text-slate-600">
                  Application form fees, prospectus charges, and one-time admission registration charges cover student file initiation, administrative processing, and official enrollment documentation. These charges are non-refundable once an admission application has been registered, subject to the school&apos;s administrative rules.
                </p>
              </div>

              {/* Category B */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
                  <GraduationCap className="w-4 h-4 text-emerald-700" />
                  <h4>Tuition Fees (School Fees)</h4>
                </div>
                <p className="text-xs text-slate-600">
                  Tuition fees are assessed on a term or monthly schedule as published in the annual school fee booklet. In the event a student withdraws prior to attending classes in a new academic term, any tuition fee refund request will be considered in accordance with school rules and submitted documentation. If the student has already commenced attending classes during the active term, tuition fees for that period are generally non-refundable.
                </p>
              </div>

              {/* Category C */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
                  <Building className="w-4 h-4 text-purple-700" />
                  <h4>Residential Hostel & Boarding Fees</h4>
                </div>
                <p className="text-xs text-slate-600">
                  Hostel charges cover dormitory accommodation, mess dining, evening prep supervision, electricity/generator backup, and round-the-clock pastoral care. Because hostel beds and catering commitments are budgeted in advance:
                </p>
                <ul className="list-disc pl-5 space-y-1 text-xs text-slate-600 pt-1">
                  <li>Hostel admission cancellation requires written notice to the Principal and Hostel Warden.</li>
                  <li>Mess dining charges for unutilized whole terms may be adjusted or refunded subject to formal verification and inventory clearance.</li>
                </ul>
              </div>

              {/* Category D */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
                  <Bus className="w-4 h-4 text-amber-700" />
                  <h4>School Transport Fees</h4>
                </div>
                <p className="text-xs text-slate-600">
                  School bus and transport fees are determined on a route-wise basis. Parents wishing to discontinue transport service must give at least one calendar month&apos;s prior written notice to the Transport Manager and Administrative Desk. Unutilized transport fees paid in advance for future months will be reviewed for pro-rata refund or ledger adjustment.
                </p>
              </div>

              {/* Category E */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
                  <ShieldCheck className="w-4 h-4 text-teal-700" />
                  <h4>Caution Money & Security Deposits</h4>
                </div>
                <p className="text-xs text-slate-600">
                  Refundable security deposits (caution money), if applicable, are fully refundable upon the student&apos;s formal withdrawal and issuance of the Transfer Certificate (TC), subject to clearance of all outstanding dues, library books, and laboratory equipment.
                </p>
              </div>
            </div>
          </section>

          {/* Section 3: Withdrawal Process */}
          <section className="space-y-3 pb-6 border-b border-slate-100">
            <div className="flex items-center gap-2.5 text-base sm:text-lg font-bold text-slate-900">
              <span className="w-7 h-7 rounded-lg bg-blue-100 text-blue-900 flex items-center justify-center text-xs font-black shrink-0">
                3
              </span>
              <h3>Formal Student Withdrawal & Transfer Certificate (TC) Procedure</h3>
            </div>
            <p>
              To initiate a formal student withdrawal and request fee settlement:
            </p>
            <ol className="list-decimal pl-5 space-y-2 text-xs sm:text-sm text-slate-600">
              <li>
                <strong>Written Application:</strong> The parent or registered legal guardian must submit a signed formal withdrawal application addressed to the Principal at the school administrative desk.
              </li>
              <li>
                <strong>No-Dues Clearance:</strong> The student must obtain clearance from the Librarian, Science &amp; Computer Lab in-charges, Sports Department, Class Teacher, and Hostel Warden (if resident).
              </li>
              <li>
                <strong>Account Review:</strong> The school accounts office reviews the student ledger for any outstanding dues or excess payments.
              </li>
              <li>
                <strong>TC Issuance & Payment Settlement:</strong> Following clearance, the official Transfer Certificate (TC) and any approved refund amount are processed through verifiable banking channels (account payee cheque or electronic NEFT/RTGS transfer). No cash refunds are disbursed.
              </li>
            </ol>
          </section>

          {/* Section 4: Timelines and Submission */}
          <section className="space-y-3 pb-6 border-b border-slate-100">
            <div className="flex items-center gap-2.5 text-base sm:text-lg font-bold text-slate-900">
              <span className="w-7 h-7 rounded-lg bg-blue-100 text-blue-900 flex items-center justify-center text-xs font-black shrink-0">
                4
              </span>
              <h3>Submission & Processing Timelines</h3>
            </div>
            <p className="text-xs sm:text-sm text-slate-600">
              Applications for withdrawal or fee adjustments are processed during standard administrative office hours:
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 text-xs text-slate-700">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="flex items-center gap-2 font-bold text-slate-900 mb-1">
                  <Clock className="w-4 h-4 text-blue-700" />
                  <span>Office Operating Hours</span>
                </div>
                <p className="text-slate-600">
                  Monday to Saturday: 07:30 AM – 04:30 PM<br />
                  (Closed on Sundays and Gazetted National Holidays)
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="flex items-center gap-2 font-bold text-slate-900 mb-1">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                  <span>Documentation Required</span>
                </div>
                <p className="text-slate-600">
                  Original fee payment receipt(s), student admission number, copy of parent bank passbook/cancelled cheque for electronic remittance.
                </p>
              </div>
            </div>
          </section>

          {/* Section 5: Grievance and Contact */}
          <section className="space-y-3">
            <div className="flex items-center gap-2.5 text-base sm:text-lg font-bold text-slate-900">
              <span className="w-7 h-7 rounded-lg bg-blue-100 text-blue-900 flex items-center justify-center text-xs font-black shrink-0">
                5
              </span>
              <h3>Fee Desk & Administrative Contact</h3>
            </div>
            <p>
              For inquiries regarding fee schedules, payment receipts, or withdrawal procedures, please contact the School Accounts Office:
            </p>
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2 text-xs text-slate-800">
              <p className="font-bold text-slate-900 text-sm">School Accounts & Fee Administration Desk</p>
              <p className="font-semibold">{schoolName}</p>
              <p className="flex items-center gap-2">
                <MapPin className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                <span>{address} (Plus Code: G77Q+2J)</span>
              </p>
              <p className="flex items-center gap-2">
                <Phone className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                <span>Accounts Desk: {primaryPhones.join(' | ')} • Helpline: {helpline}</span>
              </p>
              <p className="flex items-center gap-2">
                <Mail className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                <a href={`mailto:${email}`} className="text-blue-800 font-semibold hover:underline">
                  {email}
                </a>
              </p>
            </div>
          </section>
        </div>

        {/* Footer Navigation Bar */}
        <div className="mt-8 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500 pt-4 border-t border-slate-200">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => navigate('/privacy-policy')}
              className="hover:text-blue-900 transition-colors font-medium underline-offset-2 hover:underline cursor-pointer"
            >
              Privacy Policy
            </button>
            <span>•</span>
            <button
              type="button"
              onClick={() => navigate('/terms-and-conditions')}
              className="hover:text-blue-900 transition-colors font-medium underline-offset-2 hover:underline cursor-pointer"
            >
              Terms & Conditions
            </button>
            <span>•</span>
            <button
              type="button"
              onClick={() => navigate('/cookie-policy')}
              className="hover:text-blue-900 transition-colors font-medium underline-offset-2 hover:underline cursor-pointer"
            >
              Cookie Policy
            </button>
          </div>

          <button
            type="button"
            onClick={handleHomeClick}
            className="text-blue-900 font-bold hover:underline cursor-pointer flex items-center gap-1"
          >
            <span>Return to School Website</span>
          </button>
        </div>
      </main>
    </div>
  );
};
