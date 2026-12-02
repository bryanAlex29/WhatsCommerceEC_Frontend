import type { SessionState } from './session';

/** A cursor means there may be more memberships; never infer uniqueness from a partial page. */
export function companyEntry(state: Pick<SessionState, 'listLoaded' | 'companies' | 'nextCursor'>): 'unknown' | 'empty' | 'single' | 'multiple' {
  if (!state.listLoaded) return 'unknown';
  if (state.companies.length > 1) return 'multiple';
  if (state.nextCursor !== null) return 'unknown';
  return state.companies.length === 1 ? 'single' : 'empty';
}
