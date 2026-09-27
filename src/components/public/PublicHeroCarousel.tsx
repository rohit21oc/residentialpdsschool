import React, { useState, useEffect, useRef } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  Sparkles,
  Award,
  LogIn,
  Building,
} from 'lucide-react';
import { PublicHeroSlide } from '../../types';

interface PublicHeroCarouselProps {
  slides?: PublicHeroSlide[];
  onOpenEnquiry: () => void;
  onGoToResults: () => void;
  onGoToLogin: () => void;
  onExploreFacilities: () => void;
}

export const PublicHeroCarousel: React.FC<PublicHeroCarouselProps> = ({
  slides: propSlides,
  onOpenEnquiry,
  onGoToResults,
  onGoToLogin,
  onExploreFacilities,
}) => {
  const slides = propSlides || [];
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [imageErrors, setImageErrors] = useState<Record<string, boolean>>({});
  const timerRef = useRef<any>(null);
  const touchStartXRef = useRef<number | null>(null);

  // Helper to extract image URL safely from various schema possibilities
  const getSlideImageUrl = (slide: PublicHeroSlide): string => {
    return slide.imageUrl || slide.image || (slide as any).desktopImage || (slide as any).photo || '';
  };

  // Preload all slides eagerly to guarantee no white/blank frames during transition
  useEffect(() => {
    if (!slides || slides.length === 0) return;
    slides.forEach((slide) => {
      const src = getSlideImageUrl(slide);
      if (src && !src.startsWith('data:')) {
        const img = new Image();
        img.src = src;
      }
    });
  }, [slides]);

  // Safe index validation
  const safeIndex = slides.length > 0 && currentIndex >= 0 && currentIndex < slides.length ? currentIndex : 0;

  const nextSlide = () => {
    if (slides.length <= 1) return;
    setCurrentIndex((prev) => (prev + 1) % slides.length);
  };

  const prevSlide = () => {
    if (slides.length <= 1) return;
    setCurrentIndex((prev) => (prev - 1 + slides.length) % slides.length);
  };

  useEffect(() => {
    if (!isPaused && slides.length > 1) {
      timerRef.current = setInterval(() => {
        nextSlide();
      }, 5500);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isPaused, currentIndex, slides.length]);

  // Keyboard navigation support
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') prevSlide();
      else if (e.key === 'ArrowRight') nextSlide();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [slides.length]);

  // Touch swipe support for mobile
  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartXRef.current = e.touches[0].clientX;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartXRef.current === null) return;
    const touchEndX = e.changedTouches[0].clientX;
    const diff = touchStartXRef.current - touchEndX;
    if (Math.abs(diff) > 40) {
      if (diff > 0) nextSlide();
      else prevSlide();
    }
    touchStartXRef.current = null;
  };

  const handleAction = (action?: string) => {
    if (action === 'enquiry') onOpenEnquiry();
    else if (action === 'results') onGoToResults();
    else if (action === 'login') onGoToLogin();
    else if (action === 'facilities') onExploreFacilities();
  };

  if (slides.length === 0) {
    return (
      <section
        className="relative overflow-hidden bg-[#051437] text-white w-full select-none"
        aria-label="Institutional Showcase"
      >
        <div className="relative min-h-[480px] sm:min-h-[520px] md:min-h-[560px] flex items-center justify-center">
          <div className="absolute inset-0 bg-gradient-to-br from-[#051437] via-[#0B1F4B] to-[#123B8C] opacity-95" />
          <div className="relative z-20 max-w-4xl mx-auto px-4 sm:px-6 py-16 text-center space-y-6">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/10 border border-[#D9A441]/40 text-[#F3D27A] text-xs font-bold tracking-wide backdrop-blur-xs">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Affiliation Code: 10030206405 | Sheohar, Bihar</span>
            </div>
            <h1 className="text-3xl sm:text-5xl md:text-6xl font-black text-white tracking-tight leading-tight uppercase font-heading">
              Residential PDS Public School
            </h1>
            <p className="text-sm sm:text-base md:text-lg text-slate-200 max-w-2xl mx-auto leading-relaxed">
              Holistic English-medium schooling blending rigorous academic curriculum, moral integrity, modern laboratories, and complete residential boarding in Sheohar, Bihar.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-4">
              <button
                type="button"
                onClick={onOpenEnquiry}
                className="px-6 py-3 rounded-xl bg-[#123B8C] hover:bg-[#1D5FD1] text-white text-xs sm:text-sm font-bold uppercase tracking-wider transition-all shadow-lg shadow-blue-900/50 hover:scale-105 cursor-pointer flex items-center gap-2"
              >
                <span>ADMISSION ENQUIRY</span>
                <GraduationCap className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onExploreFacilities}
                className="px-6 py-3 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs sm:text-sm font-bold uppercase tracking-wider transition-all backdrop-blur-xs cursor-pointer flex items-center gap-2"
              >
                <span>EXPLORE CAMPUS</span>
                <Building className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onGoToResults}
                className="px-6 py-3 rounded-xl bg-[#D9A441] hover:bg-[#E5B555] text-slate-950 text-xs sm:text-sm font-bold uppercase tracking-wider transition-all shadow-md hover:scale-105 cursor-pointer flex items-center gap-2"
              >
                <span>CHECK RESULTS</span>
                <Award className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  const currentSlide = slides[safeIndex];

  return (
    <section
      className="relative overflow-hidden bg-[#051437] text-white w-full select-none"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocus={() => setIsPaused(true)}
      onBlur={() => setIsPaused(false)}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      aria-label="Campus Hero Showcase"
    >
      {/* Container maintaining clean aspect ratio: 16:7 on desktop, 16:8 on tablet, 4:4.5 on mobile */}
      <div className="relative min-h-[520px] sm:min-h-[580px] md:min-h-[620px] lg:min-h-[660px] flex items-center">
        {/* Crisp Photographic Slides with subtle directional gradient keeping the photo visible */}
        {slides.map((slide, idx) => {
          const isCurrent = idx === safeIndex;
          const imageSrc = getSlideImageUrl(slide);
          const hasError = imageErrors[slide.id];

          return (
            <div
              key={slide.id}
              aria-hidden={!isCurrent}
              className={`absolute inset-0 transition-opacity duration-700 ease-in-out will-change-[opacity] ${
                isCurrent ? 'opacity-100 z-10' : 'opacity-0 z-0 pointer-events-none'
              }`}
            >
              {/* Slide photograph or clean school brand fallback */}
              {!hasError && imageSrc ? (
                <img
                  src={imageSrc}
                  alt={`${slide.title} - RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR`}
                  className="w-full h-full object-cover object-center select-none"
                  loading="eager"
                  decoding="async"
                  onError={() => {
                    setImageErrors((prev) => ({ ...prev, [slide.id]: true }));
                  }}
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-[#051437] via-[#0B1F4B] to-[#051437] flex items-center justify-center">
                  <div className="text-center p-6 max-w-md space-y-3 opacity-80">
                    <div className="w-16 h-16 mx-auto rounded-2xl bg-white/10 border border-[#D9A441]/40 flex items-center justify-center backdrop-blur-xs">
                      <GraduationCap className="w-8 h-8 text-[#F3D27A]" />
                    </div>
                    <p className="text-xs font-bold text-[#F3D27A] uppercase tracking-wider">
                      {slide.badge || 'Residential PDS Public School Sheohar'}
                    </p>
                    <p className="text-sm font-semibold text-white/90">{slide.title}</p>
                  </div>
                </div>
              )}

              {/* Directional gradient overlay: Left readable, Right 50-60% clear and pristine */}
              <div
                className="absolute inset-0 pointer-events-none"
                style={{
                  background:
                    'linear-gradient(to right, rgba(5, 20, 55, 0.78) 0%, rgba(5, 20, 55, 0.52) 38%, rgba(5, 20, 55, 0.20) 70%, rgba(5, 20, 55, 0.05) 100%)',
                }}
              />

              {/* Subtle bottom vignette to transition smoothly to next section */}
              <div
                className="absolute inset-x-0 bottom-0 h-28 pointer-events-none"
                style={{
                  background:
                    'linear-gradient(to top, rgba(5, 20, 55, 0.70) 0%, transparent 100%)',
                }}
              />
            </div>
          );
        })}

        {/* Content Container (High contrast, elegant typography, text shadow) */}
        <div className="relative z-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20 w-full">
          <div className="max-w-2xl lg:max-w-3xl space-y-4 sm:space-y-5 text-left">
            {/* Small Gold Eyebrow */}
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#0B1F4B]/80 border border-[#D9A441]/50 backdrop-blur-xs shadow-sm">
              <span className="w-1.5 h-1.5 rounded-full bg-[#D9A441] animate-pulse" />
              <span className="text-[#F3D27A] text-[11px] sm:text-xs font-bold tracking-wider uppercase font-sans">
                RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR
              </span>
            </div>

            {/* Main Slide Heading with subtle text shadow */}
            <h1
              className="text-3xl sm:text-4xl md:text-5xl lg:text-6xl font-extrabold tracking-tight text-white leading-[1.1] font-heading"
              style={{
                textShadow: '0 2px 10px rgba(0,0,0,0.35)',
              }}
            >
              {currentSlide.title}
            </h1>

            {/* Subheading: high contrast readable text */}
            <p
              className="text-sm sm:text-base md:text-lg text-slate-100/95 leading-relaxed max-w-xl font-normal"
              style={{
                textShadow: '0 1px 6px rgba(0,0,0,0.3)',
              }}
            >
              {currentSlide.subtitle}
            </p>

            {/* CTAs with hover translation and shadow */}
            <div className="flex flex-wrap items-center gap-3 pt-3 sm:pt-4">
              {/* Primary Button */}
              <button
                type="button"
                onClick={() => handleAction(currentSlide.primaryCtaAction)}
                className="px-6 py-3.5 rounded-xl bg-gradient-to-r from-[#123B8C] via-[#1D5FD1] to-[#123B8C] hover:from-[#1D5FD1] hover:to-[#123B8C] text-white text-xs sm:text-sm font-bold tracking-wide shadow-md shadow-blue-900/40 border border-[#1D5FD1]/50 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg flex items-center gap-2 cursor-pointer uppercase"
              >
                <Sparkles className="w-4 h-4 text-[#F3D27A]" />
                <span>{currentSlide.primaryCtaText}</span>
              </button>

              {/* Secondary Button: Outline with white border */}
              <button
                type="button"
                onClick={() => handleAction(currentSlide.secondaryCtaAction)}
                className="px-6 py-3.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs sm:text-sm font-bold tracking-wide border border-white/60 hover:border-white backdrop-blur-xs transition-all duration-300 hover:-translate-y-0.5 hover:shadow-md flex items-center gap-2 cursor-pointer uppercase"
              >
                {currentSlide.secondaryCtaAction === 'results' ? (
                  <Award className="w-4 h-4 text-[#F3D27A]" />
                ) : (
                  <Building className="w-4 h-4 text-white" />
                )}
                <span>{currentSlide.secondaryCtaText}</span>
              </button>
            </div>

            {/* Key Trust Pillars */}
            <div className="pt-6 sm:pt-8 grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 border-t border-white/15">
              <div>
                <div className="text-xl sm:text-2xl font-black text-[#F3D27A] font-heading">
                  Nursery–8th
                </div>
                <div className="text-[11px] text-slate-200 font-medium">CBSE Pattern</div>
              </div>
              <div>
                <div className="text-xl sm:text-2xl font-black text-white font-heading">1000+</div>
                <div className="text-[11px] text-slate-200 font-medium">Students Enrolled</div>
              </div>
              <div>
                <div className="text-xl sm:text-2xl font-black text-[#F3D27A] font-heading">50+</div>
                <div className="text-[11px] text-slate-200 font-medium">Qualified Educators</div>
              </div>
              <div>
                <div className="text-xl sm:text-2xl font-black text-white font-heading">24×7</div>
                <div className="text-[11px] text-slate-200 font-medium">Hostel Care & Safety</div>
              </div>
            </div>
          </div>
        </div>

        {/* Previous Slide Button */}
        <button
          type="button"
          onClick={prevSlide}
          aria-label="Previous Slide"
          className="absolute left-3 sm:left-6 top-1/2 -translate-y-1/2 z-30 w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-[#0B1F4B]/70 hover:bg-[#0B1F4B] text-white flex items-center justify-center border border-white/20 backdrop-blur-xs transition-all duration-200 hover:scale-105 cursor-pointer shadow-md"
        >
          <ChevronLeft className="w-5 h-5 text-white" />
        </button>

        {/* Next Slide Button */}
        <button
          type="button"
          onClick={nextSlide}
          aria-label="Next Slide"
          className="absolute right-3 sm:right-6 top-1/2 -translate-y-1/2 z-30 w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-[#0B1F4B]/70 hover:bg-[#0B1F4B] text-white flex items-center justify-center border border-white/20 backdrop-blur-xs transition-all duration-200 hover:scale-105 cursor-pointer shadow-md"
        >
          <ChevronRight className="w-5 h-5 text-white" />
        </button>

        {/* Slide Indicators (Dots) */}
        <div className="absolute bottom-5 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2">
          {slides.map((_, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => setCurrentIndex(idx)}
              aria-label={`Go to slide ${idx + 1}`}
              className={`h-2 rounded-full transition-all duration-300 cursor-pointer ${
                idx === safeIndex
                  ? 'w-8 bg-[#D9A441] shadow-xs'
                  : 'w-2.5 bg-white/40 hover:bg-white/70'
              }`}
            />
          ))}
        </div>
      </div>
    </section>
  );
};
