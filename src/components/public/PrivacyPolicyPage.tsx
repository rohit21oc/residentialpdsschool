import React, { useEffect } from 'react';
import {
  ShieldCheck,
  ArrowLeft,
  Mail,
  Phone,
  MapPin,
  Lock,
  FileText,
  UserCheck,
  Eye,
  Server,
  Database,
  ExternalLink,
  GraduationCap,
  Clock,
  CheckCircle2,
} from 'lucide-react';
import { SchoolSettings } from '../../types';
import { getSchoolLogoSrc, handleLogoError } from '../../constants/schoolLogo';
import { navigate } from '../../services/routerService';

interface PrivacyPolicyPageProps {
  settings: SchoolSettings;
  onBackToHome?: () => void;
  onGoToLogin?: () => void;
}

export const PrivacyPolicyPage: React.FC<PrivacyPolicyPageProps> = ({
  settings,
  onBackToHome,
  onGoToLogin,
}) => {
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    document.title = 'Privacy Policy | RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR';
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
                <p className="text-[11px] text-amber-600 font-semibold">Institutional Privacy Policy</p>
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
            <ShieldCheck className="w-4 h-4 text-blue-700" />
            <span>Data Protection & Privacy Policy</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight mb-3">
            Privacy Policy & Data Handling Practices
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            Effective Date: Academic Session 2026–2027 • Last Reviewed: March 2026
          </p>
          <p className="text-xs sm:text-sm text-slate-700 leading-relaxed mt-3">
            <strong>{schoolName}</strong> (Affiliation Code: <strong>{affiliationCode}</strong>) is committed to safeguarding the privacy and personal data of our students, parents/guardians, faculty, staff members, and visitors. This Privacy Policy transparently outlines what information we collect, the legitimate educational and administrative purposes for which it is processed, how it is secured, and your rights regarding your personal records.
          </p>
        </div>

        {/* Structured Sections */}
        <div className="space-y-8 bg-white rounded-3xl p-6 sm:p-10 border border-slate-200 shadow-xs text-xs sm:text-sm text-slate-700 leading-relaxed">
          {/* Section 1 */}
          <section className="space-y-3 pb-6 border-b border-slate-100">
            <div className="flex items-center gap-2.5 text-base sm:text-lg font-bold text-slate-900">
              <span className="w-7 h-7 rounded-lg bg-blue-100 text-blue-900 flex items-center justify-center text-xs font-black shrink-0">
                1
              </span>
              <h3>Information We Collect</h3>
            </div>
            <p>
              To deliver academic instruction, maintain school records, provide safe hostel accommodation, and fulfill statutory requirements, the school collects information across distinct categories:
            </p>
            <div className="space-y-3 pt-2">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <h4 className="font-bold text-slate-900 mb-1">A. Student Information</h4>
                <p className="text-xs text-slate-600">
                  Full name, date of birth, gender, blood group, mother tongue, category/religion where relevant for official statistics, previous school records, academic performance marks, attendance records, classroom section, unique roll number, admission number, and health/dietary details for boarding care.
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <h4 className="font-bold text-slate-900 mb-1">B. Parent / Guardian Information</h4>
                <p className="text-xs text-slate-600">
                  Father&apos;s name, mother&apos;s name, legal guardian name, primary and alternate mobile phone numbers, residential address, email address, occupation, and designated emergency contact numbers.
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <h4 className="font-bold text-slate-900 mb-1">C. Staff & Faculty Information</h4>
                <p className="text-xs text-slate-600">
                  Full name, employee identification number (e.g. PDSXXXX), educational qualifications, teaching subject specializations, contact telephone numbers, email address, date of joining, salary payment details, and portal access role credentials.
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <h4 className="font-bold text-slate-900 mb-1">D. Admission Enquiries & Public Contact Data</h4>
                <p className="text-xs text-slate-600">
                  Prospective student name, parent/guardian name, 10-digit mobile contact number, email address (optional), class applying for, previous school/city, and specific queries submitted via our online enquiry desk or contact forms.
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <h4 className="font-bold text-slate-900 mb-1">E. Uploaded Documents & Photographs</h4>
                <p className="text-xs text-slate-600">
                  Passport-size student photographs (for ID cards, hall tickets, and student profiles), staff profile photographs, birth certificates, transfer certificates (TC), and academic transcripts submitted during admission verification.
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <h4 className="font-bold text-slate-900 mb-1">F. Portal Account & Authentication Credentials</h4>
                <p className="text-xs text-slate-600">
                  Assigned username / admission number / employee ID, password stored strictly as one-way cryptographic salted hashes (bcrypt), active session tokens, and security audit timestamps. Plaintext passwords are never stored.
                </p>
              </div>
            </div>
          </section>

          {/* Section 2 */}
          <section className="space-y-3 pb-6 border-b border-slate-100">
            <div className="flex items-center gap-2.5 text-base sm:text-lg font-bold text-slate-900">
              <span className="w-7 h-7 rounded-lg bg-blue-100 text-blue-900 flex items-center justify-center text-xs font-black shrink-0">
                2
              </span>
              <h3>Why We Collect This Information (Legitimate Purpose)</h3>
            </div>
            <p>We process personal data strictly for bona fide institutional and educational purposes:</p>
            <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-slate-600">
              <li>Facilitating classroom teaching, syllabus tracking, continuous evaluations, examinations, and official report card generation.</li>
              <li>Managing 24x7 residential hostel boarding, dietary schedules, hygiene, and emergency medical response.</li>
              <li>Communicating attendance notices, fee reminders, bus route updates, and urgent school notices to parents and guardians.</li>
              <li>Complying with CBSE curriculum mandates, school affiliation records, and state education department guidelines.</li>
              <li>Maintaining institutional security, campus access control, and preventing unauthorized portal access.</li>
              <li>Responding to admission enquiries and processing confirmed enrollments.</li>
            </ul>
          </section>

          {/* Section 3 */}
          <section className="space-y-3 pb-6 border-b border-slate-100">
            <div className="flex items-center gap-2.5 text-base sm:text-lg font-bold text-slate-900">
              <span className="w-7 h-7 rounded-lg bg-blue-100 text-blue-900 flex items-center justify-center text-xs font-black shrink-0">
                3
              </span>
              <h3>Role-Based Access Control (Who Has Access)</h3>
            </div>
            <p>
              {schoolName} enforces strict Role-Based Access Control (RBAC). Access to personal and academic data is partitioned based on institutional responsibility:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-slate-600">
              <li><strong>Students:</strong> Can view only their own individual timetable, attendance records, exam results, and fee status.</li>
              <li><strong>Parents:</strong> Can access only their linked ward&apos;s academic performance, attendance, fee ledger, and school announcements.</li>
              <li><strong>Teachers:</strong> Can access attendance registers, marks entry, and student lists only for classes and subjects officially assigned to them.</li>
              <li><strong>Accountants & Administrative Staff:</strong> Access fee collection, billing ledgers, and staff payroll records relevant to their duties.</li>
              <li><strong>Hostel Wardens & Transport Managers:</strong> Access boarding rosters and bus route allocations to maintain student safety.</li>
              <li><strong>Principals & School Administrators:</strong> Supervise institutional operations and audit logs.</li>
            </ul>
            <p className="text-xs text-slate-500 pt-1">
              We never sell, rent, lease, or commercially trade student, parent, or staff data to third-party marketing companies.
            </p>
          </section>

          {/* Section 4 */}
          <section className="space-y-3 pb-6 border-b border-slate-100">
            <div className="flex items-center gap-2.5 text-base sm:text-lg font-bold text-slate-900">
              <span className="w-7 h-7 rounded-lg bg-blue-100 text-blue-900 flex items-center justify-center text-xs font-black shrink-0">
                4
              </span>
              <h3>Data Storage, Object Storage & Technical Security</h3>
            </div>
            <p>
              We implement comprehensive physical, technical, and managerial safeguards to protect your information:
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50">
                <div className="flex items-center gap-2 font-bold text-slate-900 mb-1">
                  <Database className="w-4 h-4 text-blue-700" />
                  <span>Database Protection</span>
                </div>
                <p className="text-xs text-slate-600">
                  Institutional data is stored securely in structured MongoDB collections with parameterization, strict schema validation, and access isolation.
                </p>
              </div>

              <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50">
                <div className="flex items-center gap-2 font-bold text-slate-900 mb-1">
                  <Server className="w-4 h-4 text-emerald-700" />
                  <span>Cloudflare R2 Object Storage</span>
                </div>
                <p className="text-xs text-slate-600">
                  Student photographs, staff photos, verified certificates, and documents are stored in private Cloudflare R2 buckets, served via authenticated access or secure media gateways.
                </p>
              </div>

              <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50">
                <div className="flex items-center gap-2 font-bold text-slate-900 mb-1">
                  <Lock className="w-4 h-4 text-amber-700" />
                  <span>Password Cryptography</span>
                </div>
                <p className="text-xs text-slate-600">
                  All passwords are cryptographically salted and hashed using industry-standard bcrypt. Account lockout protection shields accounts against brute-force attacks.
                </p>
              </div>

              <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50">
                <div className="flex items-center gap-2 font-bold text-slate-900 mb-1">
                  <ShieldCheck className="w-4 h-4 text-indigo-700" />
                  <span>Transit Encryption (HTTPS)</span>
                </div>
                <p className="text-xs text-slate-600">
                  All network communication between your browser and our servers is encrypted using modern TLS (HTTPS) protocol.
                </p>
              </div>
            </div>
          </section>

          {/* Section 5 */}
          <section className="space-y-3 pb-6 border-b border-slate-100">
            <div className="flex items-center gap-2.5 text-base sm:text-lg font-bold text-slate-900">
              <span className="w-7 h-7 rounded-lg bg-blue-100 text-blue-900 flex items-center justify-center text-xs font-black shrink-0">
                5
              </span>
              <h3>Third-Party Integrations & External Services</h3>
            </div>
            <p>Our website utilizes a limited number of essential external services:</p>
            <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-slate-600">
              <li>
                <strong>Google Maps:</strong> We embed an interactive satellite map showing the school campus location in Sheohar (Plus Code: G77Q+2J). When you interact with the map, Google may collect standard technical and geolocation data subject to Google&apos;s Privacy Policy.
              </li>
              <li>
                <strong>Transactional Email Delivery:</strong> Used strictly to dispatch authorized password reset links, admission notifications, and important school alerts to parent and staff email addresses.
              </li>
              <li>
                <strong>No Ad Trackers:</strong> We do not load advertising scripts, social media tracking pixels, or third-party behavioral profiling trackers on our website.
              </li>
            </ul>
          </section>

          {/* Section 6 */}
          <section className="space-y-3 pb-6 border-b border-slate-100">
            <div className="flex items-center gap-2.5 text-base sm:text-lg font-bold text-slate-900">
              <span className="w-7 h-7 rounded-lg bg-blue-100 text-blue-900 flex items-center justify-center text-xs font-black shrink-0">
                6
              </span>
              <h3>Data Retention Policy</h3>
            </div>
            <p className="text-xs sm:text-sm text-slate-600">
              Student academic records, marks sheets, and admission registers are retained throughout the student&apos;s tenure at the school and for the duration required by CBSE guidelines and applicable educational record-keeping laws. Temporary enquiry records are periodically reviewed and archived. Session tokens automatically expire after inactivity.
            </p>
          </section>

          {/* Section 7 */}
          <section className="space-y-3 pb-6 border-b border-slate-100">
            <div className="flex items-center gap-2.5 text-base sm:text-lg font-bold text-slate-900">
              <span className="w-7 h-7 rounded-lg bg-blue-100 text-blue-900 flex items-center justify-center text-xs font-black shrink-0">
                7
              </span>
              <h3>Parent, Student & Staff Rights</h3>
            </div>
            <p>Parents/guardians, students, and staff members have the right to:</p>
            <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-slate-600">
              <li>Review the personal and academic data held in their official school records.</li>
              <li>Request correction of outdated or inaccurate information (e.g. updated mobile numbers, address changes).</li>
              <li>Inquire about the processing of their ward&apos;s educational records.</li>
              <li>Report any suspected security or privacy concerns to the school administration.</li>
            </ul>
          </section>

          {/* Section 8: Contact */}
          <section className="space-y-3">
            <div className="flex items-center gap-2.5 text-base sm:text-lg font-bold text-slate-900">
              <span className="w-7 h-7 rounded-lg bg-blue-100 text-blue-900 flex items-center justify-center text-xs font-black shrink-0">
                8
              </span>
              <h3>Contact Information for Privacy Inquiries</h3>
            </div>
            <p>
              For any questions, clarification, or requests regarding this Privacy Policy or your personal data, please contact the administrative desk:
            </p>
            <div className="p-4 rounded-2xl bg-blue-50/70 border border-blue-200/80 space-y-2 text-xs text-slate-800">
              <p className="font-bold text-blue-950 text-sm">
                Administrative Office & Data Privacy Desk
              </p>
              <p className="font-semibold text-slate-900">{schoolName}</p>
              <p className="flex items-center gap-2">
                <MapPin className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                <span>{address} (Plus Code: G77Q+2J)</span>
              </p>
              <p className="flex items-center gap-2">
                <Phone className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                <span>Contact: {primaryPhones.join(' | ')} • Helpline: {helpline}</span>
              </p>
              <p className="flex items-center gap-2">
                <Mail className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                <a href={`mailto:${email}`} className="text-blue-800 font-semibold hover:underline">
                  {email}
                </a>
              </p>
              <p className="flex items-center gap-2">
                <ShieldCheck className="w-3.5 h-3.5 text-indigo-700 shrink-0" />
                <span>CBSE Affiliation Code: {affiliationCode}</span>
              </p>
            </div>
          </section>
        </div>

        {/* Footer Navigation Bar */}
        <div className="mt-8 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500 pt-4 border-t border-slate-200">
          <div className="flex flex-wrap items-center gap-3">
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
            <span>•</span>
            <button
              type="button"
              onClick={() => navigate('/refund-policy')}
              className="hover:text-blue-900 transition-colors font-medium underline-offset-2 hover:underline cursor-pointer"
            >
              Refund & Fee Policy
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
