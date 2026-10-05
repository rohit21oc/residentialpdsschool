import React, { useState, useEffect } from 'react';
import {
  Bell,
  MessageSquare,
  History,
  Zap,
  PlusCircle,
  Send,
  Building2,
  RefreshCw,
} from 'lucide-react';
import { Notice, UserRole, SchoolSettings } from '../../types';
import { api } from '../../services/api';
import { useRealtimeListener } from '../../hooks/useRealtime';
import { NoticesTab } from './communication/NoticesTab';
import { SmsCenterTab } from './communication/SmsCenterTab';
import { SmsHistoryTab } from './communication/SmsHistoryTab';
import { AutoNotificationsTab } from './communication/AutoNotificationsTab';
import { NoticeComposerModal } from './communication/NoticeComposerModal';
import { SmsComposerModal } from './communication/SmsComposerModal';

interface CommunicationViewProps {
  userRole: UserRole;
  settings?: SchoolSettings;
}

export type CommTab = 'NOTICES' | 'SMS_CENTER' | 'SMS_HISTORY' | 'AUTOMATIC';

export const CommunicationView: React.FC<CommunicationViewProps> = ({
  userRole,
  settings: propSettings,
}) => {
  const [activeTab, setActiveTab] = useState<CommTab>('NOTICES');
  const [notices, setNotices] = useState<Notice[]>(() => api.getNotices());
  const [isNoticeComposerOpen, setIsNoticeComposerOpen] = useState(false);
  const [isSmsComposerOpen, setIsSmsComposerOpen] = useState(false);
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  const schoolSettings = propSettings || api.getSettings();
  const schoolName =
    schoolSettings?.schoolName || 'RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR';

  const isStaff = userRole !== 'STUDENT' && userRole !== 'PARENT';

  // Live real-time sync for notices & SMS events
  useRealtimeListener(['NOTICE', 'SMS', 'SESSION'], () => {
    refreshData();
  });

  const refreshData = async () => {
    const updated = await api.syncNotices();
    setNotices([...updated]);
    setRefreshTrigger((prev) => prev + 1);
  };

  useEffect(() => {
    refreshData();
  }, []);

  return (
    <div className="space-y-4">
      {/* Institutional Top Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white p-4 sm:p-5 rounded-xl border border-slate-200 shadow-2xs">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base sm:text-lg font-bold text-slate-900">
              Communication & Official Circulars
            </h2>
            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-50 text-blue-800 border border-blue-200">
              ERP v2026.1
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            {schoolName} • Omni-channel announcements, circulars & instant SMS broadcast gateway.
          </p>
        </div>

        {/* Global Action Buttons */}
        {isStaff && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setIsNoticeComposerOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold shadow-2xs transition-colors"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>Publish Notice</span>
            </button>

            <button
              onClick={() => setIsSmsComposerOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shadow-2xs transition-colors"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Send SMS</span>
            </button>
          </div>
        )}
      </div>

      {/* Tabs Navigation Bar */}
      <div className="flex items-center gap-1 border-b border-slate-200 bg-white px-3 pt-2 rounded-t-xl overflow-x-auto shadow-2xs">
        <button
          onClick={() => setActiveTab('NOTICES')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold border-b-2 whitespace-nowrap transition-colors ${
            activeTab === 'NOTICES'
              ? 'border-blue-700 text-blue-700 bg-blue-50/50 rounded-t-lg'
              : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <Bell className="w-3.5 h-3.5" />
          <span>Notices / Circulars</span>
          <span className="ml-1 px-1.5 py-0.2 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-600">
            {notices.length}
          </span>
        </button>

        {isStaff && (
          <>
            <button
              onClick={() => setActiveTab('SMS_CENTER')}
              className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold border-b-2 whitespace-nowrap transition-colors ${
                activeTab === 'SMS_CENTER'
                  ? 'border-blue-700 text-blue-700 bg-blue-50/50 rounded-t-lg'
                  : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>SMS Center</span>
            </button>

            <button
              onClick={() => setActiveTab('SMS_HISTORY')}
              className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold border-b-2 whitespace-nowrap transition-colors ${
                activeTab === 'SMS_HISTORY'
                  ? 'border-blue-700 text-blue-700 bg-blue-50/50 rounded-t-lg'
                  : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>SMS History</span>
            </button>

            <button
              onClick={() => setActiveTab('AUTOMATIC')}
              className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold border-b-2 whitespace-nowrap transition-colors ${
                activeTab === 'AUTOMATIC'
                  ? 'border-blue-700 text-blue-700 bg-blue-50/50 rounded-t-lg'
                  : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <Zap className="w-3.5 h-3.5" />
              <span>Automatic Notifications</span>
            </button>
          </>
        )}
      </div>

      {/* Tab Panels */}
      <div>
        {activeTab === 'NOTICES' && (
          <NoticesTab
            userRole={userRole}
            notices={notices}
            onRefresh={refreshData}
            onOpenComposer={() => setIsNoticeComposerOpen(true)}
          />
        )}

        {isStaff && activeTab === 'SMS_CENTER' && (
          <SmsCenterTab
            userRole={userRole}
            onRefreshHistory={() => setRefreshTrigger((prev) => prev + 1)}
          />
        )}

        {isStaff && activeTab === 'SMS_HISTORY' && (
          <SmsHistoryTab
            key={refreshTrigger}
            userRole={userRole}
          />
        )}

        {isStaff && activeTab === 'AUTOMATIC' && (
          <AutoNotificationsTab
            userRole={userRole}
            onRefreshAll={refreshData}
          />
        )}
      </div>

      {/* Global Notice Composer Modal */}
      {isNoticeComposerOpen && (
        <NoticeComposerModal
          onClose={() => setIsNoticeComposerOpen(false)}
          onSaved={() => {
            setIsNoticeComposerOpen(false);
            refreshData();
          }}
        />
      )}

      {/* Global SMS Composer Modal */}
      {isSmsComposerOpen && (
        <SmsComposerModal
          onClose={() => setIsSmsComposerOpen(false)}
          onSent={() => {
            setIsSmsComposerOpen(false);
            refreshData();
          }}
        />
      )}
    </div>
  );
};
