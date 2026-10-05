import React, { useState } from 'react';
import {
  Bell,
  Send,
  Zap,
  CheckCircle2,
  Calendar,
  CreditCard,
  GraduationCap,
  ShieldCheck,
  FileCheck2,
  Trophy,
  Users,
  Database,
  Cloud,
  Layers,
  ArrowRight,
} from 'lucide-react';
import { UserRole, SmsTriggerType } from '../../../types';
import { SmsQuickTriggerModal } from './SmsQuickTriggerModal';

interface AutoNotificationsTabProps {
  userRole: UserRole;
  onRefreshAll: () => void;
}

export const AutoNotificationsTab: React.FC<AutoNotificationsTabProps> = ({
  userRole,
  onRefreshAll,
}) => {
  const [activeTriggerModal, setActiveTriggerModal] = useState<SmsTriggerType | null>(null);

  const integrationPipelines = [
    {
      id: 'EXAM_LIFECYCLE',
      name: 'Examination & Evaluation Lifecycle',
      badge: 'Academics & Exams',
      description:
        'When exams are created or published in the Exams module, an official circular is generated in MongoDB Atlas, dispatched to Student/Parent Portals, and triggers SMS alerts.',
      icon: GraduationCap,
      color: 'indigo',
      stages: [
        {
          trigger: 'Exam Published',
          channels: ['Student Portal', 'Parent Portal', 'Staff Notices', 'SMS Announcement'],
          actionType: 'EXAM_ANNOUNCEMENT' as SmsTriggerType,
          actionLabel: 'Trigger Exam Announcement SMS',
        },
        {
          trigger: 'Admit Card Generated',
          channels: ['Student Portal Download', 'Parent Portal', 'SMS Notification'],
          actionType: 'ADMIT_CARD_PUBLISHED' as SmsTriggerType,
          actionLabel: 'Trigger Admit Card Alert SMS',
        },
        {
          trigger: 'Results & Marks Declared',
          channels: ['Digital Report Card Portal', 'Parent Portal', 'SMS Result Alert'],
          actionType: 'RESULT_PUBLISHED' as SmsTriggerType,
          actionLabel: 'Trigger Result Declaration SMS',
        },
      ],
    },
    {
      id: 'FEE_MANAGEMENT',
      name: 'Fee Collection & Overdue Invoices',
      badge: 'Accounts & Fees',
      description:
        'The automated monthly fee engine calculates student fee ledgers with 10-day payment grace period. Late fees and overdue reminders are delivered to registered parent mobile numbers.',
      icon: CreditCard,
      color: 'emerald',
      stages: [
        {
          trigger: 'Monthly Invoices Generated (1st of month)',
          channels: ['Fee Ledger View', 'Parent Portal Invoice', 'School Receipts'],
        },
        {
          trigger: 'Overdue Dues (Post 10th of month)',
          channels: ['Parent Portal Overdue Badge', 'Personalized Parent SMS'],
          actionType: 'FEE_REMINDER' as SmsTriggerType,
          actionLabel: 'Dispatch Overdue Fee SMS Reminders',
        },
      ],
    },
    {
      id: 'DAILY_ATTENDANCE',
      name: 'Daily Student Attendance & Absentees',
      badge: 'Daily Operations',
      description:
        'When teachers mark daily roll calls in the Attendance module, absent students are processed immediately for automatic parent alert dispatches.',
      icon: Users,
      color: 'blue',
      stages: [
        {
          trigger: 'Roll Call Marked ABSENT',
          channels: ['Attendance Register', 'Parent Portal Attendance Tab', 'Daily Absentee SMS'],
          actionType: 'DAILY_ABSENTEE' as SmsTriggerType,
          actionLabel: 'Dispatch Daily Absentee SMS',
        },
      ],
    },
    {
      id: 'EMERGENCY_HOLIDAY',
      name: 'Emergency Closure & Holiday Advisory',
      badge: 'Administration',
      description:
        'Institutional weather advisories, sudden holidays, and high-priority administrative notices with instantaneous omni-channel distribution.',
      icon: ShieldCheck,
      color: 'rose',
      stages: [
        {
          trigger: 'Urgent Circular Published',
          channels: ['Top Ticker Banner', 'Homepage Urgent Alert', 'Parent SMS Broadcast'],
          actionType: 'EMERGENCY_CIRCULAR' as SmsTriggerType,
          actionLabel: 'Trigger Emergency SMS Broadcast',
        },
      ],
    },
  ];

  return (
    <div className="space-y-4">
      {/* Top Banner */}
      <div className="bg-white p-4 sm:p-5 rounded-xl border border-slate-200 shadow-2xs space-y-1">
        <div className="flex items-center gap-2">
          <h3 className="text-sm sm:text-base font-bold text-slate-900">
            Automatic Notification Pipelines & System Integrations
          </h3>
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
            All Pipelines Active
          </span>
        </div>
        <p className="text-xs text-slate-500">
          Seamless end-to-end integration across Exam Management, Fee Ledgers, Daily Attendance, and Emergency Alerts.
        </p>
      </div>

      {/* System Infrastructure Health Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="p-3 bg-white border border-slate-200 rounded-xl shadow-2xs flex items-center gap-2.5">
          <div className="p-2 bg-emerald-100 text-emerald-700 rounded-lg">
            <Database className="w-4 h-4" />
          </div>
          <div>
            <span className="text-[10px] text-slate-400 font-semibold uppercase block">Database</span>
            <span className="text-xs font-bold text-emerald-800">MongoDB Atlas Live</span>
          </div>
        </div>

        <div className="p-3 bg-white border border-slate-200 rounded-xl shadow-2xs flex items-center gap-2.5">
          <div className="p-2 bg-blue-100 text-blue-700 rounded-lg">
            <Cloud className="w-4 h-4" />
          </div>
          <div>
            <span className="text-[10px] text-slate-400 font-semibold uppercase block">Storage</span>
            <span className="text-xs font-bold text-blue-800">Cloudflare R2 Bucket</span>
          </div>
        </div>

        <div className="p-3 bg-white border border-slate-200 rounded-xl shadow-2xs flex items-center gap-2.5">
          <div className="p-2 bg-purple-100 text-purple-700 rounded-lg">
            <Send className="w-4 h-4" />
          </div>
          <div>
            <span className="text-[10px] text-slate-400 font-semibold uppercase block">SMS Gateway</span>
            <span className="text-xs font-bold text-purple-800">PDS Gateway (PDSSHR)</span>
          </div>
        </div>

        <div className="p-3 bg-white border border-slate-200 rounded-xl shadow-2xs flex items-center gap-2.5">
          <div className="p-2 bg-amber-100 text-amber-700 rounded-lg">
            <Zap className="w-4 h-4" />
          </div>
          <div>
            <span className="text-[10px] text-slate-400 font-semibold uppercase block">Idempotency</span>
            <span className="text-xs font-bold text-amber-800">Atomic Protection</span>
          </div>
        </div>
      </div>

      {/* Integration Pipelines */}
      <div className="space-y-4">
        {integrationPipelines.map((pipeline) => {
          const Icon = pipeline.icon;
          return (
            <div
              key={pipeline.id}
              className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs space-y-4 hover:border-slate-300 transition-all"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 bg-blue-50 text-blue-800 rounded-lg border border-blue-100">
                    <Icon className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">{pipeline.name}</h4>
                    <span className="text-[10px] font-semibold text-blue-700">{pipeline.badge}</span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Automated Hook Active</span>
                </div>
              </div>

              <p className="text-xs text-slate-600 leading-relaxed">{pipeline.description}</p>

              {/* Pipeline Stages */}
              <div className="space-y-2.5">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                  Event Triggers & Action Pathways
                </span>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {pipeline.stages.map((stg, i) => (
                    <div
                      key={i}
                      className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2 flex flex-col justify-between"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                          <Zap className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          <span>Trigger: {stg.trigger}</span>
                        </div>

                        <div className="flex flex-wrap gap-1 text-[10px]">
                          {stg.channels.map((ch, idx) => (
                            <span
                              key={idx}
                              className="px-1.5 py-0.5 rounded bg-white text-slate-700 border border-slate-200 font-medium"
                            >
                              {ch}
                            </span>
                          ))}
                        </div>
                      </div>

                      {stg.actionType && (
                        <div className="pt-2 border-t border-slate-200/60">
                          <button
                            onClick={() => setActiveTriggerModal(stg.actionType!)}
                            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 bg-white hover:bg-blue-50 text-blue-800 border border-blue-200 rounded-lg text-xs font-bold transition-colors shadow-2xs"
                          >
                            <Send className="w-3 h-3 text-blue-600" />
                            <span>{stg.actionLabel || 'Test / Dispatch SMS'}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Quick Trigger Modal */}
      {activeTriggerModal && (
        <SmsQuickTriggerModal
          triggerType={activeTriggerModal}
          onClose={() => setActiveTriggerModal(null)}
          onDispatched={() => {
            onRefreshAll();
          }}
        />
      )}
    </div>
  );
};
