import React, { useState } from 'react';
import {
  Award,
  Bell,
  BookOpen,
  Building,
  Bus,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  Compass,
  FileCheck,
  GraduationCap,
  HeartHandshake,
  Home,
  Info,
  LogIn,
  Mail,
  MapPin,
  Menu,
  MessageSquare,
  Phone,
  Send,
  ShieldCheck,
  Sparkles,
  Users,
  Utensils,
  Video,
  X,
} from 'lucide-react';
import { SchoolSettings } from '../../types';
import { api } from '../../services/api';
import { fileUploadService } from '../../services/fileUploadService';
import { getSchoolLogoSrc, handleLogoError } from '../../constants/schoolLogo';

interface PublicLandingPageProps {
  settings: SchoolSettings;
  onGoToLogin: () => void;
  onGoToResults: () => void;
}

export const PublicLandingPage: React.FC<PublicLandingPageProps> = ({
  settings,
  onGoToLogin,
  onGoToResults,
}) => {
  const notices = api.getNotices();

  // Navigation & Mobile drawer state
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Inquiry form state
  const [inquiryName, setInquiryName] = useState('');
  const [inquiryPhone, setInquiryPhone] = useState('');
  const [inquiryClass, setInquiryClass] = useState('Class 1');
  const [inquiryMessage, setInquiryMessage] = useState('');
  const [inquirySubmitted, setInquirySubmitted] = useState(false);

  const handleInquirySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inquiryName.trim() || !inquiryPhone.trim()) return;
    setInquirySubmitted(true);
    setTimeout(() => {
      setInquiryName('');
      setInquiryPhone('');
      setInquiryMessage('');
    }, 1000);
  };

  const navItems = [
    { label: 'Home', href: '#' },
    { label: 'About', href: '#about' },
    { label: 'Academics', href: '#academics' },
    { label: 'Admissions', href: '#admissions' },
    { label: 'Hostel & Facilities', href: '#facilities' },
    { label: 'Notices', href: '#notices' },
    { label: 'Campus', href: '#gallery' },
    { label: 'Contact', href: '#contact' },
  ];

  const handleNavClick = (href: string, e: React.MouseEvent) => {
    setMobileMenuOpen(false);
    if (href === '#') {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (href === '#notices') {
      e.preventDefault();
      const el = document.getElementById('notices') || document.querySelector('.bg-amber-50');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth' });
      }
    } else if (href === '#gallery') {
      e.preventDefault();
      const el = document.getElementById('gallery') || document.getElementById('campus');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth' });
      }
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 font-sans selection:bg-blue-600 selection:text-white">
      {/* Top Bar with Accreditation & Contact */}
      <div className="bg-slate-900 text-slate-300 text-xs py-1.5 px-3 sm:px-6 border-b border-slate-800">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-y-1.5 gap-x-3 text-[11px] sm:text-xs">
          {/* Left: Affiliation Code */}
          <div className="flex items-center gap-1.5 text-slate-300">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>
              Affiliation Code: <strong className="text-white font-semibold">10030206405</strong>
            </span>
          </div>

          {/* Right: Mobile & Check Exam Results */}
          <div className="flex items-center gap-3 sm:gap-4 ml-auto">
            <a
              href="tel:9507595491"
              className="flex items-center gap-1.5 text-slate-300 hover:text-white transition-colors"
            >
              <Phone className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>
                Mobile: <strong className="text-white font-semibold">95075 95491</strong>
              </span>
            </a>
            <span className="text-slate-600">|</span>
            <button
              onClick={onGoToResults}
              className="text-amber-300 hover:text-amber-200 font-bold underline transition-colors cursor-pointer"
            >
              Check Exam Results
            </button>
          </div>
        </div>
      </div>

      {/* Main Header / Navigation */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200 shadow-xs">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 sm:h-20 flex items-center justify-between gap-3">
          {/* Logo & School Details (Sharp, Vertically Centered) */}
          <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
            <div className="w-10 h-10 sm:w-12 sm:h-12 md:w-14 md:h-14 rounded-xl bg-white border border-slate-200/90 shadow-2xs flex items-center justify-center shrink-0 p-0.5 overflow-hidden">
              {settings.schoolLogo ? (
                <img
                  src={getSchoolLogoSrc(settings.schoolLogo)}
                  alt="RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR"
                  className="w-full h-full object-contain select-none"
                  referrerPolicy="no-referrer"
                  onError={handleLogoError}
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center bg-blue-900 text-amber-300 font-bold text-[10px] text-center">
                  <GraduationCap className="w-5 h-5 text-amber-400" />
                </div>
              )}
            </div>

            <div className="flex flex-col justify-center min-w-0">
              <h1 className="text-xs sm:text-sm md:text-base font-black tracking-tight text-slate-900 leading-tight uppercase truncate sm:whitespace-normal">
                RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR
              </h1>
              <p className="text-[9px] sm:text-[11px] text-slate-500 font-medium tracking-normal leading-tight mt-0.5 truncate sm:whitespace-normal">
                BRC Near Shahpur Road, Sheohar, Bihar - 843329
              </p>
            </div>
          </div>

          {/* Desktop Navigation Links (xl:flex) */}
          <nav className="hidden xl:flex items-center gap-5 2xl:gap-6 text-xs font-semibold text-slate-700 shrink-0">
            {navItems.map((item) => (
              <a
                key={item.label}
                href={item.href}
                onClick={(e) => handleNavClick(item.href, e)}
                className="hover:text-blue-700 transition-colors py-1 whitespace-nowrap"
              >
                {item.label}
              </a>
            ))}
          </nav>

          {/* Action CTAs & Mobile Hamburger Trigger */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            {/* Prominent Action Buttons - Desktop and Tablet */}
            <div className="hidden md:flex items-center gap-2">
              <button
                onClick={onGoToResults}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 text-xs font-bold transition-all shadow-2xs whitespace-nowrap cursor-pointer"
              >
                <Award className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span>Check Result</span>
              </button>

              <button
                id="landing-portal-login-btn"
                onClick={onGoToLogin}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-900 hover:bg-blue-800 text-white text-xs font-bold shadow-sm shadow-blue-900/20 transition-all whitespace-nowrap cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5 text-blue-200 shrink-0" />
                <span>Portal Login</span>
              </button>
            </div>

            {/* Hamburger Button (Mobile & Tablet < xl) */}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="xl:hidden inline-flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 transition-colors focus:outline-none cursor-pointer"
              aria-label={mobileMenuOpen ? 'Close Navigation Menu' : 'Open Navigation Menu'}
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Responsive Mobile & Tablet Navigation Menu */}
        {mobileMenuOpen && (
          <div className="xl:hidden bg-white border-b border-slate-200 shadow-xl transition-all">
            <div className="max-w-7xl mx-auto px-4 py-3.5 space-y-3">
              {/* Prominent action buttons on mobile */}
              <div className="grid grid-cols-2 gap-2 md:hidden">
                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onGoToResults();
                  }}
                  className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 text-xs font-bold shadow-2xs transition-colors"
                >
                  <Award className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span>Check Result</span>
                </button>

                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onGoToLogin();
                  }}
                  className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-blue-900 hover:bg-blue-800 text-white text-xs font-bold shadow-sm transition-colors"
                >
                  <LogIn className="w-3.5 h-3.5 text-blue-200 shrink-0" />
                  <span>Portal Login</span>
                </button>
              </div>

              {/* Clean Navigation Links */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 pt-1 border-t border-slate-100 md:border-t-0">
                {navItems.map((item) => (
                  <a
                    key={item.label}
                    href={item.href}
                    onClick={(e) => handleNavClick(item.href, e)}
                    className="px-3 py-2.5 rounded-lg text-xs font-semibold text-slate-700 hover:text-blue-900 hover:bg-slate-50 transition-colors flex items-center justify-between"
                  >
                    <span>{item.label}</span>
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                  </a>
                ))}
              </div>
            </div>
          </div>
        )}
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden bg-gradient-to-br from-slate-900 via-blue-950 to-indigo-950 text-white py-16 sm:py-24 px-4">
        {/* Glow backdrop effects */}
        <div className="absolute top-0 right-1/4 w-96 h-96 bg-blue-600/15 rounded-full blur-3xl pointer-events-none"></div>
        <div className="absolute bottom-0 left-10 w-96 h-96 bg-indigo-600/15 rounded-full blur-3xl pointer-events-none"></div>

        <div className="relative max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-7 space-y-6 text-center lg:text-left">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-blue-500/10 border border-blue-400/30 text-blue-300 text-xs font-semibold">
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              <span>Admissions Open for Session 2026-2027</span>
            </div>

            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-black tracking-tight leading-tight">
              Shaping Tomorrow&apos;s Leaders in a{' '}
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-400 via-indigo-300 to-amber-300">
                Disciplined Residential Campus
              </span>
            </h2>

            <p className="text-sm sm:text-base text-slate-300 max-w-2xl mx-auto lg:mx-0 leading-relaxed">
              RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR combines rigorous CBSE academic excellence, modern science & computer laboratories, safe residential hostels, and dedicated faculty in Sheohar, Bihar.
            </p>

            <div className="flex flex-wrap items-center justify-center lg:justify-start gap-3 pt-2">
              <a
                href="#admissions"
                className="px-5 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs sm:text-sm font-bold shadow-lg shadow-blue-600/25 transition-all flex items-center gap-2"
              >
                <span>Apply for Admission</span>
                <ChevronRight className="w-4 h-4" />
              </a>

              <button
                onClick={onGoToResults}
                className="px-5 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs sm:text-sm font-bold shadow-lg shadow-amber-500/20 transition-all flex items-center gap-2"
              >
                <Award className="w-4 h-4" />
                <span>Check Board & School Results</span>
              </button>

              <button
                onClick={onGoToLogin}
                className="px-5 py-3 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-white text-xs sm:text-sm font-bold border border-slate-700 transition-all flex items-center gap-2"
              >
                <LogIn className="w-4 h-4 text-blue-400" />
                <span>Parent & Staff Portal</span>
              </button>
            </div>

            {/* Quick Metrics */}
            <div className="pt-8 border-t border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-4 text-center lg:text-left">
              <div>
                <div className="text-xl sm:text-2xl font-black text-white">100%</div>
                <div className="text-[11px] text-slate-400 font-medium">CBSE Pass Benchmark</div>
              </div>
              <div>
                <div className="text-xl sm:text-2xl font-black text-amber-400">10030206405</div>
                <div className="text-[11px] text-slate-400 font-medium">Affiliation Code</div>
              </div>
              <div>
                <div className="text-xl sm:text-2xl font-black text-white">24x7</div>
                <div className="text-[11px] text-slate-400 font-medium">Secure Residential Care</div>
              </div>
              <div>
                <div className="text-xl sm:text-2xl font-black text-emerald-400">12:1</div>
                <div className="text-[11px] text-slate-400 font-medium">Student-Teacher Ratio</div>
              </div>
            </div>
          </div>

          {/* Hero Visual Card */}
          <div className="lg:col-span-5">
            <div className="relative rounded-2xl overflow-hidden border-2 border-slate-700/60 shadow-2xl bg-slate-800">
              <img
                src="https://images.unsplash.com/photo-1546410531-bb4caa6b424d?w=800&auto=format&fit=crop&q=80"
                alt="Campus"
                className="w-full h-80 object-cover"
              />
              <div className="p-5 bg-gradient-to-t from-slate-950 via-slate-900 to-slate-900/90 text-white space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-amber-400 uppercase tracking-wider">Campus Overview</span>
                  <span className="text-xs text-slate-400 font-mono">Sheohar, Bihar</span>
                </div>
                <h4 className="text-base font-bold text-white">
                  Residential PDS Public School Campus
                </h4>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Located near Shahpur Road on BRC Road (Ward No. 14), our campus provides safe hostel buildings, modern classrooms, library, and expansive play areas.
                </p>
                <div className="flex items-center justify-between pt-2 border-t border-slate-800 text-xs">
                  <span className="text-slate-400">Mobile Hotline:</span>
                  <span className="font-bold text-emerald-400 font-mono">95075 95491</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Notice Board Ticker Bar */}
      <div className="bg-amber-50 border-y border-amber-200 py-3 px-4 text-xs font-medium text-amber-900">
        <div className="max-w-7xl mx-auto flex items-center gap-3">
          <span className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-amber-800 flex-shrink-0 bg-amber-200/70 px-2 py-0.5 rounded">
            <Bell className="w-3.5 h-3.5 text-amber-700" />
            Notice Board:
          </span>
          <div className="overflow-x-auto whitespace-nowrap scrollbar-none flex gap-6 text-slate-700">
            {notices.map((n) => (
              <span key={n.id} className="inline-flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
                <strong>{n.title}</strong> — {n.content.substring(0, 70)}...
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* About School Section */}
      <section id="about" className="py-16 sm:py-20 px-4 max-w-7xl mx-auto">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 space-y-4">
            <span className="text-xs font-bold uppercase tracking-wider text-blue-700 bg-blue-50 px-2.5 py-1 rounded-md border border-blue-200">
              Welcome to Our School
            </span>
            <h3 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
              About RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Established to provide high-quality education to children in Sheohar, Bihar, RESIDENTIAL PDS PUBLIC SCHOOL is committed to academic mastery, moral discipline, and residential care.
            </p>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Affiliated under Code <strong>10030206405</strong>, the school follows the national curriculum pattern, preparing students for competitive examinations, higher education, and responsible citizenship.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              <div className="p-3.5 rounded-xl border border-slate-200 bg-white shadow-2xs">
                <div className="flex items-center gap-2 text-blue-900 font-bold text-xs mb-1">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>Disciplined Campus</span>
                </div>
                <p className="text-[11px] text-slate-500">Structured daily routine including morning physical training and evening study hours.</p>
              </div>

              <div className="p-3.5 rounded-xl border border-slate-200 bg-white shadow-2xs">
                <div className="flex items-center gap-2 text-blue-900 font-bold text-xs mb-1">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>Qualified Faculty</span>
                </div>
                <p className="text-[11px] text-slate-500">Experienced teachers providing continuous mentorship and individual attention.</p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 grid grid-cols-2 gap-4">
            <div className="p-5 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-2">
              <GraduationCap className="w-7 h-7 text-blue-600" />
              <h4 className="text-sm font-bold text-slate-900">Academic Rigor</h4>
              <p className="text-xs text-slate-500">Continuous assessments, regular doubt-clearing sessions, and smart digital study modules.</p>
            </div>

            <div className="p-5 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-2">
              <Building className="w-7 h-7 text-emerald-600" />
              <h4 className="text-sm font-bold text-slate-900">Residential Hostel</h4>
              <p className="text-xs text-slate-500">Separate dormitories for boys and girls with resident wardens and 24x7 security monitoring.</p>
            </div>

            <div className="p-5 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-2">
              <Utensils className="w-7 h-7 text-amber-600" />
              <h4 className="text-sm font-bold text-slate-900">Nutritional Mess</h4>
              <p className="text-xs text-slate-500">Freshly cooked vegetarian meals planned to meet the nutritional needs of growing students.</p>
            </div>

            <div className="p-5 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-2">
              <Bus className="w-7 h-7 text-indigo-600" />
              <h4 className="text-sm font-bold text-slate-900">Transport Fleet</h4>
              <p className="text-xs text-slate-500">Safe transportation covering major locations across Sheohar district and neighboring towns.</p>
            </div>
          </div>
        </div>
      </section>

      {/* Academics Section */}
      <section id="academics" className="py-16 bg-slate-100/70 border-y border-slate-200 px-4">
        <div className="max-w-7xl mx-auto space-y-10">
          <div className="text-center max-w-2xl mx-auto space-y-2">
            <span className="text-xs font-bold uppercase tracking-wider text-blue-700">Curriculum & Learning</span>
            <h3 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
              Comprehensive Academic Programs
            </h3>
            <p className="text-xs sm:text-sm text-slate-600">
              Structured progressive education from foundational years to secondary and senior secondary board examination standards.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-3">
              <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold text-sm">
                01
              </div>
              <h4 className="text-base font-bold text-slate-900">Primary Wing (Class 1 to 5)</h4>
              <p className="text-xs text-slate-600 leading-relaxed">
                Focus on literacy, numeracy, environmental studies, Hindi, English, and creative arts in a joyful, experiential classroom setting.
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold text-sm">
                02
              </div>
              <h4 className="text-base font-bold text-slate-900">Middle School (Class 6 to 8)</h4>
              <p className="text-xs text-slate-600 leading-relaxed">
                Core sciences, mathematics, social science, Sanskrit/Hindi, computer education, hands-on lab experiments, and critical reasoning.
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold text-sm">
                03
              </div>
              <h4 className="text-base font-bold text-slate-900">Secondary & Senior Secondary (Class 9 to 12)</h4>
              <p className="text-xs text-slate-600 leading-relaxed">
                CBSE aligned board syllabus, physics, chemistry, biology, mathematics, commerce, and computer science with career counseling.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Facilities & Hostel Section */}
      <section id="facilities" className="py-16 px-4 max-w-7xl mx-auto space-y-10">
        <div className="text-center max-w-2xl mx-auto space-y-2">
          <span className="text-xs font-bold uppercase tracking-wider text-blue-700">Campus Amenities</span>
          <h3 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
            Residential Facilities & Student Life
          </h3>
          <p className="text-xs sm:text-sm text-slate-600">
            A secure home away from home providing 24x7 guardianship, wholesome nourishment, and recreational development.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex items-start gap-4">
            <div className="p-3 rounded-xl bg-blue-50 text-blue-600">
              <Building className="w-6 h-6" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-slate-900">Separate Hostels</h4>
              <p className="text-xs text-slate-500 mt-1">Dedicated hostel wings for boys and girls with resident wardens, study halls, and clean dormitories.</p>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex items-start gap-4">
            <div className="p-3 rounded-xl bg-emerald-50 text-emerald-600">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-slate-900">24x7 Security & CCTV</h4>
              <p className="text-xs text-slate-500 mt-1">Gated boundary walls, high-definition CCTV coverage of entry points and common areas, professional guards.</p>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex items-start gap-4">
            <div className="p-3 rounded-xl bg-amber-50 text-amber-600">
              <Utensils className="w-6 h-6" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-slate-900">Hygienic Dining Hall</h4>
              <p className="text-xs text-slate-500 mt-1">Nutritious 4-meal daily schedule: breakfast, lunch, evening snacks with milk, and wholesome dinner.</p>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex items-start gap-4">
            <div className="p-3 rounded-xl bg-cyan-50 text-cyan-600">
              <Bus className="w-6 h-6" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-slate-900">School Bus Service</h4>
              <p className="text-xs text-slate-500 mt-1">Reliable school bus fleet for day-scholars across Sheohar, Shahpur Road, and surrounding rural sectors.</p>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex items-start gap-4">
            <div className="p-3 rounded-xl bg-purple-50 text-purple-600">
              <Award className="w-6 h-6" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-slate-900">Sports & Fitness Ground</h4>
              <p className="text-xs text-slate-500 mt-1">Cricket pitch, football ground, volleyball, badminton, yoga sessions, and annual sports tournaments.</p>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex items-start gap-4">
            <div className="p-3 rounded-xl bg-rose-50 text-rose-600">
              <HeartHandshake className="w-6 h-6" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-slate-900">Medical Infirmary</h4>
              <p className="text-xs text-slate-500 mt-1">First-aid medical room with trained staff and doctor on-call for emergency health requirements.</p>
            </div>
          </div>
        </div>
      </section>

      {/* Admissions Inquiry Section */}
      <section id="admissions" className="py-16 bg-gradient-to-br from-blue-900 to-indigo-950 text-white px-4">
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 space-y-4">
            <span className="text-xs font-bold uppercase tracking-wider text-amber-400 bg-amber-400/10 px-2.5 py-1 rounded-md border border-amber-400/20">
              Session 2026-2027
            </span>
            <h3 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
              Admission Registration & Inquiry
            </h3>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              We welcome applications for both day scholars and residential boarders. New admissions receive official Admission Numbers starting with prefix <strong>6401</strong>.
            </p>

            <div className="space-y-2 text-xs text-slate-300">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span>Eligibility: Age appropriate for Class Nursery to Class 12</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span>Documents: Birth Certificate, Previous School TC, Marksheet & Aadhaar</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span>Helpline: Direct admission inquiries at <strong>95075 95491</strong></span>
              </div>
            </div>

            <div className="pt-2">
              <p className="text-xs text-slate-400">
                School Location: BRC Near Shahpur Road, Sheohar, Bihar - 843329 (Ward No. 14)
              </p>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="bg-white rounded-2xl p-6 text-slate-800 shadow-xl border border-slate-200">
              <h4 className="text-base font-bold text-slate-900 mb-1">
                Online Admission Inquiry Form
              </h4>
              <p className="text-xs text-slate-500 mb-4">
                Submit details and our admission counselor will contact you within 24 hours.
              </p>

              {inquirySubmitted ? (
                <div className="p-6 text-center space-y-3 bg-emerald-50 rounded-xl border border-emerald-200">
                  <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
                  <h5 className="text-sm font-bold text-emerald-900">Inquiry Received Successfully!</h5>
                  <p className="text-xs text-emerald-700">
                    Thank you. Our school administration team will call on your registered mobile number shortly.
                  </p>
                  <button
                    onClick={() => setInquirySubmitted(false)}
                    className="mt-2 text-xs text-blue-600 font-bold underline"
                  >
                    Submit another inquiry
                  </button>
                </div>
              ) : (
                <form onSubmit={handleInquirySubmit} className="space-y-3 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Parent / Guardian Name *</label>
                    <input
                      type="text"
                      value={inquiryName}
                      onChange={(e) => setInquiryName(e.target.value)}
                      placeholder="e.g. Ramesh Kumar"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none"
                      required
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Contact Mobile *</label>
                      <input
                        type="tel"
                        value={inquiryPhone}
                        onChange={(e) => setInquiryPhone(e.target.value)}
                        placeholder="e.g. 95075 95491"
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none"
                        required
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Seeking Admission in</label>
                      <select
                        value={inquiryClass}
                        onChange={(e) => setInquiryClass(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-blue-500 focus:outline-none"
                      >
                        <option>Class Nursery / KG</option>
                        <option>Class 1</option>
                        <option>Class 2</option>
                        <option>Class 5</option>
                        <option>Class 8</option>
                        <option>Class 9</option>
                        <option>Class 10</option>
                        <option>Class 11 (Science / Commerce)</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Specific Query / Remarks</label>
                    <textarea
                      rows={2}
                      value={inquiryMessage}
                      onChange={(e) => setInquiryMessage(e.target.value)}
                      placeholder="Ask about hostel accommodation, fees, transport..."
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    ></textarea>
                  </div>

                  <button
                    type="submit"
                    className="w-full py-2.5 rounded-xl bg-blue-900 hover:bg-blue-800 text-white font-bold text-xs shadow-md transition-colors flex items-center justify-center gap-2"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Submit Admission Inquiry</span>
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Campus Highlights / Gallery Section */}
      <section id="gallery" className="py-16 px-4 max-w-7xl mx-auto space-y-8">
        <div className="text-center max-w-2xl mx-auto space-y-2">
          <span className="text-xs font-bold uppercase tracking-wider text-blue-700">Photo Gallery</span>
          <h3 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
            Campus Life & Activities
          </h3>
          <p className="text-xs sm:text-sm text-slate-600">
            Moments of academic celebration, sports achievements, and cultural programs at RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR.
          </p>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="rounded-2xl overflow-hidden border border-slate-200 shadow-2xs group relative">
            <img
              src="https://images.unsplash.com/photo-1546410531-bb4caa6b424d?w=500&auto=format&fit=crop&q=80"
              alt="Classroom"
              className="w-full h-44 object-cover group-hover:scale-105 transition-transform duration-300"
            />
            <div className="p-2 bg-white text-center text-xs font-bold text-slate-800">Academic Wing</div>
          </div>

          <div className="rounded-2xl overflow-hidden border border-slate-200 shadow-2xs group relative">
            <img
              src="https://images.unsplash.com/photo-1509062522246-3755977927d7?w=500&auto=format&fit=crop&q=80"
              alt="Science Lab"
              className="w-full h-44 object-cover group-hover:scale-105 transition-transform duration-300"
            />
            <div className="p-2 bg-white text-center text-xs font-bold text-slate-800">Science & Lab Experiments</div>
          </div>

          <div className="rounded-2xl overflow-hidden border border-slate-200 shadow-2xs group relative">
            <img
              src="https://images.unsplash.com/photo-1577896851231-70ef18881754?w=500&auto=format&fit=crop&q=80"
              alt="Library"
              className="w-full h-44 object-cover group-hover:scale-105 transition-transform duration-300"
            />
            <div className="p-2 bg-white text-center text-xs font-bold text-slate-800">Central Library</div>
          </div>

          <div className="rounded-2xl overflow-hidden border border-slate-200 shadow-2xs group relative">
            <img
              src="https://images.unsplash.com/photo-1580582932707-520aed937b7b?w=500&auto=format&fit=crop&q=80"
              alt="Sports Ground"
              className="w-full h-44 object-cover group-hover:scale-105 transition-transform duration-300"
            />
            <div className="p-2 bg-white text-center text-xs font-bold text-slate-800">Sports & Physical Training</div>
          </div>
        </div>
      </section>

      {/* Contact & Location Section */}
      <section id="contact" className="py-16 bg-white border-t border-slate-200 px-4">
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10">
          <div className="lg:col-span-6 space-y-6">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-blue-700">Get In Touch</span>
              <h3 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight mt-1">
                Campus Location & Office
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 mt-2">
                We invite prospective parents and students to visit our campus during office hours.
              </p>
            </div>

            <div className="space-y-4 text-xs">
              <div className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <MapPin className="w-5 h-5 text-blue-600 mt-0.5 flex-shrink-0" />
                <div>
                  <h5 className="font-bold text-slate-900">Campus Address</h5>
                  <p className="text-slate-600 mt-0.5">
                    BRC Near Shahpur Road, Sheohar, Bihar - 843329
                  </p>
                  <p className="text-slate-500 font-medium text-[11px] mt-0.5">
                    BRC ROAD, SHEOHAR, WARD NO. 14
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <Phone className="w-5 h-5 text-emerald-600 mt-0.5 flex-shrink-0" />
                <div>
                  <h5 className="font-bold text-slate-900">Official Mobile & Helpline</h5>
                  <p className="text-slate-900 font-bold text-sm font-mono mt-0.5">
                    95075 95491
                  </p>
                  <p className="text-slate-500 text-[11px]">Available 7:30 AM to 6:00 PM for inquiries</p>
                </div>
              </div>

              <div className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <Mail className="w-5 h-5 text-indigo-600 mt-0.5 flex-shrink-0" />
                <div>
                  <h5 className="font-bold text-slate-900">Email Address</h5>
                  <p className="text-slate-700 font-medium mt-0.5">
                    {settings.email || 'contact@residentialpdssheohar.edu.in'}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <Clock className="w-5 h-5 text-amber-600 mt-0.5 flex-shrink-0" />
                <div>
                  <h5 className="font-bold text-slate-900">School Office Hours</h5>
                  <p className="text-slate-600 mt-0.5">
                    Monday to Saturday: {settings.schoolTiming.startTime} - {settings.schoolTiming.endTime}
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 flex flex-col justify-center">
            {/* Sheohar District Location Pin Card */}
            <div className="bg-slate-900 text-white rounded-2xl p-6 sm:p-8 space-y-4 border border-slate-800 shadow-xl">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center">
                  <MapPin className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h4 className="text-base font-bold text-white">Sheohar Campus Locator</h4>
                  <p className="text-xs text-slate-400">Sheohar District, Bihar</p>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-800/80 border border-slate-700 space-y-2 text-xs">
                <p className="text-slate-300">
                  Located near the BRC (Block Resource Centre) on Shahpur Road, our campus is easily accessible from Sheohar city center, Ward No. 14, and all connecting arterial roads in the district.
                </p>
                <div className="pt-2 flex flex-wrap gap-2 text-[11px] font-mono">
                  <span className="px-2 py-0.5 rounded bg-slate-700 text-blue-300">Affiliation: 10030206405</span>
                  <span className="px-2 py-0.5 rounded bg-slate-700 text-emerald-300">PIN: 843329</span>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <button
                  onClick={onGoToResults}
                  className="flex-1 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs transition-colors flex items-center justify-center gap-2"
                >
                  <Award className="w-4 h-4" />
                  <span>Check Student Result</span>
                </button>

                <button
                  onClick={onGoToLogin}
                  className="flex-1 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs transition-colors flex items-center justify-center gap-2"
                >
                  <LogIn className="w-4 h-4" />
                  <span>Administrative Portal</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Comprehensive Footer */}
      <footer className="bg-slate-950 text-slate-400 text-xs border-t border-slate-800 py-12 px-4">
        <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-4 gap-8 mb-8">
          <div className="space-y-3">
            <div className="flex items-center gap-3 text-white font-black text-base">
              <img
                src={getSchoolLogoSrc(settings.schoolLogo)}
                alt={settings.schoolName}
                className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl object-contain bg-white border border-slate-700 shrink-0 p-0"
                referrerPolicy="no-referrer"
                onError={handleLogoError}
              />
              <span>{settings.schoolName}</span>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              BRC Near Shahpur Road, Sheohar, Bihar - 843329 (BRC ROAD, SHEOHAR, WARD NO. 14).
            </p>
            <p className="text-[11px] text-slate-400">
              Affiliation Code: <strong className="text-white">10030206405</strong>
            </p>
          </div>

          <div>
            <h5 className="font-bold text-white uppercase tracking-wider text-[11px] mb-3">Quick Navigation</h5>
            <ul className="space-y-2 text-[11px]">
              <li><a href="#about" className="hover:text-white transition-colors">About School</a></li>
              <li><a href="#academics" className="hover:text-white transition-colors">Curriculum & Academics</a></li>
              <li><a href="#admissions" className="hover:text-white transition-colors">Admissions 2026-27</a></li>
              <li><a href="#facilities" className="hover:text-white transition-colors">Residential Hostels</a></li>
              <li><button onClick={onGoToResults} className="hover:text-amber-400 text-amber-300 font-bold transition-colors">Check Examination Result</button></li>
            </ul>
          </div>

          <div>
            <h5 className="font-bold text-white uppercase tracking-wider text-[11px] mb-3">Portal Services</h5>
            <ul className="space-y-2 text-[11px]">
              <li><button onClick={onGoToLogin} className="hover:text-white transition-colors">Teacher & Staff Login</button></li>
              <li><button onClick={onGoToLogin} className="hover:text-white transition-colors">Student & Parent Portal</button></li>
              <li><button onClick={onGoToLogin} className="hover:text-white transition-colors">Fee Payment Records</button></li>
              <li><button onClick={onGoToLogin} className="hover:text-white transition-colors">Administrator Console</button></li>
            </ul>
          </div>

          <div>
            <h5 className="font-bold text-white uppercase tracking-wider text-[11px] mb-3">Contact Helpline</h5>
            <p className="text-white font-mono font-bold text-sm">95075 95491</p>
            <p className="text-[11px] text-slate-400 mt-1">
              Office Hours: {settings.schoolTiming.startTime} to {settings.schoolTiming.endTime}
            </p>
            <p className="text-[11px] text-slate-500 mt-2">
              Single-School ERP • Data Privacy Protected
            </p>
          </div>
        </div>

        <div className="max-w-7xl mx-auto pt-6 border-t border-slate-800/80 flex flex-col sm:flex-row items-center justify-between gap-3 text-[11px] text-slate-400">
          <div>
            © 2026 {settings.schoolName}. All rights reserved.
          </div>
          <div className="flex items-center gap-4">
            <span>Affiliation Code: 10030206405</span>
            <span>•</span>
            <span>Sheohar, Bihar - 843329</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
