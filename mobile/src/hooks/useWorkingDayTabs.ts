import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiService } from '../services/apiService';
import { WEEK_ORDER, pickInitialDay, weekdayNameIST, workingWeekDays } from '../utils/workingDays';

/**
 * School working days from School Settings -> School Working Days (the same setting the website's
 * timetable uses). Days that are not ticked there are weekly offs and get no timetable tab.
 *
 * If the settings cannot be loaded, the days that actually have timetable slots (`slotDays`) are used,
 * so a weekly off is never shown just because the network failed. Only when neither is known does it
 * fall back to Monday-Saturday (the server's default).
 */
export function useWorkingDays(slotDays?: readonly string[]) {
  const [raw, setRaw] = useState<string[] | undefined>(undefined);
  const [loaded, setLoaded] = useState(false);

  const reload = useCallback(async () => {
    try {
      const r = await apiService.getSchoolSettings();
      const wd = r.ok ? (r.data as any)?.workingDays : undefined;
      setRaw(Array.isArray(wd) && wd.length > 0 ? wd : undefined);
    } catch {
      /* keep what we have */
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const slotKey = (slotDays || []).join('|');
  const days = useMemo(() => {
    if (raw) return workingWeekDays(raw);
    const fromSlots = WEEK_ORDER.filter((d) => (slotDays || []).some((s) => String(s).trim().toLowerCase() === d.toLowerCase()));
    return fromSlots.length > 0 ? fromSlots : workingWeekDays(undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [raw, slotKey]);

  return { days, loaded, reload };
}

/** Working days plus the selected day tab (today when it is a working day, else the first working day). */
export function useWorkingDayTabs(slotDays?: readonly string[]) {
  const { days, loaded, reload } = useWorkingDays(slotDays);
  const today = weekdayNameIST();
  const [picked, setPicked] = useState<string | null>(null);
  // Derived, so a day that stops being a working day can never stay selected.
  const day = picked && days.includes(picked) ? picked : pickInitialDay(days, today);
  return { days, day, setDay: setPicked, today, loaded, reload };
}
