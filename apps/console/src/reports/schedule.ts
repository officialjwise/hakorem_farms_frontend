/**
 * A report schedule's time, as `createReportSchedule` takes it (2.56.0): a cron in Africa/Accra of
 * minute, hour, then a day of the month 1 to 28 or `*`, `*`, and a day of the week 0 to 6 or `*`; daily,
 * weekly or monthly, never both days. The form asks in words (how often, which day, what time) and this
 * writes the cron; a cron read back is put into words the same way. Anything else the API might hold is
 * shown as it is, never guessed at.
 */

export type Frequency = 'DAILY' | 'WEEKLY' | 'MONTHLY';

export interface ScheduleTime {
  frequency: Frequency;
  /** 0 to 23, Accra time. */
  hour: number;
  /** 0 to 59. */
  minute: number;
  /** 0 (Sunday) to 6, for WEEKLY. */
  dayOfWeek: number;
  /** 1 to 28, for MONTHLY. */
  dayOfMonth: number;
}

const NUMBER = /^(0|[1-9][0-9]?)$/;

function field(value: string | undefined, min: number, max: number): number | null {
  if (value === undefined || !NUMBER.test(value)) return null;
  const n = Number.parseInt(value, 10);
  return n >= min && n <= max ? n : null;
}

/** The cron for a time chosen in the form. */
export function cronOf(time: ScheduleTime): string {
  const day = time.frequency === 'MONTHLY' ? String(time.dayOfMonth) : '*';
  const weekday = time.frequency === 'WEEKLY' ? String(time.dayOfWeek) : '*';
  return `${time.minute} ${time.hour} ${day} * ${weekday}`;
}

/** The time a cron of the API's shape stands for, or null for anything else. */
export function timeOf(cron: string): ScheduleTime | null {
  const parts = cron.trim().split(/\s+/);
  if (parts.length !== 5) return null;
  const [m, h, dom, month, dow] = parts;
  const minute = field(m, 0, 59);
  const hour = field(h, 0, 23);
  if (minute === null || hour === null || month !== '*') return null;
  const base = { hour, minute, dayOfWeek: 1, dayOfMonth: 1 };
  if (dom === '*' && dow === '*') return { ...base, frequency: 'DAILY' };
  if (dom === '*') {
    const dayOfWeek = field(dow, 0, 6);
    return dayOfWeek === null ? null : { ...base, frequency: 'WEEKLY', dayOfWeek };
  }
  if (dow === '*') {
    const dayOfMonth = field(dom, 1, 28);
    return dayOfMonth === null ? null : { ...base, frequency: 'MONTHLY', dayOfMonth };
  }
  return null;
}

/** "06:30", the clock time a schedule runs at in Accra. */
export function clockOf(time: Pick<ScheduleTime, 'hour' | 'minute'>): string {
  return `${String(time.hour).padStart(2, '0')}:${String(time.minute).padStart(2, '0')}`;
}
