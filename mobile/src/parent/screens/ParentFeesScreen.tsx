import React, { useMemo, useState } from 'react';
import { View, TouchableOpacity, Modal, ScrollView, StyleSheet } from 'react-native';
import { TH, FONT } from '../../theme/teacherHome';
import { T } from '../../components/teacher-home/T';
import { Icon } from '../../components/teacher-home/Icon';
import { Card, CardMessage } from '../../components/teacher-home/ListParts';
import { apiService } from '../../services/apiService';
import { useChildData, useParentChildren, NoActiveChild } from '../ParentChildContext';
import { Banner, Figure, ParentHeader, Pill, Screen, Segmented, SkeletonList, SPACE, StateBlock, Tone } from '../ui';
import { formatDisplayDate, formatRupees, ledgerPending, ledgerState, ledgerTotal, LedgerState, summarizeFees } from '../../utils/parentRules';

const LEDGER_UI: Record<LedgerState, { label: string; tone: Tone }> = {
  PAID: { label: 'Paid', tone: 'success' },
  PARTIAL: { label: 'Part paid', tone: 'warning' },
  OVERDUE: { label: 'Overdue', tone: 'danger' },
  DUE: { label: 'Due', tone: 'info' },
};

const methodLabel = (m?: string) => (m ? m.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase()) : '');

export const ParentFeesScreen: React.FC<{ onOpenChildren: () => void }> = ({ onOpenChildren }) => {
  const { activeChild } = useParentChildren();
  const [tab, setTab] = useState<'invoices' | 'payments'>('invoices');
  const [openLedger, setOpenLedger] = useState<any | null>(null);
  const [openPayment, setOpenPayment] = useState<any | null>(null);

  const fees = useChildData(async (c, o) => {
    const [l, p] = await Promise.all([apiService.getChildFeeLedgers(c.id, o), apiService.getChildPayments(c.id, o)]);
    if (!l.ok) return { ok: false, status: l.status, error: l.error };
    return { ok: true, data: { ledgers: l.data, payments: p.ok ? p.data : [], paymentsFailed: !p.ok } };
  });

  const ledgers = useMemo(
    () => [...(fees.data?.ledgers || [])].sort((a: any, b: any) => String(b.dueDate || '').localeCompare(String(a.dueDate || ''))),
    [fees.data]
  );
  const payments = useMemo(
    () => [...(fees.data?.payments || [])].sort((a: any, b: any) => String(b.paymentDate || '').localeCompare(String(a.paymentDate || ''))),
    [fees.data]
  );
  const summary = useMemo(() => (fees.data ? summarizeFees(fees.data.ledgers, fees.data.payments) : null), [fees.data]);

  return (
    <Screen header={<ParentHeader title="Fees" child={activeChild} onPressChild={onOpenChildren} />} refreshing={fees.refreshing} onRefresh={fees.refresh}>
      {!activeChild ? (
        <NoActiveChild />
      ) : fees.state === 'error' && !fees.data ? (
        <StateBlock kind="error" title="Fee records could not be loaded" message={fees.error} onRetry={fees.reload} />
      ) : fees.state === 'loading' && !fees.data ? (
        <SkeletonList rows={4} />
      ) : summary && summary.ledgerCount === 0 && payments.length === 0 ? (
        <StateBlock kind="empty" icon="wallet" title="No fee records yet" message="The school has not issued any fee bills for this child." />
      ) : (
        <>
          {fees.state === 'error' && <Banner text="Could not refresh. Showing the last loaded records." onRetry={fees.refresh} />}
          {fees.data?.paymentsFailed && <Banner text="Payment history could not be loaded." onRetry={fees.refresh} />}

          {summary && (
            <Card gap={SPACE.md}>
              <View>
                <T style={styles.dueLabel}>Outstanding</T>
                <T style={[styles.due, { color: summary.totalPending > 0 ? '#B42318' : '#16803C' }]}>
                  {summary.totalPending > 0 ? formatRupees(summary.totalPending) : 'Nothing due'}
                </T>
                {summary.overdue > 0 && (
                  <T style={styles.overdue}>
                    {formatRupees(summary.overdue)} overdue across {summary.overdueCount} {summary.overdueCount === 1 ? 'bill' : 'bills'}
                  </T>
                )}
              </View>
              <View style={styles.figures}>
                <Figure label="Total billed" value={formatRupees(summary.totalBilled)} />
                <Figure label="Paid" value={formatRupees(summary.totalPaid)} tone="success" />
              </View>
              {summary.totalPending > 0 && <T style={styles.payNote}>Please pay at the school accounts office or by official school bank transfer.</T>}
            </Card>
          )}

          <Segmented
            options={[
              { value: 'invoices', label: `Bills (${ledgers.length})` },
              { value: 'payments', label: `Payments (${payments.length})` },
            ]}
            value={tab}
            onChange={(v) => setTab(v as 'invoices' | 'payments')}
          />

          {tab === 'invoices' ? (
            <Card gap={0}>
              {ledgers.length === 0 ? (
                <CardMessage text="No bills issued yet." />
              ) : (
                ledgers.map((l: any, i: number) => {
                  const st = ledgerState(l);
                  return (
                    <TouchableOpacity
                      key={l.id || i}
                      style={[styles.row, i > 0 && styles.rowBorder]}
                      onPress={() => setOpenLedger(l)}
                      activeOpacity={0.7}
                      accessibilityRole="button"
                      accessibilityLabel={`${l.feeType || l.feeMonth || 'Bill'}, ${formatRupees(ledgerTotal(l))}, ${LEDGER_UI[st].label}`}
                    >
                      <View style={styles.rowText}>
                        <T style={styles.rowTitle} numberOfLines={2}>
                          {l.feeType || l.feeMonth || 'Fee bill'}
                        </T>
                        <T style={styles.rowSub}>{l.dueDate ? `Due ${formatDisplayDate(l.dueDate)}` : 'No due date'}</T>
                      </View>
                      <View style={styles.rowRight}>
                        <T style={styles.amount}>{formatRupees(ledgerTotal(l))}</T>
                        <Pill label={LEDGER_UI[st].label} tone={LEDGER_UI[st].tone} />
                      </View>
                    </TouchableOpacity>
                  );
                })
              )}
            </Card>
          ) : (
            <Card gap={0}>
              {payments.length === 0 ? (
                <CardMessage text="No payments recorded yet." />
              ) : (
                payments.map((p: any, i: number) => (
                  <TouchableOpacity
                    key={p.id || p.receiptNumber || i}
                    style={[styles.row, i > 0 && styles.rowBorder]}
                    onPress={() => setOpenPayment(p)}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityLabel={`Receipt ${p.receiptNumber || ''}, ${formatRupees(Number(p.amount))}`}
                  >
                    <View style={styles.rowIcon}>
                      <Icon name="receipt" size={18} color={TH.royal} />
                    </View>
                    <View style={styles.rowText}>
                      <T style={styles.rowTitle} numberOfLines={1}>
                        {p.receiptNumber || 'Receipt'}
                      </T>
                      <T style={styles.rowSub} numberOfLines={1}>
                        {[formatDisplayDate(String(p.paymentDate || '').substring(0, 10)), methodLabel(p.paymentMethod || p.paymentMode)].filter(Boolean).join(' · ')}
                      </T>
                    </View>
                    <T style={styles.amount}>{formatRupees(Number(p.amount))}</T>
                  </TouchableOpacity>
                ))
              )}
            </Card>
          )}
        </>
      )}

      <DetailSheet visible={!!openLedger} title={openLedger?.feeType || 'Fee bill'} onClose={() => setOpenLedger(null)}>
        {openLedger && (
          <>
            {(openLedger.breakdown || []).map((b: any, i: number) => (
              <Line key={i} label={b.head || 'Fee'} value={formatRupees(Number(b.amount))} />
            ))}
            {Number(openLedger.fine) > 0 && <Line label="Late fee" value={formatRupees(Number(openLedger.fine))} />}
            {Number(openLedger.discount) > 0 && <Line label="Concession" value={`-${formatRupees(Number(openLedger.discount))}`} />}
            <View style={styles.sheetDivider} />
            <Line label="Total" value={formatRupees(ledgerTotal(openLedger))} strong />
            <Line label="Paid" value={formatRupees(Number(openLedger.paidAmount) || 0)} />
            <Line label="Pending" value={formatRupees(ledgerPending(openLedger))} strong />
            {!!openLedger.dueDate && <Line label="Due date" value={formatDisplayDate(openLedger.dueDate)} />}
            {!!openLedger.invoiceNumber && <Line label="Invoice no." value={openLedger.invoiceNumber} />}
          </>
        )}
      </DetailSheet>

      <DetailSheet visible={!!openPayment} title={openPayment?.receiptNumber ? `Receipt ${openPayment.receiptNumber}` : 'Receipt'} onClose={() => setOpenPayment(null)}>
        {openPayment && (
          <>
            <Line label="Amount paid" value={formatRupees(Number(openPayment.amount))} strong />
            {!!openPayment.paymentDate && <Line label="Date" value={formatDisplayDate(String(openPayment.paymentDate).substring(0, 10))} />}
            {!!(openPayment.paymentMethod || openPayment.paymentMode) && <Line label="Mode" value={methodLabel(openPayment.paymentMethod || openPayment.paymentMode)} />}
            {!!openPayment.transactionReference && <Line label="Reference" value={openPayment.transactionReference} />}
            {!!(openPayment.feeType || openPayment.feeMonth) && <Line label="For" value={openPayment.feeType || openPayment.feeMonth} />}
            {Number(openPayment.fine) > 0 && <Line label="Late fee" value={formatRupees(Number(openPayment.fine))} />}
            {Number(openPayment.discount) > 0 && <Line label="Concession" value={formatRupees(Number(openPayment.discount))} />}
            {typeof openPayment.balanceDue === 'number' && <Line label="Balance after payment" value={formatRupees(openPayment.balanceDue)} />}
            <T style={styles.sheetNote}>A printable PDF of this receipt can be downloaded from the school website parent portal.</T>
          </>
        )}
      </DetailSheet>
    </Screen>
  );
};

const Line: React.FC<{ label: string; value: string; strong?: boolean }> = ({ label, value, strong }) => (
  <View style={styles.line}>
    <T style={[styles.lineLabel, strong && styles.lineStrong]} numberOfLines={2}>
      {label}
    </T>
    <T style={[styles.lineValue, strong && styles.lineStrong]}>{value}</T>
  </View>
);

/** Bottom sheet for details; Android back closes it (onRequestClose). */
const DetailSheet: React.FC<{ visible: boolean; title: string; onClose: () => void; children: React.ReactNode }> = ({ visible, title, onClose, children }) => (
  <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
    <View style={styles.backdrop}>
      <TouchableOpacity style={{ flex: 1 }} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" activeOpacity={1} />
      <View style={styles.sheet}>
        <View style={styles.sheetHeader}>
          <T style={styles.sheetTitle} numberOfLines={2}>
            {title}
          </T>
          <TouchableOpacity style={styles.close} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close">
            <Icon name="x" size={20} color={TH.navy} />
          </TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={{ gap: SPACE.sm, paddingBottom: SPACE.xl }}>{children}</ScrollView>
      </View>
    </View>
  </Modal>
);

const styles = StyleSheet.create({
  dueLabel: { fontFamily: FONT.medium, fontSize: 12, color: TH.muted },
  due: { fontFamily: FONT.bold, fontSize: 28, marginTop: 2 },
  overdue: { fontFamily: FONT.medium, fontSize: 13, color: '#B42318', marginTop: 2 },
  figures: { flexDirection: 'row', gap: SPACE.lg, paddingTop: SPACE.md, borderTopWidth: 1, borderTopColor: TH.border },
  payNote: { fontFamily: FONT.regular, fontSize: 12, lineHeight: 17, color: TH.muted },
  row: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: SPACE.md, paddingVertical: SPACE.sm },
  rowBorder: { borderTopWidth: 1, borderTopColor: TH.border },
  rowIcon: { width: 36, height: 36, borderRadius: 10, backgroundColor: TH.tile, alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  rowTitle: { fontFamily: FONT.semibold, fontSize: 14, color: TH.ink },
  rowSub: { fontFamily: FONT.regular, fontSize: 12, color: TH.muted },
  rowRight: { alignItems: 'flex-end', gap: 4 },
  amount: { fontFamily: FONT.bold, fontSize: 14, color: TH.ink },
  backdrop: { flex: 1, backgroundColor: 'rgba(11,31,75,0.45)' },
  sheet: { maxHeight: '80%', backgroundColor: TH.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: SPACE.lg, paddingTop: SPACE.md },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', gap: SPACE.sm, marginBottom: SPACE.sm },
  sheetTitle: { flex: 1, fontFamily: FONT.heading, fontSize: 18, color: TH.navy },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
  sheetDivider: { height: 1, backgroundColor: TH.border, marginVertical: SPACE.xs },
  sheetNote: { marginTop: SPACE.sm, fontFamily: FONT.regular, fontSize: 12, lineHeight: 17, color: TH.muted },
  line: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: SPACE.md, minHeight: 28 },
  lineLabel: { flex: 1, fontFamily: FONT.regular, fontSize: 14, color: TH.muted },
  lineValue: { fontFamily: FONT.medium, fontSize: 14, color: TH.ink, textAlign: 'right' },
  lineStrong: { fontFamily: FONT.bold, color: TH.ink },
});
