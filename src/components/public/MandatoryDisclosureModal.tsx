import React from 'react';
import { X, ShieldCheck, FileText, CheckCircle2, Building, Calendar, ExternalLink } from 'lucide-react';

interface MandatoryDisclosureModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const MandatoryDisclosureModal: React.FC<MandatoryDisclosureModalProps> = ({
  isOpen,
  onClose,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl max-w-3xl w-full p-6 shadow-2xl border border-slate-200 max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-start justify-between pb-4 border-b border-slate-200 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-900 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-black text-slate-900">
                Mandatory Public Disclosure (SARAS Compliant)
              </h3>
              <p className="text-xs text-slate-500">
                RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR • Affiliation Code: 10030206405
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center shrink-0 cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="overflow-y-auto py-4 space-y-6 text-xs text-slate-700">
          {/* General Information Table */}
          <div>
            <h4 className="font-bold text-slate-900 text-sm mb-2 flex items-center gap-1.5">
              <Building className="w-4 h-4 text-blue-700" />
              <span>A: General Information</span>
            </h4>
            <div className="rounded-xl border border-slate-200 overflow-hidden">
              <table className="w-full text-left text-xs">
                <tbody className="divide-y divide-slate-200">
                  <tr className="bg-slate-50">
                    <td className="p-2.5 font-bold text-slate-700 w-1/3">Name of the School</td>
                    <td className="p-2.5 font-bold text-slate-900">RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR</td>
                  </tr>
                  <tr>
                    <td className="p-2.5 font-bold text-slate-700">Affiliation Number / Code</td>
                    <td className="p-2.5 font-mono font-bold text-blue-700">10030206405</td>
                  </tr>
                  <tr className="bg-slate-50">
                    <td className="p-2.5 font-bold text-slate-700">School Code</td>
                    <td className="p-2.5 font-mono">6405 / SHEOHAR</td>
                  </tr>
                  <tr>
                    <td className="p-2.5 font-bold text-slate-700">Complete Address with PIN</td>
                    <td className="p-2.5">BRC Near Shahpur Road, Sheohar, Bihar - 843329</td>
                  </tr>
                  <tr className="bg-slate-50">
                    <td className="p-2.5 font-bold text-slate-700">Principal Name & Qualification</td>
                    <td className="p-2.5">Academic Head, M.Sc., B.Ed.</td>
                  </tr>
                  <tr>
                    <td className="p-2.5 font-bold text-slate-700">School Contact Email</td>
                    <td className="p-2.5 font-mono text-blue-700">residentialpdspublicschool@gmail.com</td>
                  </tr>
                  <tr className="bg-slate-50">
                    <td className="p-2.5 font-bold text-slate-700">Contact Numbers & Helpline</td>
                    <td className="p-2.5 font-mono font-bold text-slate-900">
                      9507595491 | 8271676713 (Helpline: 06222796505)
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Compliance & Certificates */}
          <div>
            <h4 className="font-bold text-slate-900 text-sm mb-2 flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-emerald-700" />
              <span>B: Statutory Documents & Information</span>
            </h4>
            <div className="space-y-2">
              {[
                { title: 'Affiliation & Upgradation Letter from Board', status: 'Compliant & Verified' },
                { title: 'Societies / Trust Registration Certificate', status: 'Active & Verified' },
                { title: 'No Objection Certificate (NOC) from State Govt.', status: 'Obtained & Valid' },
                { title: 'Building Safety Certificate from Competent Authority', status: 'Certified Safe' },
                { title: 'Fire Safety Certificate from Fire Services Dept.', status: 'Valid & Inspected' },
                { title: 'Safe Drinking Water & Sanitary Conditions Certificate', status: 'Certified Hygienic (RO Water)' },
                { title: 'Fee Structure of the School', status: 'Transparent Annual Schedule Published' },
                { title: 'Academic Calendar & List of School Management Committee', status: 'Updated for 2026-27' },
              ].map((doc, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between p-2.5 rounded-lg border border-slate-200 bg-slate-50"
                >
                  <span className="font-medium text-slate-800">{doc.title}</span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{doc.status}</span>
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Infrastructure Stats */}
          <div>
            <h4 className="font-bold text-slate-900 text-sm mb-2 flex items-center gap-1.5">
              <Building className="w-4 h-4 text-indigo-700" />
              <span>C: Campus & Infrastructure Details</span>
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <span className="text-[10px] text-slate-500 uppercase block">Total Campus Area</span>
                <span className="font-bold text-slate-900">Over 2.5 Acres</span>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <span className="text-[10px] text-slate-500 uppercase block">Total Classrooms</span>
                <span className="font-bold text-slate-900">25+ Smart Classrooms</span>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <span className="text-[10px] text-slate-500 uppercase block">Science & IT Labs</span>
                <span className="font-bold text-slate-900">4 Dedicated Labs</span>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <span className="text-[10px] text-slate-500 uppercase block">Residential Hostel</span>
                <span className="font-bold text-slate-900">Separate Boys & Girls</span>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <span className="text-[10px] text-slate-500 uppercase block">Internet & CCTV</span>
                <span className="font-bold text-slate-900">Full Campus Wi-Fi & 24×7 CCTV</span>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <span className="text-[10px] text-slate-500 uppercase block">Transport Fleet</span>
                <span className="font-bold text-slate-900">GPS Enabled Buses</span>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="pt-4 border-t border-slate-200 flex items-center justify-between shrink-0">
          <span className="text-[11px] text-slate-500">
            For inspection verification, contact the school office: 9507595491 | 8271676713 (Helpline: 06222796505)
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-slate-900 text-white font-bold text-xs hover:bg-slate-800 transition-colors cursor-pointer"
          >
            Close Disclosure
          </button>
        </div>
      </div>
    </div>
  );
};
