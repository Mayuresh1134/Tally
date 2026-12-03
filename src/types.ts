/** A calendar date in local time, written YYYY-MM-DD. */
export type ISODate = string;
/** A clock time, written HH:MM (24-hour). */
export type HHMM = string;

export interface Category {
  id: string;
  name: string;
  color: string;
  /** Weekly goal in minutes. */
  weeklyTargetMin: number;
  archived?: boolean;
}

export interface Session {
  id: string;
  categoryId: string;
  date: ISODate;
  start?: HHMM;
  end?: HHMM;
  minutes: number;
  note?: string;
  /** How focused the session felt, 1 (scattered) to 5 (deep). */
  focus?: number;
  /** Job application this time was spent on. */
  applicationId?: string;
}

export interface RunningTimer {
  categoryId: string;
  /** Epoch milliseconds. */
  startedAt: number;
  applicationId?: string;
}

export const STATUSES = [
  'wishlist',
  'applied',
  'screening',
  'interview',
  'offer',
  'rejected',
  'ghosted',
  'withdrawn',
] as const;
export type Status = (typeof STATUSES)[number];

export const DEADLINE_KINDS = ['application', 'assessment', 'interview', 'offer', 'followup', 'other'] as const;
export type DeadlineKind = (typeof DEADLINE_KINDS)[number];

export interface Deadline {
  id: string;
  kind: DeadlineKind;
  date: ISODate;
  time?: HHMM;
  label?: string;
  done: boolean;
}

export interface StatusChange {
  status: Status;
  date: ISODate;
}

export interface Application {
  id: string;
  company: string;
  role: string;
  link?: string;
  location?: string;
  workMode?: 'onsite' | 'hybrid' | 'remote' | '';
  status: Status;
  source?: string;
  contactName?: string;
  contactEmail?: string;
  salary?: string;
  resumeVersion?: string;
  notes?: string;
  foundOn?: ISODate;
  appliedOn?: ISODate;
  deadlines: Deadline[];
  history: StatusChange[];
  createdAt: number;
  updatedAt: number;
}

export interface Settings {
  /** 1 = Monday, 0 = Sunday. */
  weekStartsOn: 0 | 1;
  applicationsPerWeek: number;
  theme: 'system' | 'light' | 'dark';
}

export interface AppData {
  app: 'tally';
  version: 1;
  categories: Category[];
  sessions: Session[];
  applications: Application[];
  /** Days marked as rest or holiday: they lower that week's goal instead of counting against it. */
  offDays: ISODate[];
  /** End-of-week notes, keyed by the week's first day. */
  reviews: Record<ISODate, string>;
  settings: Settings;
  timer: RunningTimer | null;
  /** Epoch milliseconds of the last change. */
  updatedAt: number;
}
