import React, { useEffect, useState } from 'react';
import { Bell, History, MessageSquare, Plus, Send } from 'lucide-react';
import { Notice, UserRole, SchoolSettings } from '../../types';
import { api } from '../../services/api';
import { useRealtimeListener } from '../../hooks/useRealtime';
import { NoticesTab } from './communication/NoticesTab';
import { SmsCenterTab } from './communication/SmsCenterTab';
import { SmsHistoryTab } from './communication/SmsHistoryTab';
import { NoticeComposerModal } from './communication/NoticeComposerModal';
import { SmsComposerModal } from './communication/SmsComposerModal';
import { ParentEventsPanel } from '../parent/ParentEventsPanel';
import { canPublishNotices, canSendSms, canViewSms } from '../../utils/communicationAccess';

interface CommunicationViewProps {
  userRole: UserRole;
  settings?: SchoolSettings;
}

export type CommTab = 'NOTICES' | 'SMS_CENTER' | 'SMS_HISTORY';

/**
 * Notices & SMS. Each role sees only what the server lets it do:
 * publishing (admins, teachers), SMS sending (admins, teachers) and SMS
 * history (those plus accountants). Students and parents see notices only.
 */
export const CommunicationView: React.FC<CommunicationViewProps> = ({ userRole }) => {
  const [activeTab, setActiveTab] = useState<CommTab>('NOTICES');
  const [notices, setNotices] = useState<Notice[]>(() => api.getNotices());
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isNoticeComposerOpen, setIsNoticeComposerOpen] = useState(false);
  const [isSmsComposerOpen, setIsSmsComposerOpen] = useState(false);
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  const mayPublish = canPublishNotices(userRole);
  const maySend = canSendSms(userRole);
  const mayViewSms = canViewSms(userRole);

  const refreshData = async () => {
    try {
      const updated = await api.syncNotices();
      setNotices([...updated]);
      setLoadError(null);
    } catch {
      setLoadError('Notices could not be loaded. Showing the last saved list.');
    } finally {
      setLoaded(true);
      setRefreshTrigger((prev) => prev + 1);
    }
  };

  useRealtimeListener(['NOTICE', 'SMS', 'SESSION'], () => {
    refreshData();
  });

  useEffect(() => {
    refreshData();
  }, []);

  const tabs: { id: CommTab; label: string; icon: React.ElementType; show: boolean }[] = [
    { id: 'NOTICES', label: 'Notices', icon: Bell, show: true },
    { id: 'SMS_CENTER', label: 'Send SMS', icon: MessageSquare, show: mayViewSms },
    { id: 'SMS_HISTORY', label: 'SMS history', icon: History, show: mayViewSms },
  ];
  const visibleTabs = tabs.filter((t) => t.show);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg sm:text-xl font-semibold text-slate-900">Notices &amp; SMS</h2>
        {activeTab === 'NOTICES' && mayPublish && (
          <button
            onClick={() => setIsNoticeComposerOpen(true)}
            className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            New notice
          </button>
        )}
        {activeTab !== 'NOTICES' && maySend && (
          <button
            onClick={() => setIsSmsComposerOpen(true)}
            className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold"
          >
            <Send className="w-4 h-4" aria-hidden="true" />
            Custom SMS
          </button>
        )}
      </div>

      {visibleTabs.length > 1 && (
        <div role="tablist" aria-label="Notices and SMS" className="flex gap-1 border-b border-slate-200 overflow-x-auto">
          {visibleTabs.map((t) => {
            const Icon = t.icon;
            const on = activeTab === t.id;
            return (
              <button
                key={t.id}
                role="tab"
                aria-selected={on}
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center gap-2 h-11 px-4 -mb-px text-sm font-medium border-b-2 whitespace-nowrap ${
                  on ? 'border-blue-700 text-blue-800' : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4" aria-hidden="true" />
                {t.label}
                {t.id === 'NOTICES' && <span className="ml-0.5 text-xs text-slate-500 tabular-nums">{notices.length}</span>}
              </button>
            );
          })}
        </div>
      )}

      {loadError && <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">{loadError}</p>}

      {activeTab === 'NOTICES' && (
        <NoticesTab userRole={userRole} notices={notices} loaded={loaded} onRefresh={refreshData} onOpenComposer={() => setIsNoticeComposerOpen(true)} />
      )}
      {activeTab === 'NOTICES' && userRole === 'PARENT' && (
        <div className="mt-5">
          <ParentEventsPanel />
        </div>
      )}
      {mayViewSms && activeTab === 'SMS_CENTER' && (
        <SmsCenterTab userRole={userRole} onRefreshHistory={() => setRefreshTrigger((prev) => prev + 1)} onOpenComposer={() => setIsSmsComposerOpen(true)} />
      )}
      {mayViewSms && activeTab === 'SMS_HISTORY' && <SmsHistoryTab key={refreshTrigger} userRole={userRole} />}

      {isNoticeComposerOpen && (
        <NoticeComposerModal
          onClose={() => setIsNoticeComposerOpen(false)}
          onSaved={() => {
            setIsNoticeComposerOpen(false);
            refreshData();
          }}
        />
      )}
      {isSmsComposerOpen && (
        <SmsComposerModal
          onClose={() => setIsSmsComposerOpen(false)}
          onSent={() => {
            refreshData();
          }}
        />
      )}
    </div>
  );
};
