import React, { useEffect } from 'react';
import {
  FileText,
  ArrowLeft,
  Mail,
  Phone,
  MapPin,
  ShieldAlert,
  ShieldCheck,
  Lock,
  UserCheck,
  AlertTriangle,
  GraduationCap,
  ExternalLink,
} from 'lucide-react';
import { SchoolSettings } from '../../types';
import { getSchoolLogoSrc, handleLogoError } from '../../constants/schoolLogo';
import { navigate } from '../../services/routerService';

interface TermsAndConditionsPageProps {
  settings: SchoolSettings;
  onBackToHome?: () => void;
  onGoToLogin?: () => void;
}

export const TermsAndConditionsPage: React.FC<TermsAndConditionsPageProps> = ({
  settings,
  onBackToHome,
  onGoToLogin,
}) => {
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    document.title = 'Terms & Conditions | RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR';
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
                <p className="text-[11px] text-blue-700 font-semibold">Terms & Conditions of Portal & Website</p>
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
            <FileText className="w-4 h-4 text-blue-700" />
            <span>Institutional Governance</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight mb-3">
            Terms & Conditions of Website and ERP Portal Usage
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            Effective Date: Academic Session 2026–2027 • Sheohar, Bihar
          </p>
          <p className="text-xs sm:text-sm text-slate-700 leading-relaxed mt-3">
            These Terms and Conditions govern the access and use of the official public website and integrated school management ERP portal of <strong>{schoolName}</strong> (Affiliation Code: <strong>{affiliationCode}</strong>). By browsing this website, submitting admission forms, or logging into the institutional portal, you agree to abide by these terms.
          </p>
        </div>

        {/* Structured Sections */}
        <div className="space-y-8 bg-white rounded-3xl p-6 sm:p-10 border border-slate-200 shadow-xs text-xs sm:text-sm text-slate-700 leading-relaxed">
          {/* Section 1: Website Usage */}
          <section className="space-y-3 pb-6 border-b border-slate-100">
            <div className="flex items-center gap-2.5 text-base sm:text-lg font-bold text-slate-900">
              <span className="w-7 h-7 rounded-lg bg-blue-100 text-blue-900 flex items-center justify-center text-xs font-black shrink-0">
                1
              </span>
              <h3>Public Website Usage</h3>
            </div>
            <p>
              The public website of {schoolName} is provided to offer prospective students, parents, guardians, and the Sheohar community authentic information about our academic programs, admissions process, campus facilities, hostel boarding, faculty, and official circulars.
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-slate-600">
              <li>Users must use this website exclusively for lawful and constructive educational purposes.</li>
              <li>You may not use any automated tool, bot, or scraper to access, query, or harvest information without explicit written consent from the Principal.</li>
              <li>Transmission of any malicious code, virus, or unauthorized script to our servers is strictly prohibited.</li>
            </ul>
          </section>

          {/* Section 2: School Portal Usage */}
          <section className="space-y-3 pb-6 border-b border-slate-100">
            <div className="flex items-center gap-2.5 text-base sm:text-lg font-bold text-slate-900">
              <span className="w-7 h-7 rounded-lg bg-blue-100 text-blue-900 flex items-center justify-center text-xs font-black shrink-0">
                2
              </span>
              <h3>School ERP Portal Rules & Authorized Access</h3>
            </div>
            <p>
              The ERP Portal is an authentic administrative and educational tool accessible to authenticated users (Students, Parents, Teachers, Accountants, Staff, and Administrators):
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-slate-600">
              <li>
                <strong>Student Accounts:</strong> Must be used solely by the assigned student or under parental guidance to review timetables, attendance, homework, and report cards.
              </li>
              <li>
                <strong>Parent Accounts:</strong> Designed to provide authorized guardians with transparent visibility into their ward&apos;s academic development, fee status, and school communication.
              </li>
              <li>
                <strong>Staff Accounts:</strong> Faculty and staff must use their portal privileges responsibly, maintaining strict confidentiality regarding student grades and personal details.
              </li>
            </ul>
          </section>

          {/* Section 3: Accuracy of Information */}
          <section className="space-y-3 pb-6 border-b border-slate-100">
            <div className="flex items-center gap-2.5 text-base sm:text-lg font-bold text-slate-900">
              <span className="w-7 h-7 rounded-lg bg-blue-100 text-blue-900 flex items-center justify-center text-xs font-black shrink-0">
                3
              </span>
              <h3>Accuracy of Submitted Information</h3>
            </div>
            <p>
              Parents, guardians, and applicants warrant that all information submitted during admission applications, enquiries, or profile updates is accurate, truthful, and complete:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-slate-600">
              <li>Providing false information, forged transfer certificates (TC), altered marks sheets, or fictitious birth certificates is a severe violation that will result in immediate cancellation of admission and appropriate legal notification.</li>
              <li>Parents are responsible for promptly notifying the school administrative office of any changes to contact numbers, residential address, or medical conditions.</li>
            </ul>
          </section>

          {/* Section 4: Account Security & Confidentiality */}
          <section className="space-y-3 pb-6 border-b border-slate-100">
            <div className="flex items-center gap-2.5 text-base sm:text-lg font-bold text-slate-900">
              <span className="w-7 h-7 rounded-lg bg-blue-100 text-blue-900 flex items-center justify-center text-xs font-black shrink-0">
                4
              </span>
              <h3>Account Security & Password Responsibility</h3>
            </div>
            <p>
              Each user is personally responsible for maintaining the confidentiality of their portal credentials:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-slate-600">
              <li>Do not disclose your password, admission number, or employee login ID to any third party.</li>
              <li>Always log out securely when accessing the portal from shared or public computers.</li>
              <li>If you suspect your credentials have been compromised, immediately reset your password via the official reset password feature or contact the school administrative office.</li>
            </ul>
          </section>

          {/* Section 5: Unauthorized Access Prohibition */}
          <section className="space-y-3 pb-6 border-b border-slate-100">
            <div className="flex items-center gap-2.5 text-base sm:text-lg font-bold text-slate-900">
              <span className="w-7 h-7 rounded-lg bg-blue-100 text-blue-900 flex items-center justify-center text-xs font-black shrink-0">
                5
              </span>
              <h3>Prohibition of Unauthorized Access & Cyber Tampering</h3>
            </div>
            <p>
              Any attempt to bypass security measures, probe vulnerabilities, alter academic records, access other students&apos; personal dossiers, or interfere with server operations will result in immediate account termination, institutional disciplinary action, and notification to law enforcement authorities under applicable cyber regulations.
            </p>
          </section>

          {/* Section 6: Intellectual Property */}
          <section className="space-y-3 pb-6 border-b border-slate-100">
            <div className="flex items-center gap-2.5 text-base sm:text-lg font-bold text-slate-900">
              <span className="w-7 h-7 rounded-lg bg-blue-100 text-blue-900 flex items-center justify-center text-xs font-black shrink-0">
                6
              </span>
              <h3>Intellectual Property</h3>
            </div>
            <p>
              All content on this website, including but not limited to the school name, crest, institutional logo, educational syllabus materials, teacher course notes, examination formats, photographic archives, and software designs, is the proprietary intellectual property of {schoolName}.
            </p>
            <p className="text-xs text-slate-600">
              Unauthorized reproduction, redistribution, commercialization, or public display of school materials without prior written consent from the Principal is strictly prohibited.
            </p>
          </section>

          {/* Section 7: Uploaded Content */}
          <section className="space-y-3 pb-6 border-b border-slate-100">
            <div className="flex items-center gap-2.5 text-base sm:text-lg font-bold text-slate-900">
              <span className="w-7 h-7 rounded-lg bg-blue-100 text-blue-900 flex items-center justify-center text-xs font-black shrink-0">
                7
              </span>
              <h3>Uploaded Documents & Content Guidelines</h3>
            </div>
            <p>
              Any document, photo, or record uploaded to the portal (such as student identity cards, birth certificates, medical forms, or homework submissions) must:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-slate-600">
              <li>Be clear, legible, and authentic copies of genuine records.</li>
              <li>Pertain solely to the legitimate educational or administrative requirements of the school.</li>
              <li>Refrain from containing any defamatory, inappropriate, or unlawful content.</li>
            </ul>
          </section>

          {/* Section 8: School Notices Precedence */}
          <section className="space-y-3 pb-6 border-b border-slate-100">
            <div className="flex items-center gap-2.5 text-base sm:text-lg font-bold text-slate-900">
              <span className="w-7 h-7 rounded-lg bg-blue-100 text-blue-900 flex items-center justify-center text-xs font-black shrink-0">
                8
              </span>
              <h3>Official Notices & Examination Circulars</h3>
            </div>
            <p>
              Notices, examination schedules, fee deadlines, and holiday announcements published on the official portal or issued in writing under the signature of the Principal take precedence over informal communications. Parents and students are encouraged to regularly consult the official Notice Board.
            </p>
          </section>

          {/* Section 9: External Links */}
          <section className="space-y-3 pb-6 border-b border-slate-100">
            <div className="flex items-center gap-2.5 text-base sm:text-lg font-bold text-slate-900">
              <span className="w-7 h-7 rounded-lg bg-blue-100 text-blue-900 flex items-center justify-center text-xs font-black shrink-0">
                9
              </span>
              <h3>External Links Disclaimer</h3>
            </div>
            <p>
              Our website may provide hyperlinks to external third-party resources (such as Google Maps or CBSE circular portals). These links are provided solely for user convenience. {schoolName} does not exercise editorial control over external sites and accepts no responsibility for their content or data privacy practices.
            </p>
          </section>

          {/* Section 10: Limitation of Website Information */}
          <section className="space-y-3 pb-6 border-b border-slate-100">
            <div className="flex items-center gap-2.5 text-base sm:text-lg font-bold text-slate-900">
              <span className="w-7 h-7 rounded-lg bg-blue-100 text-blue-900 flex items-center justify-center text-xs font-black shrink-0">
                10
              </span>
              <h3>Limitation of Website Information & Technical Maintenance</h3>
            </div>
            <p>
              While {schoolName} makes every reasonable effort to keep website information current and accurate, occasional clerical errors, typographical corrections, or server maintenance downtimes may occur. In the event of any discrepancy regarding fee schedules or academic regulations, the physical records maintained at the school administrative office shall govern.
            </p>
          </section>

          {/* Section 11: Changes to Terms */}
          <section className="space-y-3 pb-6 border-b border-slate-100">
            <div className="flex items-center gap-2.5 text-base sm:text-lg font-bold text-slate-900">
              <span className="w-7 h-7 rounded-lg bg-blue-100 text-blue-900 flex items-center justify-center text-xs font-black shrink-0">
                11
              </span>
              <h3>Amendments to Terms & Institutional Directives</h3>
            </div>
            <p>
              The School Management Committee and Principal reserve the right to revise these Terms & Conditions from time to time in response to evolving regulatory requirements, CBSE directives, or administrative policies. Continued usage of the website and portal implies acceptance of any updated terms.
            </p>
          </section>

          {/* Section 12: Contact */}
          <section className="space-y-3">
            <div className="flex items-center gap-2.5 text-base sm:text-lg font-bold text-slate-900">
              <span className="w-7 h-7 rounded-lg bg-blue-100 text-blue-900 flex items-center justify-center text-xs font-black shrink-0">
                12
              </span>
              <h3>Administrative Contact</h3>
            </div>
            <p>
              For inquiries regarding these Terms and Conditions or administrative guidelines, please contact the Principal&apos;s Office:
            </p>
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2 text-xs text-slate-800">
              <p className="font-bold text-slate-900 text-sm">Office of the Principal / Management</p>
              <p className="font-semibold">{schoolName}</p>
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
