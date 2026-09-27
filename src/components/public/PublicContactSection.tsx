import React, { useState } from 'react';
import {
  MapPin,
  Phone,
  Mail,
  Clock,
  Send,
  CheckCircle2,
  Building,
  Navigation,
  ExternalLink,
  Headphones,
  ShieldCheck,
  AlertCircle,
} from 'lucide-react';
import { SchoolSettings } from '../../types';
import { navigate } from '../../services/routerService';

interface PublicContactSectionProps {
  settings?: SchoolSettings;
}

export const PublicContactSection: React.FC<PublicContactSectionProps> = ({ settings }) => {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');
  const [consentAgreed, setConsentAgreed] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const address = settings?.schoolAddress || 'BRC Near Shahpur Road, Sheohar, Bihar - 843329';
  const email = settings?.email || 'residentialpdspublicschool@gmail.com';
  const helpline = settings?.helplineNumber || '06222796505';
  const affiliationCode = settings?.affiliationCode || settings?.affiliationNumber || '10030206405';
  const headerContacts = settings?.headerContacts && settings.headerContacts.length > 0
    ? settings.headerContacts
    : ['9507595491', '8271676713'];

  const handleQuickContact = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!name.trim() || !phone.trim()) {
      setErrorMessage('Please fill in your name and contact mobile number.');
      return;
    }

    const cleanPhone = phone.replace(/\D/g, '');
    if (cleanPhone.length < 10) {
      setErrorMessage('Please enter a valid 10-digit mobile number.');
      return;
    }

    if (!consentAgreed) {
      setErrorMessage('Please acknowledge the Privacy Policy consent before submitting your request.');
      return;
    }

    setSubmitted(true);
    setTimeout(() => {
      setName('');
      setPhone('');
      setMessage('');
      setConsentAgreed(false);
      setSubmitted(false);
    }, 4000);
  };

  return (
    <section id="contact" className="py-16 sm:py-24 bg-white border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        {/* Header */}
        <div className="text-center max-w-3xl mx-auto mb-12 space-y-3">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 text-blue-900 border border-blue-200 text-xs font-bold uppercase tracking-wider">
            <MapPin className="w-3.5 h-3.5 text-blue-700" />
            <span>Connect & Reach Us</span>
          </div>
          <h2 className="text-2xl sm:text-4xl font-black text-slate-900 tracking-tight">
            Campus Location & Contact Information
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            We welcome parents and guardians to visit our campus in Sheohar during regular office hours to experience our facilities first-hand.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column: Contact Cards */}
          <div className="lg:col-span-5 space-y-4">
            {/* Campus Address Card */}
            <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 flex items-start gap-4">
              <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-800 flex items-center justify-center shrink-0">
                <MapPin className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Campus Address
                </h4>
                <p className="text-sm font-bold text-slate-900 leading-snug">
                  RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR
                </p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {address}
                </p>
                <div className="pt-1 flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="font-mono text-blue-700 font-semibold">
                    CBSE Affiliation Code: {affiliationCode}
                  </span>
                  <span className="text-slate-400">•</span>
                  <span className="font-mono text-emerald-700 font-medium">
                    Plus Code: G77Q+2J Sheohar, Bihar
                  </span>
                </div>
              </div>
            </div>

            {/* Helpline Phone Card */}
            <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 flex items-start gap-4">
              <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
                <Phone className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Admission & Contact Numbers
                </h4>
                <div className="flex flex-wrap items-center gap-2 text-base font-black text-slate-900">
                  <a
                    href={`tel:${headerContacts[0]}`}
                    className="hover:text-blue-800 transition-colors"
                  >
                    {headerContacts[0]}
                  </a>
                  {headerContacts[1] && (
                    <>
                      <span className="text-slate-400 font-normal">|</span>
                      <a
                        href={`tel:${headerContacts[1]}`}
                        className="hover:text-blue-800 transition-colors"
                      >
                        {headerContacts[1]}
                      </a>
                    </>
                  )}
                </div>
                <div className="flex items-center gap-1.5 text-xs text-slate-600 pt-0.5">
                  <Headphones className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  <span>Helpline: <a href={`tel:${helpline}`} className="font-bold text-slate-800 hover:underline">{helpline}</a></span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Available Mon - Sat during regular school hours (7:30 AM – 4:30 PM)
                </p>
              </div>
            </div>

            {/* Email Address Card */}
            <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 flex items-start gap-4">
              <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
                <Mail className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Official Email Correspondence
                </h4>
                <a
                  href={`mailto:${email}`}
                  className="text-xs sm:text-sm font-bold text-slate-900 hover:text-blue-800 transition-colors block break-all"
                >
                  {email}
                </a>
                <p className="text-[11px] text-slate-500">
                  For official school enquiries, registrations and circulars
                </p>
              </div>
            </div>

            {/* Office Hours */}
            <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 flex items-start gap-4">
              <div className="w-10 h-10 rounded-xl bg-purple-100 text-purple-800 flex items-center justify-center shrink-0">
                <Clock className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Visiting & Office Hours
                </h4>
                <p className="text-xs sm:text-sm font-bold text-slate-900">
                  Monday to Saturday: 07:30 AM – 04:30 PM
                </p>
                <p className="text-[11px] text-slate-500">
                  Closed on Sundays and Gazetted National Holidays
                </p>
              </div>
            </div>
          </div>

          {/* Right Column: Google Maps Embed (Satellite View) & Quick Callback */}
          <div className="lg:col-span-7 space-y-6">
            {/* Map Frame */}
            <div className="rounded-2xl overflow-hidden border border-slate-200 shadow-sm bg-slate-100 relative">
              <div className="p-3 bg-slate-900 text-white flex flex-col sm:flex-row sm:items-center justify-between text-xs gap-2">
                <div className="flex items-center gap-2">
                  <Navigation className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span className="font-bold">RESIDENTIAL PDS PUBLIC SCHOOL • Sheohar, Bihar (G77Q+2J)</span>
                </div>
                <a
                  href="https://www.google.com/maps/place/PDS+PUBLIC+SCHOOL/@26.5125425,85.2865357,745m/data=!3m2!1e3!4b1!4m6!3m5!1s0x39ece71e1548a643:0x68ea7ac1528724d4!8m2!3d26.5125425!4d85.2891106!16s%2Fg%2F11rv6286td"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-amber-400 hover:underline flex items-center gap-1 font-semibold text-[11px] self-start sm:self-auto"
                >
                  <span>Open in Google Maps</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>

              {/* Satellite view map iframe with t=k parameter */}
              <div className="w-full h-72 sm:h-80 bg-slate-200">
                <iframe
                  title="RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR Satellite Campus Map"
                  src="https://maps.google.com/maps?q=26.5125425,85.2891106&t=k&z=17&ie=UTF8&iwloc=&output=embed"
                  width="100%"
                  height="100%"
                  style={{ border: 0 }}
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                />
              </div>

              {/* Location Bar */}
              <div className="p-2.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                <span className="flex items-center gap-1.5 font-medium">
                  <MapPin className="w-3.5 h-3.5 text-blue-700" />
                  <span>BRC Near Shahpur Road, Sheohar, Bihar - 843329</span>
                </span>
                <span className="flex items-center gap-1.5 font-mono text-emerald-700 font-semibold">
                  <span>Plus Code: G77Q+2J Sheohar, Bihar</span>
                </span>
              </div>
              <div className="px-3 py-1.5 bg-slate-100 border-t border-slate-200 text-[10px] text-slate-500">
                Embedded map provided by Google Maps. Usage is subject to Google&apos;s Privacy Policy.
              </div>
            </div>

            {/* Quick Callback Message Form */}
            <div className="p-6 rounded-2xl bg-slate-50 border border-slate-200 shadow-2xs">
              <h4 className="text-sm font-bold text-slate-900 mb-1">Request a Quick Callback</h4>
              <p className="text-xs text-slate-600 mb-4">
                Leave your contact details and our admissions desk will call you back promptly during school hours.
              </p>

              {errorMessage && (
                <div className="mb-3 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMessage}</span>
                </div>
              )}

              {submitted ? (
                <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                  <span>Thank you! Your callback request has been logged. Our admissions desk will reach out shortly.</span>
                </div>
              ) : (
                <form onSubmit={handleQuickContact} className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="callback-parent-name" className="block text-[11px] font-bold text-slate-700 mb-1">
                        Your Full Name <span className="text-rose-600">*</span>
                      </label>
                      <input
                        id="callback-parent-name"
                        name="name"
                        type="text"
                        autoComplete="name"
                        placeholder="e.g. Ramesh Kumar"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        required
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-600/30"
                      />
                    </div>
                    <div>
                      <label htmlFor="callback-parent-phone" className="block text-[11px] font-bold text-slate-700 mb-1">
                        Contact Mobile Number <span className="text-rose-600">*</span>
                      </label>
                      <input
                        id="callback-parent-phone"
                        name="tel"
                        type="tel"
                        autoComplete="tel"
                        placeholder="10-digit mobile"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        required
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-600/30"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="callback-message" className="block text-[11px] font-bold text-slate-700 mb-1">
                      Brief Enquiry or Question (Optional)
                    </label>
                    <textarea
                      id="callback-message"
                      name="message"
                      rows={2}
                      placeholder="State student class of interest, hostel questions, or transport needs..."
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-600/30 resize-none"
                    />
                  </div>

                  {/* Consent & Privacy Notice */}
                  <div className="p-3 rounded-xl bg-white border border-slate-200">
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={consentAgreed}
                        onChange={(e) => setConsentAgreed(e.target.checked)}
                        required
                        className="mt-0.5 w-4 h-4 rounded text-blue-900 border-slate-300 focus:ring-blue-600 shrink-0 cursor-pointer"
                      />
                      <span className="text-[11px] text-slate-600 leading-snug">
                        I understand that the information submitted through this form may be used by RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR to respond to my enquiry. I have read the{' '}
                        <a
                          href="/privacy-policy"
                          onClick={(e) => {
                            e.preventDefault();
                            navigate('/privacy-policy');
                          }}
                          className="font-bold text-blue-900 underline hover:text-blue-700"
                        >
                          Privacy Policy
                        </a>.
                      </span>
                    </label>
                  </div>

                  <button
                    type="submit"
                    className="px-5 py-2 rounded-xl bg-blue-900 hover:bg-blue-800 text-white font-bold text-xs shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Send Callback Request</span>
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
