import React from 'react';
import { ShieldCheck, Phone, Mail, Award, Clock, FileText, LogIn } from 'lucide-react';
import { SchoolSettings } from '../../types';
import { affiliationText, schoolIdentity } from '../../utils/schoolIdentity';

interface PublicTopBarProps {
  settings?: SchoolSettings;
  onGoToResults: () => void;
  onOpenMandatoryDisclosure: () => void;
  onGoToLogin?: () => void;
}

export const PublicTopBar: React.FC<PublicTopBarProps> = ({
  settings,
  onGoToResults,
  onOpenMandatoryDisclosure,
  onGoToLogin,
}) => {
  // Saved School Settings only; a part that is not saved is simply not shown.
  const sid = schoolIdentity(settings);
  const headerContacts = sid.phones;
  const email = sid.email;
  const affiliationCode = sid.affiliationNo;

  return (
    <div className="bg-[#0B1F4B] text-slate-200 text-xs py-2 px-3 sm:px-6 border-b border-[#123B8C]/60 select-none">
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-y-1.5 gap-x-4">
        {/* Left Side: Affiliation Code */}
        <div className="flex items-center gap-2 text-[11px] sm:text-xs">
          {affiliationCode && (
            <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[#123B8C]/80 border border-[#1D5FD1]/40 text-white font-medium shadow-2xs">
              <ShieldCheck className="w-3.5 h-3.5 text-[#D9A441] shrink-0" />
              <span className="text-slate-300">{sid.board ? `${sid.board} ` : ''}Affiliation Code:</span>
              <strong className="text-[#F3D27A] font-bold tracking-wide font-mono">{affiliationCode}</strong>
            </div>
          )}
          <div className="hidden lg:flex items-center gap-1 text-slate-400 text-[11px] ml-2">
            <Clock className="w-3 h-3 text-slate-400" />
            <span>Mon - Sat: 7:30 AM – 4:30 PM</span>
          </div>
        </div>

        {/* Center/Right: Header Contacts ONLY & Email */}
        <div className="flex items-center gap-3 sm:gap-4 text-[11px] sm:text-xs text-slate-300">
          <div className="flex items-center gap-1.5 text-white font-medium">
            <Phone className="w-3.5 h-3.5 text-[#D9A441] shrink-0" />
            <a
              href={`tel:${headerContacts[0]}`}
              className="hover:text-[#F3D27A] transition-colors font-semibold tracking-wide"
              title={`Call ${headerContacts[0]}`}
            >
              {headerContacts[0]}
            </a>
            {headerContacts[1] && (
              <>
                <span className="text-slate-500 font-normal">|</span>
                <a
                  href={`tel:${headerContacts[1]}`}
                  className="hover:text-[#F3D27A] transition-colors font-semibold tracking-wide"
                  title={`Call ${headerContacts[1]}`}
                >
                  {headerContacts[1]}
                </a>
              </>
            )}
          </div>

          {email && (
            <a
              href={`mailto:${email}`}
              className="hidden md:flex items-center gap-1.5 text-slate-300 hover:text-white transition-colors"
              title={`Email: ${email}`}
            >
              <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="truncate max-w-[240px]">{email}</span>
            </a>
          )}

          {/* Right Action Links */}
          <div className="flex items-center gap-2.5 sm:gap-3 pl-2 sm:pl-3 border-l border-slate-700/80">
            <button
              type="button"
              onClick={onGoToResults}
              className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-semibold text-[#F3D27A] hover:text-white transition-colors cursor-pointer"
            >
              <Award className="w-3.5 h-3.5 text-[#D9A441] shrink-0" />
              <span className="hover:underline">Check Result</span>
            </button>

            <span className="text-slate-600 hidden sm:inline">|</span>

            <button
              type="button"
              onClick={onOpenMandatoryDisclosure}
              className="hidden sm:inline-flex items-center gap-1 text-[11px] sm:text-xs text-slate-300 hover:text-white transition-colors cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="hover:underline">Mandatory Disclosure</span>
            </button>

            {onGoToLogin && (
              <>
                <span className="text-slate-600 hidden sm:inline">|</span>
                <button
                  type="button"
                  onClick={onGoToLogin}
                  className="hidden sm:inline-flex items-center gap-1 text-[11px] sm:text-xs text-slate-200 hover:text-[#F3D27A] font-medium transition-colors cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>Portal Login</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
