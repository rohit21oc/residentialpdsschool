import React, { useState } from 'react';
import {
  Building2,
  Compass,
  GraduationCap,
  Award,
  CheckCircle2,
  Users,
  ShieldCheck,
  Quote,
  HeartHandshake,
} from 'lucide-react';

export const PublicAboutSection: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'overview' | 'vision' | 'leadership'>('overview');
  const [imageError, setImageError] = useState(false);

  return (
    <section id="about" className="py-16 sm:py-24 bg-slate-50 border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        {/* Header */}
        <div className="text-center max-w-3xl mx-auto mb-12 space-y-3">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-100/80 text-blue-900 border border-blue-200 text-xs font-bold uppercase tracking-wider">
            <Building2 className="w-3.5 h-3.5 text-blue-700" />
            <span>Institutional Profile</span>
          </div>
          <h2 className="text-2xl sm:text-4xl font-black text-slate-900 tracking-tight">
            About RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            Founded with the noble mission of delivering transformative, values-centered, and disciplined education in Sheohar, Bihar.
          </p>

          {/* Sub Navigation Tabs */}
          <div className="inline-flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-200 shadow-2xs mt-4">
            <button
              type="button"
              onClick={() => setActiveTab('overview')}
              className={`px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'overview'
                  ? 'bg-blue-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              School Overview
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('vision')}
              className={`px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'vision'
                  ? 'bg-blue-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Vision & Mission
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('leadership')}
              className={`px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'leadership'
                  ? 'bg-blue-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Leadership Messages
            </button>
          </div>
        </div>

        {/* Tab 1: School Overview */}
        {activeTab === 'overview' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center animate-in fade-in duration-200">
            <div className="lg:col-span-7 space-y-5">
              <h3 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight leading-snug">
                A Beacon of Academic Distinction & Character Building in Sheohar
              </h3>
              <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR is a premier co-educational residential institution operating under Affiliation Code <strong className="text-slate-900">10030206405</strong>. Strategically situated at BRC Near Shahpur Road, Sheohar (Ward No. 14), Bihar - 843329, our campus provides a tranquil, protected, and intellectually vibrant atmosphere for boys and girls.
              </p>
              <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                Our pedagogical approach blends rigorous CBSE syllabi, hands-on scientific experimentation, computerized education, spoken English mastery, and cultural grounding. As a residential school, we ensure continuous mentoring, structured evening prep sessions, and wholesome organic nutrition.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <div className="p-3.5 rounded-xl border border-slate-200 bg-white shadow-2xs flex items-start gap-3">
                  <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-800 flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-slate-900">Verified Affiliation</h4>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Code 10030206405, fully adhering to national educational standards.
                    </p>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl border border-slate-200 bg-white shadow-2xs flex items-start gap-3">
                  <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-800 flex items-center justify-center shrink-0">
                    <GraduationCap className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-slate-900">Expert Faculty</h4>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      50+ highly qualified, caring mentors dedicated to individual attention.
                    </p>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl border border-slate-200 bg-white shadow-2xs flex items-start gap-3">
                  <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-800 flex items-center justify-center shrink-0">
                    <Users className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-slate-900">Residential Care</h4>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Secure hostels, supervised study hours, and balanced dietary meals.
                    </p>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl border border-slate-200 bg-white shadow-2xs flex items-start gap-3">
                  <div className="w-8 h-8 rounded-lg bg-purple-50 text-purple-800 flex items-center justify-center shrink-0">
                    <Award className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-slate-900">Holistic Growth</h4>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Sports, music, debate, robotics, and leadership development programs.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="rounded-2xl overflow-hidden border border-slate-200 shadow-xl bg-white p-2">
                {!imageError ? (
                  <img
                    src="https://images.unsplash.com/photo-1541829070764-84a7d30dd3f3?w=800&auto=format&fit=crop&q=80"
                    alt="School Campus"
                    className="rounded-xl w-full h-80 object-cover"
                    referrerPolicy="no-referrer"
                    onError={() => setImageError(true)}
                  />
                ) : (
                  <div className="rounded-xl w-full h-80 bg-gradient-to-br from-[#051437] via-[#0B1F4B] to-[#123B8C] flex flex-col items-center justify-center p-6 text-white text-center">
                    <Building2 className="w-12 h-12 text-[#F3D27A] mb-3" />
                    <h4 className="text-base font-bold text-white uppercase tracking-wider">Campus & Infrastructure</h4>
                    <p className="text-xs text-slate-200 mt-1 max-w-xs">
                      BRC Near Shahpur Road, Sheohar (Ward No. 14), Bihar - 843329
                    </p>
                  </div>
                )}
                <div className="p-4 bg-slate-900 text-white rounded-b-xl mt-2 space-y-2">
                  <div className="flex items-center justify-between text-xs text-amber-400 font-bold">
                    <span>RESIDENTIAL PDS PUBLIC SCHOOL</span>
                    <span className="font-mono">SHEOHAR, BIHAR</span>
                  </div>
                  <p className="text-[11px] text-slate-300">
                    Located near Shahpur Road on BRC Road, offering modern academic buildings, well-ventilated classrooms, lush campus grounds, and comprehensive residential blocks.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Tab 2: Vision & Mission */}
        {activeTab === 'vision' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 animate-in fade-in duration-200">
            {/* Vision */}
            <div className="p-6 sm:p-8 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-4">
              <div className="w-12 h-12 rounded-xl bg-blue-100 text-blue-900 flex items-center justify-center">
                <Compass className="w-6 h-6" />
              </div>
              <h3 className="text-xl font-black text-slate-900">Our Vision</h3>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                To be a premier center of educational excellence in Bihar that nurtures young minds into responsible, intellectually enlightened, and morally grounded leaders. We envision every child equipped with critical thinking, scientific curiosity, and a deep sense of social responsibility.
              </p>
              <ul className="space-y-2 text-xs text-slate-700 pt-2 border-t border-slate-100">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span>Nurturing academic excellence without commercial compromise</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span>Instilling Indian moral values, humility, and national pride</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span>Empowering students from rural and semi-urban regions to compete globally</span>
                </li>
              </ul>
            </div>

            {/* Mission */}
            <div className="p-6 sm:p-8 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-4">
              <div className="w-12 h-12 rounded-xl bg-amber-100 text-amber-900 flex items-center justify-center">
                <Award className="w-6 h-6" />
              </div>
              <h3 className="text-xl font-black text-slate-900">Our Mission</h3>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                To provide a stimulating learning environment through modern instructional techniques, dedicated residential mentorship, and state-of-the-art facilities that unlock the full intellectual, physical, and emotional potential of every student.
              </p>
              <ul className="space-y-2 text-xs text-slate-700 pt-2 border-t border-slate-100">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span>Strong foundation in STEM, languages, and analytical reasoning</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span>Zero-tolerance for indiscipline; fostering honesty and empathy</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span>Safe, supportive residential home away from home with 24x7 supervision</span>
                </li>
              </ul>
            </div>
          </div>
        )}

        {/* Tab 3: Leadership Messages */}
        {activeTab === 'leadership' && (
          <div id="leadership" className="grid grid-cols-1 md:grid-cols-2 gap-8 animate-in fade-in duration-200">
            {/* Secretary / Director Desk */}
            <div className="p-6 sm:p-8 rounded-2xl bg-white border border-slate-200 shadow-sm flex flex-col justify-between">
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800 bg-amber-100 px-2.5 py-1 rounded">
                    From the Director / Secretary Desk
                  </span>
                  <Quote className="w-6 h-6 text-slate-300" />
                </div>
                <h4 className="text-lg font-black text-slate-900">
                  &quot;Education is the Most Potent Weapon to Transform Sheohar&quot;
                </h4>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed italic">
                  &quot;When we laid the foundation stone of Residential PDS Public School Sheohar, our vision was clear: to bring top-tier education right to the doorsteps of our children in Sheohar so they do not need to migrate to distant cities. We have invested tirelessly in smart infrastructure, experienced teachers, and disciplined residential boarding to make this institution a beacon of hope.&quot;
                </p>
              </div>

              <div className="pt-6 mt-6 border-t border-slate-100 flex items-center gap-3">
                <div className="w-12 h-12 rounded-full bg-slate-900 text-amber-400 font-bold flex items-center justify-center text-sm shadow-xs">
                  MD
                </div>
                <div>
                  <h5 className="text-sm font-bold text-slate-900">Management & Board of Directors</h5>
                  <p className="text-xs text-slate-500">RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR</p>
                </div>
              </div>
            </div>

            {/* Principal Desk */}
            <div className="p-6 sm:p-8 rounded-2xl bg-white border border-slate-200 shadow-sm flex flex-col justify-between">
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-blue-800 bg-blue-100 px-2.5 py-1 rounded">
                    From the Principal&apos;s Desk
                  </span>
                  <Quote className="w-6 h-6 text-slate-300" />
                </div>
                <h4 className="text-lg font-black text-slate-900">
                  &quot;Every Child is a Unique Seed with Limitless Potential&quot;
                </h4>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed italic">
                  &quot;At Residential PDS Public School, we nurture not just academic aptitude, but character, resilience, and curiosity. Our faculty works hand-in-hand with parents to identify each student&apos;s strengths, whether in science, mathematics, literature, or athletic sports. I warmly welcome every parent to visit our campus and join our inspiring academic family.&quot;
                </p>
              </div>

              <div className="pt-6 mt-6 border-t border-slate-100 flex items-center gap-3">
                <div className="w-12 h-12 rounded-full bg-blue-900 text-white font-bold flex items-center justify-center text-sm shadow-xs">
                  PR
                </div>
                <div>
                  <h5 className="text-sm font-bold text-slate-900">Principal, Academic Head</h5>
                  <p className="text-xs text-slate-500">RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR</p>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
