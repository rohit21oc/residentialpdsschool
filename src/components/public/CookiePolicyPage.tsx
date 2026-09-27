import React, { useEffect } from 'react';
import {
  Cookie,
  ArrowLeft,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Database,
  Lock,
  Settings,
  HelpCircle,
  Phone,
  Mail,
  MapPin,
  GraduationCap,
} from 'lucide-react';
import { SchoolSettings } from '../../types';
import { getSchoolLogoSrc, handleLogoError } from '../../constants/schoolLogo';
import { navigate } from '../../services/routerService';

interface CookiePolicyPageProps {
  settings: SchoolSettings;
  onBackToHome?: () => void;
  onGoToLogin?: () => void;
}

export const CookiePolicyPage: React.FC<CookiePolicyPageProps> = ({
  settings,
  onBackToHome,
  onGoToLogin,
}) => {
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    document.title = 'Cookie & Local Storage Policy | RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR';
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
                <p className="text-[11px] text-blue-700 font-semibold">Cookie & Local Storage Policy</p>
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
            <Cookie className="w-4 h-4 text-blue-700" />
            <span>Browser Storage Transparency</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight mb-3">
            Cookie & Local Storage Transparency Policy
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            Effective Date: Academic Session 2026–2027 • Sheohar, Bihar
          </p>
          <p className="text-xs sm:text-sm text-slate-700 leading-relaxed mt-3">
            This policy transparently explains how <strong>{schoolName}</strong> uses browser storage technologies (such as Cookies, LocalStorage, and SessionStorage) on our public website and school ERP portal. We believe in strict privacy: <strong>we only store data strictly necessary for application functionality, authentication, and security</strong>.
          </p>
        </div>

        {/* Fact Box: What We Do NOT Use */}
        <div className="bg-emerald-50/70 border border-emerald-200 rounded-3xl p-6 sm:p-8 mb-8 text-xs sm:text-sm text-emerald-950">
          <div className="flex items-center gap-2.5 font-black text-emerald-900 text-base mb-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <span>Our Zero-Tracking Guarantee</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-emerald-900">
            <div className="flex items-start gap-2">
              <XCircle className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <span><strong>NO Advertising Trackers:</strong> We never run Google AdSense, Meta/Facebook Pixel, or promotional cookies.</span>
            </div>
            <div className="flex items-start gap-2">
              <XCircle className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <span><strong>NO Cross-Site Analytics:</strong> We do not track your browsing activity across other websites or third-party platforms.</span>
            </div>
            <div className="flex items-start gap-2">
              <XCircle className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <span><strong>NO Data Selling:</strong> We do not monetize, harvest, or sell browser data to commercial brokers.</span>
            </div>
            <div className="flex items-start gap-2">
              <XCircle className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <span><strong>NO Unsolicited Profiling:</strong> Storage is used exclusively to keep you securely signed in to the school portal.</span>
            </div>
          </div>
        </div>

        {/* Structured Sections */}
        <div className="space-y-8 bg-white rounded-3xl p-6 sm:p-10 border border-slate-200 shadow-xs text-xs sm:text-sm text-slate-700 leading-relaxed">
          {/* Section 1 */}
          <section className="space-y-3 pb-6 border-b border-slate-100">
            <div className="flex items-center gap-2.5 text-base sm:text-lg font-bold text-slate-900">
              <span className="w-7 h-7 rounded-lg bg-blue-100 text-blue-900 flex items-center justify-center text-xs font-black shrink-0">
                1
              </span>
              <h3>What Technologies Are Used on This Website?</h3>
            </div>
            <p>
              Modern web applications use browser storage mechanisms to remember who is logged in and ensure secure communication with backend servers:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-slate-600">
              <li>
                <strong>Local Storage (`localStorage`):</strong> A secure key-value storage within your web browser that persists across page refreshes.
              </li>
              <li>
                <strong>Session Storage (`sessionStorage`):</strong> Temporary storage that automatically clears itself as soon as you close your browser tab or window.
              </li>
              <li>
                <strong>HTTP Cookies:</strong> Standard web tokens that can be sent between the browser and server to maintain transport security.
              </li>
            </ul>
          </section>

          {/* Section 2: Exact Inventory */}
          <section className="space-y-3 pb-6 border-b border-slate-100">
            <div className="flex items-center gap-2.5 text-base sm:text-lg font-bold text-slate-900">
              <span className="w-7 h-7 rounded-lg bg-blue-100 text-blue-900 flex items-center justify-center text-xs font-black shrink-0">
                2
              </span>
              <h3>Complete Inventory of Stored Items</h3>
            </div>
            <p>
              In strict accordance with audit guidelines, the following table lists <strong>every client storage key actually implemented</strong> in our codebase:
            </p>

            <div className="overflow-x-auto pt-2">
              <table className="w-full text-left text-xs border border-slate-200 rounded-xl overflow-hidden">
                <thead className="bg-slate-100 text-slate-800 font-bold uppercase text-[11px]">
                  <tr>
                    <th className="p-3 border-b border-slate-200">Storage Key</th>
                    <th className="p-3 border-b border-slate-200">Type</th>
                    <th className="p-3 border-b border-slate-200">Purpose</th>
                    <th className="p-3 border-b border-slate-200">Duration</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-600">
                  <tr className="hover:bg-slate-50">
                    <td className="p-3 font-mono font-bold text-blue-900">auth_token_pds</td>
                    <td className="p-3">Local / Session</td>
                    <td className="p-3">
                      Cryptographic JWT bearer token confirming an authenticated student, parent, or staff login session.
                    </td>
                    <td className="p-3">Session or 30 days (if Remember Me checked)</td>
                  </tr>
                  <tr className="hover:bg-slate-50">
                    <td className="p-3 font-mono font-bold text-blue-900">auth_user_pds</td>
                    <td className="p-3">Local / Session</td>
                    <td className="p-3">
                      Cached user identity details (name, role, avatar, employee/student ID) for instant UI rendering without layout flash.
                    </td>
                    <td className="p-3">Cleared immediately upon logout</td>
                  </tr>
                  <tr className="hover:bg-slate-50">
                    <td className="p-3 font-mono font-bold text-blue-900">pds_auth_storage_type</td>
                    <td className="p-3">Local Storage</td>
                    <td className="p-3">
                      Remembers whether the user preferred persistent login (`localStorage`) or temporary tab-only login (`sessionStorage`).
                    </td>
                    <td className="p-3">Persistent until manual logout</td>
                  </tr>
                  <tr className="hover:bg-slate-50">
                    <td className="p-3 font-mono font-bold text-blue-900">pds_school_erp</td>
                    <td className="p-3">Local Storage</td>
                    <td className="p-3">
                      Client-side cache of school metadata (session year, standard classes, sections) to speed up navigation and enable offline responsiveness.
                    </td>
                    <td className="p-3">Auto-synced with server on every visit</td>
                  </tr>
                  <tr className="hover:bg-slate-50">
                    <td className="p-3 font-mono font-bold text-blue-900">admission_draft_v2</td>
                    <td className="p-3">Local Storage</td>
                    <td className="p-3">
                      Temporary draft auto-save for the multi-step student admission form so parents or admissions desk staff do not lose partially filled data if interrupted.
                    </td>
                    <td className="p-3">Cleared automatically upon final submission</td>
                  </tr>
                  <tr className="hover:bg-slate-50">
                    <td className="p-3 font-mono font-bold text-blue-900">portal_sidebar_collapsed</td>
                    <td className="p-3">Local Storage</td>
                    <td className="p-3">
                      Remembers user&apos;s UI preference for collapsing or expanding the dashboard sidebar on desktop monitors.
                    </td>
                    <td className="p-3">Persistent UI preference</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          {/* Section 3: Third-Party Cookies */}
          <section className="space-y-3 pb-6 border-b border-slate-100">
            <div className="flex items-center gap-2.5 text-base sm:text-lg font-bold text-slate-900">
              <span className="w-7 h-7 rounded-lg bg-blue-100 text-blue-900 flex items-center justify-center text-xs font-black shrink-0">
                3
              </span>
              <h3>Third-Party Embedded Services</h3>
            </div>
            <p>
              The public contact page embeds an interactive satellite map provided by Google Maps to assist parents in finding our campus in Sheohar:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-slate-600">
              <li>When you interact with the embedded Google Maps frame, Google may place standard technical cookies or access device location data in accordance with Google&apos;s Privacy Policy.</li>
              <li>We load Google Maps using standard sandboxing attributes (`loading=&quot;lazy&quot;` and `referrerPolicy=&quot;no-referrer-when-downgrade&quot;`) to minimize third-party data collection.</li>
            </ul>
          </section>

          {/* Section 4: How Users Control Storage */}
          <section className="space-y-3 pb-6 border-b border-slate-100">
            <div className="flex items-center gap-2.5 text-base sm:text-lg font-bold text-slate-900">
              <span className="w-7 h-7 rounded-lg bg-blue-100 text-blue-900 flex items-center justify-center text-xs font-black shrink-0">
                4
              </span>
              <h3>How You Can Manage or Clear Browser Storage</h3>
            </div>
            <p>
              You maintain complete control over cookies and local storage via your browser settings:
            </p>
            <div className="space-y-2 pt-1 text-xs text-slate-600">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <strong>Google Chrome:</strong> Settings &gt; Privacy and Security &gt; Third-party cookies &gt; See all site data and permissions &gt; Search for school domain &gt; Clear data.
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <strong>Mozilla Firefox:</strong> Settings &gt; Privacy &amp; Security &gt; Cookies and Site Data &gt; Manage Data &gt; Search and remove.
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <strong>Apple Safari (iOS / macOS):</strong> Settings &gt; Safari &gt; Advanced &gt; Website Data &gt; Remove All or search domain.
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <strong>Microsoft Edge:</strong> Settings &gt; Cookies and site permissions &gt; Manage and delete cookies and site data.
              </div>
            </div>
            <p className="text-xs text-amber-800 bg-amber-50 p-3 rounded-xl border border-amber-200 mt-3">
              <strong>Please Note:</strong> If you clear or disable browser LocalStorage, you will be logged out of the ERP portal, and form auto-save features will be unavailable because the portal requires client-side tokens to verify your login session securely.
            </p>
          </section>

          {/* Section 5: Contact */}
          <section className="space-y-3">
            <div className="flex items-center gap-2.5 text-base sm:text-lg font-bold text-slate-900">
              <span className="w-7 h-7 rounded-lg bg-blue-100 text-blue-900 flex items-center justify-center text-xs font-black shrink-0">
                5
              </span>
              <h3>Questions Regarding Browser Storage</h3>
            </div>
            <p>
              If you have technical questions or require assistance regarding our storage practices, please reach out to the school administrative desk:
            </p>
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2 text-xs text-slate-800">
              <p className="font-bold text-slate-900 text-sm">Administrative Desk & Technical Support</p>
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
              onClick={() => navigate('/terms-and-conditions')}
              className="hover:text-blue-900 transition-colors font-medium underline-offset-2 hover:underline cursor-pointer"
            >
              Terms & Conditions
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
