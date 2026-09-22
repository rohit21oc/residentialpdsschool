import React, { useState, useEffect, useMemo } from 'react';
import {
  Building,
  Home,
  Bus,
  FlaskConical,
  Laptop,
  BookOpen,
  Trophy,
  ShieldCheck,
  CheckCircle2,
  X,
  ChevronRight,
  Sparkles,
} from 'lucide-react';
import { PublicFacility } from '../../types';
import { api } from '../../services/api';

interface PublicFacilitiesSectionProps {
  onOpenEnquiry: () => void;
}

export const PublicFacilitiesSection: React.FC<PublicFacilitiesSectionProps> = ({
  onOpenEnquiry,
}) => {
  const [facilities, setFacilities] = useState<PublicFacility[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [activeFacility, setActiveFacility] = useState<PublicFacility | null>(null);

  useEffect(() => {
    let isMounted = true;
    api.getFacilities().then((data) => {
      if (isMounted && Array.isArray(data) && data.length > 0) {
        setFacilities(data);
      }
    });
    return () => {
      isMounted = false;
    };
  }, []);

  const categories = ['ALL', 'RESIDENTIAL', 'LABORATORY', 'ACADEMIC', 'SPORTS', 'TRANSPORT'];

  const filteredFacilities = useMemo(() => {
    if (selectedCategory === 'ALL') return facilities;
    return facilities.filter((f) => f.category === selectedCategory);
  }, [facilities, selectedCategory]);

  return (
    <section id="facilities" className="py-16 sm:py-24 bg-slate-50 border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        {/* Header */}
        <div className="text-center max-w-3xl mx-auto mb-12 space-y-3">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-200 text-xs font-bold uppercase tracking-wider">
            <Building className="w-3.5 h-3.5 text-emerald-700" />
            <span>Infrastructure & Campus Life</span>
          </div>
          <h2 className="text-2xl sm:text-4xl font-black text-slate-900 tracking-tight">
            World-Class Campus Facilities & Residential Care
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            From modern science and computer laboratories to safe residential boarding and GPS-enabled school buses, we provide an environment where children thrive securely.
          </p>

          {/* Filter Categories */}
          <div className="flex flex-wrap items-center justify-center gap-1.5 pt-3">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  selectedCategory === cat
                    ? 'bg-blue-900 text-white shadow-xs'
                    : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Facilities Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredFacilities.map((fac) => (
            <div
              key={fac.id}
              onClick={() => setActiveFacility(fac)}
              className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs hover:shadow-lg hover:border-blue-300 transition-all duration-200 flex flex-col justify-between cursor-pointer group"
            >
              <div>
                <div className="relative h-48 overflow-hidden bg-slate-100">
                  <img
                    src={fac.imageUrl}
                    alt={fac.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                  <span className="absolute top-3 left-3 px-2.5 py-1 rounded-md text-[11px] font-bold uppercase tracking-wider bg-slate-900/80 text-white backdrop-blur-xs">
                    {fac.category}
                  </span>
                </div>

                <div className="p-5 space-y-2.5">
                  <h3 className="text-base sm:text-lg font-bold text-slate-900 group-hover:text-blue-900 transition-colors">
                    {fac.title}
                  </h3>
                  <p className="text-xs text-slate-600 line-clamp-3 leading-relaxed">
                    {fac.description}
                  </p>

                  <div className="pt-2">
                    <div className="flex flex-wrap gap-1.5">
                      {fac.features?.slice(0, 3).map((feat, fIdx) => (
                        <span
                          key={fIdx}
                          className="px-2 py-0.5 rounded-md bg-slate-100 text-[11px] font-medium text-slate-700"
                        >
                          {feat}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <div className="p-5 pt-0 border-t border-slate-100 mt-2 flex items-center justify-between text-xs text-blue-700 font-bold group-hover:text-blue-900">
                <span>View Details & Amenities</span>
                <ChevronRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </div>
            </div>
          ))}
        </div>

        {/* Residential Highlight Banner */}
        <div className="mt-12 p-6 sm:p-8 rounded-2xl bg-gradient-to-r from-blue-950 to-indigo-950 text-white grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-8 space-y-3">
            <span className="text-xs font-bold text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
              <Home className="w-4 h-4" />
              <span>Full Residential Boarding Care</span>
            </span>
            <h3 className="text-xl sm:text-2xl font-black">
              Safe, Caring & Disciplined Hostel for Boys and Girls
            </h3>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Equipped with round-the-clock wardens, supervised evening prep sessions, 100% CCTV perimeter safety, pure RO drinking water, hygienic mess dining, and medical checkups.
            </p>
          </div>

          <div className="lg:col-span-4 flex justify-center lg:justify-end">
            <button
              type="button"
              onClick={onOpenEnquiry}
              className="px-6 py-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs sm:text-sm shadow-lg shadow-amber-400/20 transition-all cursor-pointer whitespace-nowrap"
            >
              Enquire for Hostel Admission
            </button>
          </div>
        </div>
      </div>

      {/* Facility Detail Modal */}
      {activeFacility && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl max-w-2xl w-full overflow-hidden shadow-2xl border border-slate-200 max-h-[90vh] flex flex-col">
            <div className="relative h-60 bg-slate-100 shrink-0">
              <img
                src={activeFacility.imageUrl}
                alt={activeFacility.title}
                className="w-full h-full object-cover"
              />
              <button
                type="button"
                onClick={() => setActiveFacility(null)}
                className="absolute top-3 right-3 w-8 h-8 rounded-full bg-slate-900/70 hover:bg-slate-900 text-white flex items-center justify-center cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
              <span className="absolute bottom-3 left-3 px-3 py-1 rounded-md text-xs font-bold bg-blue-900 text-white shadow-xs uppercase">
                {activeFacility.category}
              </span>
            </div>

            <div className="p-6 space-y-4 overflow-y-auto">
              <h3 className="text-xl font-black text-slate-900">{activeFacility.title}</h3>
              <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                {activeFacility.description}
              </p>

              <div>
                <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-2">
                  Key Amenities & Equipment:
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {activeFacility.features?.map((feat, idx) => (
                    <div
                      key={idx}
                      className="flex items-center gap-2 p-2 rounded-lg bg-slate-50 border border-slate-150 text-xs text-slate-800"
                    >
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>{feat}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-between shrink-0">
              <span className="text-xs text-slate-500">Available to enrolled students</span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setActiveFacility(null)}
                  className="px-4 py-2 rounded-xl bg-slate-200 text-slate-800 text-xs font-bold hover:bg-slate-300 transition-colors cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveFacility(null);
                    onOpenEnquiry();
                  }}
                  className="px-4 py-2 rounded-xl bg-blue-900 text-white text-xs font-bold hover:bg-blue-800 transition-colors cursor-pointer"
                >
                  Admission Enquiry
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
