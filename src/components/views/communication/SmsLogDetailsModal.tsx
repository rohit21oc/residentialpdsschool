import React from 'react';
import {
  X,
  MessageSquare,
  CheckCircle2,
  AlertCircle,
  Clock,
  Phone,
  User,
  KeyRound,
  ShieldCheck,
} from 'lucide-react';
import { SmsLog } from '../../../types';

interface SmsLogDetailsModalProps {
  log: SmsLog | null;
  onClose: () => void;
}

export const SmsLogDetailsModal: React.FC<SmsLogDetailsModalProps> = ({
  log,
  onClose,
}) => {
  if (!log) return null;

  const isSuccess = log.status === 'SENT' || log.status === 'DELIVERED';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-slate-200 bg-slate-50/80">
          <div className="flex items-center gap-2">
            <div className={`p-2 rounded-lg text-white ${isSuccess ? 'bg-emerald-600' : 'bg-rose-600'}`}>
              <MessageSquare className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">SMS Gateway Dispatch Audit</h3>
              <p className="text-xs text-slate-500">
                Log ID: <span className="font-mono text-slate-700">{log.id}</span>
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto text-xs">
          {/* Status & Trigger Row */}
          <div className="flex items-center justify-between p-3 rounded-xl border bg-slate-50 border-slate-200">
            <div>
              <span className="text-[10px] text-slate-400 font-semibold uppercase block">Delivery Status</span>
              {isSuccess ? (
                <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  <span>SENT / DELIVERED</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-700">
                  <AlertCircle className="w-3.5 h-3.5 text-rose-600" />
                  <span>FAILED</span>
                </span>
              )}
            </div>

            <div className="text-right">
              <span className="text-[10px] text-slate-400 font-semibold uppercase block">Trigger Type</span>
              <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-blue-100 text-blue-800 border border-blue-200">
                {log.triggerType}
              </span>
            </div>
          </div>

          {/* Failure Alert if any */}
          {log.errorReason && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 space-y-0.5">
              <span className="font-bold block text-xs">Failure Reason:</span>
              <p className="text-[11px] font-mono leading-relaxed">{log.errorReason}</p>
            </div>
          )}

          {/* Recipient & Student Grid */}
          <div className="grid grid-cols-2 gap-3 p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
            <div>
              <span className="text-[10px] text-slate-400 font-semibold uppercase block">Recipient</span>
              <div className="font-bold text-slate-900 mt-0.5">{log.recipientName}</div>
              <div className="font-mono text-blue-700 mt-0.5">+91 {log.recipientPhone}</div>
              <div className="text-[10px] text-slate-500">Role: {log.recipientRole || 'PARENT'}</div>
            </div>

            <div>
              <span className="text-[10px] text-slate-400 font-semibold uppercase block">Linked Student</span>
              <div className="font-bold text-slate-900 mt-0.5">{log.studentName || '—'}</div>
              {log.admissionNumber && (
                <div className="text-[11px] text-slate-600">Adm: {log.admissionNumber}</div>
              )}
              {log.className && (
                <div className="text-[11px] text-slate-600">
                  Class: {log.className} {log.section ? `(${log.section})` : ''}
                </div>
              )}
            </div>
          </div>

          {/* Full Message Text */}
          <div className="space-y-1.5">
            <span className="font-bold text-slate-700 uppercase tracking-wider text-[11px] block">
              Dispatched Message Body
            </span>
            <div className="p-3.5 bg-slate-900 text-emerald-400 rounded-xl font-mono text-xs leading-relaxed border border-slate-800 select-text">
              {log.message}
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Characters: {log.characterCount || log.message.length}</span>
              <span>Credit Units: {log.smsUnits || 1} SMS</span>
            </div>
          </div>

          {/* Technical Metadata */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5 text-[11px]">
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Sent At Timestamp:</span>
              <span className="font-mono text-slate-700">{log.sentAt}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Gateway Provider:</span>
              <span className="font-bold text-slate-800">{log.provider || 'PDS_SMS_GATEWAY'}</span>
            </div>
            {log.providerMessageId && (
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Gateway Message ID:</span>
                <span className="font-mono text-slate-700">{log.providerMessageId}</span>
              </div>
            )}
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Dispatched By:</span>
              <span className="font-semibold text-slate-800">{log.sentBy || 'System'}</span>
            </div>
            <div className="flex items-start justify-between gap-2 pt-1 border-t border-slate-200">
              <span className="text-slate-500 shrink-0">Idempotency Key:</span>
              <span className="font-mono text-[10px] text-slate-600 break-all text-right">
                {log.idempotencyKey}
              </span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end p-4 border-t border-slate-200 bg-slate-50">
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-800 hover:bg-slate-900 text-white rounded-lg text-xs font-bold transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
