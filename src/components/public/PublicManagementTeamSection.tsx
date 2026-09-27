import React, { useState, useEffect } from 'react';
import {
  Users,
  ChevronLeft,
  ChevronRight,
  ArrowRight,
  Sparkles,
  Quote,
  Building,
  GraduationCap,
} from 'lucide-react';
import { PublicLeadershipProfile } from '../../types';
import { api } from '../../services/api';
import { PublicManagementProfileModal } from './PublicManagementProfileModal';

interface PublicManagementTeamSectionProps {
  initialMembers?: PublicLeadershipProfile[];
  onOpenProfile?: (id: string) => void;
}

export const PublicManagementTeamSection: React.FC<PublicManagementTeamSectionProps> = ({
  initialMembers,
  onOpenProfile,
}) => {
  const [members, setMembers] = useState<PublicLeadershipProfile[]>(initialMembers || []);
  const [isLoading, setIsLoading] = useState(!initialMembers || initialMembers.length === 0);
  const [activeProfile, setActiveProfile] = useState<PublicLeadershipProfile | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);

  // Fetch leadership profiles dynamically
  useEffect(() => {
    let isMounted = true;
    const loadMembers = async () => {
      try {
        const data = await api.getLeadership();
        if (isMounted) {
          // Sort by display order, only active members
          const sorted = (data || [])
            .filter((m) => m.isActive !== false && m.active !== false && m.showOnWebsite !== false)
            .sort((a, b) => (Number(a.displayOrder) || 0) - (Number(b.displayOrder) || 0));
          setMembers(sorted);
        }
      } catch (err) {
        console.warn('Could not load management team:', err);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    loadMembers();
    return () => {
      isMounted = false;
    };
  }, []);

  // Listen for direct URL navigation /management/:id
  useEffect(() => {
    const handleUrlHashOrPath = () => {
      const pathname = window.location.pathname;
      const hash = window.location.hash;
      let targetId: string | null = null;

      if (pathname.startsWith('/management/')) {
        targetId = pathname.replace('/management/', '').trim();
      } else if (pathname.startsWith('/leadership/')) {
        targetId = pathname.replace('/leadership/', '').trim();
      } else if (hash.startsWith('#management-profile-')) {
        targetId = hash.replace('#management-profile-', '').trim();
      }

      if (targetId && members.length > 0) {
        const found =
          members.find(
            (m) =>
              m.id === targetId ||
              m.id.toLowerCase() === targetId.toLowerCase() ||
              m.id.toLowerCase() === `lead-${targetId.toLowerCase()}` ||
              m.id.endsWith(`-${targetId}`)
          ) ||
          (() => {
            const idx = parseInt(targetId, 10);
            return !isNaN(idx) && idx >= 1 && idx <= members.length ? members[idx - 1] : null;
          })();
        if (found) {
          setActiveProfile(found);
        }
      }
    };

    handleUrlHashOrPath();
    window.addEventListener('popstate', handleUrlHashOrPath);
    return () => window.removeEventListener('popstate', handleUrlHashOrPath);
  }, [members]);

  const handleOpenMoreInfo = (member: PublicLeadershipProfile) => {
    setActiveProfile(member);
    if (onOpenProfile) {
      onOpenProfile(member.id);
    } else {
      window.history.pushState(null, '', `/management/${member.id}`);
    }
  };

  const handleCloseModal = () => {
    setActiveProfile(null);
    if (window.location.pathname.startsWith('/management/') || window.location.pathname.startsWith('/leadership/')) {
      window.history.pushState(null, '', '/#management-team');
    }
  };

  // Carousel controls (3 cards per screen on desktop)
  const itemsPerPage = 3;
  const maxPages = Math.ceil(members.length / itemsPerPage);
  const canGoPrev = currentIndex > 0;
  const canGoNext = currentIndex + itemsPerPage < members.length;

  const handlePrev = () => {
    setCurrentIndex((prev) => Math.max(0, prev - 1));
  };

  const handleNext = () => {
    setCurrentIndex((prev) => Math.min(members.length - itemsPerPage, prev + 1));
  };

  return (
    <section id="management-team" className="py-16 sm:py-20 bg-white border-b border-slate-200 scroll-mt-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-2">
          <div className="space-y-3 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-50 border border-blue-200 text-blue-900 text-xs font-bold tracking-wide">
              <Users className="w-3.5 h-3.5 text-blue-700" />
              <span>LEADERSHIP & GOVERNANCE</span>
            </div>
            <h2 className="text-3xl sm:text-4xl font-black text-slate-900 tracking-tight">
              Our Management Team
            </h2>
            <p className="text-slate-600 text-sm sm:text-base leading-relaxed">
              Meet the visionary educators and administrators steering Residential PDS Public School
              Sheohar towards scholastic distinction, character development, and holistic excellence.
            </p>
          </div>

          {/* Carousel Arrows (if > 3 members) */}
          {members.length > 3 && (
            <div className="flex items-center gap-2 self-start md:self-end">
              <button
                onClick={handlePrev}
                disabled={!canGoPrev}
                className="w-10 h-10 rounded-full border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center text-slate-700 shadow-2xs transition-colors cursor-pointer"
                aria-label="Previous management members"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                onClick={handleNext}
                disabled={!canGoNext}
                className="w-10 h-10 rounded-full border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center text-slate-700 shadow-2xs transition-colors cursor-pointer"
                aria-label="Next management members"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>
          )}
        </div>

        {/* Loading State */}
        {isLoading && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4 space-y-4 animate-pulse"
              >
                <div className="aspect-[4/5] bg-slate-200 rounded-xl" />
                <div className="h-5 bg-slate-200 rounded-md w-3/4" />
                <div className="h-4 bg-slate-200 rounded-md w-1/2" />
                <div className="h-10 bg-slate-200 rounded-xl w-full" />
              </div>
            ))}
          </div>
        )}

        {/* Empty State */}
        {!isLoading && members.length === 0 && (
          <div className="text-center py-16 px-4 rounded-3xl bg-slate-50 border border-dashed border-slate-300 max-w-lg mx-auto space-y-3">
            <Users className="w-12 h-12 text-slate-400 mx-auto" />
            <h3 className="text-lg font-bold text-slate-800">No Management Members Published</h3>
            <p className="text-xs text-slate-500">
              Profiles added via the administrative portal will appear here dynamically.
            </p>
          </div>
        )}

        {/* Responsive Grid / Cards Container */}
        {!isLoading && members.length > 0 && (
          <div className="space-y-8">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8">
              {members.map((member) => {
                const photoSrc = member.photo || member.photoUrl;
                const qualification = member.education || member.qualification;

                return (
                  <div
                    key={member.id}
                    className="group bg-white rounded-2xl sm:rounded-3xl border border-slate-200/90 hover:border-blue-400/80 shadow-xs hover:shadow-xl transition-all duration-300 flex flex-col justify-between overflow-hidden"
                  >
                    {/* Top: Portrait Photo Container (4:5 ratio) */}
                    <div className="relative aspect-[4/5] w-full bg-slate-100 overflow-hidden shrink-0">
                      {photoSrc ? (
                        <img
                          src={photoSrc}
                          alt={`${member.name} - ${member.role || 'Management Team Member'}, RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR`}
                          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                          referrerPolicy="no-referrer"
                          loading="lazy"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#123B8C] to-slate-900 text-amber-400 p-6 text-center">
                          <Building className="w-16 h-16 mb-2 opacity-40 text-white" />
                          <span className="text-3xl font-black">
                            {member.name
                              .split(' ')
                              .map((n) => n[0])
                              .join('')
                              .substring(0, 2)
                              .toUpperCase()}
                          </span>
                        </div>
                      )}

                      {/* Role Floating Badge */}
                      <div className="absolute top-3.5 left-3.5">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider bg-white/95 backdrop-blur-md text-[#123B8C] border border-blue-100 shadow-sm">
                          <Sparkles className="w-3 h-3 text-amber-500 shrink-0" />
                          <span>{member.designation}</span>
                        </span>
                      </div>

                      {/* Optional Quote overlay if available */}
                      {member.quote && (
                        <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-slate-950/90 via-slate-950/50 to-transparent p-4 text-white text-xs italic opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex items-start gap-2">
                          <Quote className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                          <span className="line-clamp-2">&quot;{member.quote}&quot;</span>
                        </div>
                      )}
                    </div>

                    {/* Bottom Content Area */}
                    <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between space-y-4">
                      <div className="space-y-2">
                        {/* Member Name */}
                        <h3 className="text-xl font-black text-slate-900 group-hover:text-[#123B8C] transition-colors tracking-tight">
                          {member.name}
                        </h3>

                        {/* Designation & Education */}
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                            {member.designation}
                          </span>
                          {qualification && (
                            <span className="inline-flex items-center gap-1 text-slate-500 font-medium truncate max-w-[200px]">
                              <GraduationCap className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span className="truncate">{qualification}</span>
                            </span>
                          )}
                        </div>

                        {/* Short Introduction if available */}
                        {member.shortBio && (
                          <p className="text-xs sm:text-sm text-slate-600 line-clamp-2 leading-relaxed pt-1">
                            {member.shortBio}
                          </p>
                        )}
                      </div>

                      {/* More Info Button */}
                      <button
                        onClick={() => handleOpenMoreInfo(member)}
                        className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-50 hover:bg-[#123B8C] text-slate-800 hover:text-white font-bold text-xs sm:text-sm border border-slate-200 hover:border-transparent transition-all duration-200 cursor-pointer group/btn shadow-2xs"
                        aria-label={`View full profile of ${member.name}`}
                      >
                        <span>More Info</span>
                        <ArrowRight className="w-4 h-4 transition-transform group-hover/btn:translate-x-1" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Pagination Dots indicator when there are multiple cards */}
            {members.length > 3 && (
              <div className="flex items-center justify-center gap-2 pt-4">
                {Array.from({ length: maxPages }).map((_, idx) => (
                  <button
                    key={idx}
                    onClick={() => setCurrentIndex(idx * itemsPerPage)}
                    className={`h-2.5 rounded-full transition-all cursor-pointer ${
                      Math.floor(currentIndex / itemsPerPage) === idx
                        ? 'w-8 bg-[#123B8C]'
                        : 'w-2.5 bg-slate-300 hover:bg-slate-400'
                    }`}
                    aria-label={`Go to page ${idx + 1}`}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Full Profile Modal */}
      <PublicManagementProfileModal
        member={activeProfile}
        isOpen={!!activeProfile}
        onClose={handleCloseModal}
      />
    </section>
  );
};
