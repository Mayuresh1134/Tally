import { createContext, useContext } from 'react';
import type { Session } from './types';

export type SessionDraft = Partial<Session> & { date: string };

export interface UI {
  openSession: (draft: SessionDraft) => void;
  openApplication: (id: string | null) => void;
  go: (route: Route, params?: Record<string, string>) => void;
}

export type Route = 'calendar' | 'review' | 'applications' | 'settings';

export const UIContext = createContext<UI | null>(null);

export function useUI(): UI {
  const c = useContext(UIContext);
  if (!c) throw new Error('useUI outside provider');
  return c;
}
