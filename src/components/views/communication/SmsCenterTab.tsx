import React, { useState, useEffect } from 'react';
import {
  MessageSquare,
  Send,
  Users,
  AlertTriangle,
  Calendar,
  CreditCard,
  GraduationCap,
  FileCheck2,
  Trophy,
  ShieldAlert,
  Zap,
  CheckCircle2,
  RefreshCw,
  PhoneForwarded,
} from 'lucide-react';
import { SmsTriggerType, UserRole } from '../../../types';
import { api } from '../../../services/api';
import { SmsQuickTriggerModal } from './SmsQuickTriggerModal';
import { SmsComposerModal } from './SmsComposerModal';

interface SmsCenterTabProps {
  userRole: UserRole;
  onRefreshHistory: () => void;
}

export const SmsCenterTab: React.FC<SmsCenterTabProps> = ({
  userRole,
  onRefreshHistory,
}) => {
  const [activeTriggerModal, setActiveTriggerModal] = useState<SmsTriggerType | null>(null);
  const [isComposerOpen, setIsComposerOpen] = useState(false);

  // Gateway Statistics
  const [stats, setStats] = useState<{
    todaySent: number;
    todayFailed: number;
    totalSent: number;
    totalFailed: number;
    activeProvider: string;
    senderId: string;
  }>({
    todaySent: 0,
    todayFailed: 0,
    totalSent: 0,
    totalFailed: 0,
    activeProvider: 'PDS_SMS_GATEWAY',
    senderId: 'PDSSHR',
  });
  const [isLoadingStats, setIsLoadingStats] = useState(false);

  const loadStats = async () => {
    try {
      setIsLoadingStats(true);
      const res = await api.getSmsStats();
      if (res) {
        setStats({
          todaySent: res.todaySent || 0,
          todayFailed: res.todayFailed || 0,
          totalSent: res.totalSent || 0,
          totalFailed: res.totalFailed || 0,
          activeProvider: res.activeProvider || 'PDS_SMS_GATEWAY',
          senderId: res.senderId || 'PDSSHR',
        });
      }
    } catch (e) {
      console.warn('Failed to load SMS stats:', e);
    } finally {
      setIsLoadingStats(false);
    }
  };

  useEffect(() => {
    loadStats();
  }, []);

  const triggerCards = [
    {
      type: 'DAILY_ABSENTEE' as SmsTriggerType,
      title: 'Daily Absentees Broadcast',
      description:
        'Analyzes today’s student attendance records and sends immediate alerts to parents of students marked ABSENT.',
      icon: Users,
      color: 'blue',
      badge: 'Automated Hook',
    },
    {
      type: 'FEE_REMINDER' as SmsTriggerType,
      title: 'Fee Dues & Overdue Reminder',
      description:
        'Identifies students with pending or overdue fee balances and delivers personalized balance reminders to parents.',
      icon: CreditCard,
      color: 'emerald',
      badge: 'Financial Notice',
    },
    {
      type: 'EXAM_ANNOUNCEMENT' as SmsTriggerType,
      title: 'Exam Schedule Announcement',
      description:
        'Broadcasts examination start dates, academic session details, and timetable availability alerts to target classes.',
      icon: GraduationCap,
      color: 'indigo',
      badge: 'Academic',
    },
    {
      type: 'ADMIT_CARD_PUBLISHED' as SmsTriggerType,
      title: 'Admit Cards Published Alert',
      description:
        'Notifies students and parents that exam admit cards/hall tickets are ready for download in their portals.',
      icon: FileCheck2,
      color: 'purple',
      badge: 'Exam Center',
    },
    {
      type: 'RESULT_PUBLISHED' as SmsTriggerType,
      title: 'Official Results & Marksheet Alert',
      description:
        'Informs parents of formal exam result declaration and provides portal link for digital report card access.',
      icon: Trophy,
      color: 'amber',
      badge: 'Evaluation',
    },
    {
      type: 'EMERGENCY_CIRCULAR' as SmsTriggerType,
      title: 'Emergency / Weather Advisory',
      description:
        'Instant high-priority SMS broadcast for urgent school closures, holiday announcements, or administrative notices.',
      icon: ShieldAlert,
      color: 'rose',
      badge: 'High Priority',
    },
  ];

  return (
    <div className="space-y-4">
      {/* Header & Gateway Health Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 sm:p-5 rounded-xl border border-slate-200 shadow-2xs">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-sm sm:text-base font-bold text-slate-900">
              SMS Management Center & Gateway Triggers
            </h3>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
              Gateway Active
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Real-time SMS broadcast system for RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setIsComposerOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold shadow-2xs transition-colors"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Send Custom SMS</span>
          </button>
          <button
            onClick={loadStats}
            title="Refresh SMS Statistics"
            className="p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${isLoadingStats ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Gateway Telemetry Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="p-3 bg-white border border-slate-200 rounded-xl shadow-2xs">
          <span className="text-[10px] text-slate-400 font-semibold uppercase block">Today Dispatched</span>
          <span className="text-base font-bold text-emerald-700">{stats.todaySent}</span>
        </div>
        <div className="p-3 bg-white border border-slate-200 rounded-xl shadow-2xs">
          <span className="text-[10px] text-slate-400 font-semibold uppercase block">Today Failed</span>
          <span className="text-base font-bold text-rose-700">{stats.todayFailed}</span>
        </div>
        <div className="p-3 bg-white border border-slate-200 rounded-xl shadow-2xs">
          <span className="text-[10px] text-slate-400 font-semibold uppercase block">Total Dispatched</span>
          <span className="text-base font-bold text-blue-700">{stats.totalSent}</span>
        </div>
        <div className="p-3 bg-white border border-slate-200 rounded-xl shadow-2xs">
          <span className="text-[10px] text-slate-400 font-semibold uppercase block">Sender ID & Provider</span>
          <span className="text-xs font-mono font-bold text-slate-800">
            {stats.senderId} ({stats.activeProvider})
          </span>
        </div>
      </div>

      {/* Idempotency Protection Info Banner */}
      <div className="p-3.5 bg-blue-50/60 border border-blue-200 rounded-xl flex items-start gap-2.5">
        <Zap className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
        <div className="text-xs text-blue-900 leading-relaxed">
          <strong>Server-Side Duplicate-Send Protection Active:</strong> Every SMS dispatch uses atomic MongoDB idempotency keys (<code className="bg-white/80 px-1 py-0.5 rounded text-[11px] font-mono text-blue-950">student + triggerType + date</code>). Re-executing triggers or page refreshes will never bill or send duplicate SMS messages.
        </div>
      </div>

      {/* Quick Trigger Cards Grid */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h4 className="text-xs sm:text-sm font-bold text-slate-900 uppercase tracking-wider">
            Automated Quick SMS Triggers
          </h4>
          <span className="text-[11px] text-slate-500">Click any trigger for live preview & confirmation</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {triggerCards.map((trig) => {
            const Icon = trig.icon;
            return (
              <div
                key={trig.type}
                className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 shadow-2xs hover:shadow-xs hover:border-slate-300 transition-all flex flex-col justify-between space-y-3"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="p-2 rounded-lg bg-blue-50 text-blue-700 border border-blue-100">
                      <Icon className="w-5 h-5" />
                    </div>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                      {trig.badge}
                    </span>
                  </div>

                  <div>
                    <h5 className="text-sm font-bold text-slate-900">{trig.title}</h5>
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">{trig.description}</p>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100">
                  <button
                    onClick={() => setActiveTriggerModal(trig.type)}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 hover:bg-blue-700 text-white text-xs font-bold transition-colors shadow-2xs"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Preview & Trigger SMS</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Custom SMS Launcher Card */}
      <div className="bg-gradient-to-r from-blue-900 to-indigo-900 text-white rounded-xl p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-5 h-5 text-blue-300" />
            <h4 className="text-sm sm:text-base font-bold">Custom Recipient SMS Broadcast</h4>
          </div>
          <p className="text-xs text-blue-200 max-w-xl">
            Target individual parents, specific classes, or select individual students with custom message templates, phone number validation, and credit unit calculations.
          </p>
        </div>

        <button
          onClick={() => setIsComposerOpen(true)}
          className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-white hover:bg-blue-50 text-blue-950 font-bold text-xs shadow-md transition-colors shrink-0"
        >
          <PhoneForwarded className="w-4 h-4 text-blue-800" />
          <span>Launch Custom Composer</span>
        </button>
      </div>

      {/* Quick Trigger Modal */}
      {activeTriggerModal && (
        <SmsQuickTriggerModal
          triggerType={activeTriggerModal}
          onClose={() => setActiveTriggerModal(null)}
          onDispatched={() => {
            loadStats();
            onRefreshHistory();
          }}
        />
      )}

      {/* Custom SMS Composer Modal */}
      {isComposerOpen && (
        <SmsComposerModal
          onClose={() => setIsComposerOpen(false)}
          onSent={() => {
            loadStats();
            onRefreshHistory();
          }}
        />
      )}
    </div>
  );
};
