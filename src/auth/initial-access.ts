import { ContractError } from '../api/contracts';
export type InitialGrant = { changeToken: string; expiresAt: string };
export function initialGrant(value: unknown): InitialGrant | null {
  if (!value || typeof value !== 'object' || !('action' in value)) return null;
  const v = value as Record<string,unknown>;
  if (Object.keys(v).sort().join() !== 'action,changeToken,expiresAt' || v.action !== 'CHANGE_INITIAL_PASSWORD'
    || typeof v.changeToken !== 'string' || !/^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/.test(v.changeToken)
    || typeof v.expiresAt !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v.expiresAt)
    || !Number.isFinite(Date.parse(v.expiresAt)) || new Date(v.expiresAt).toISOString() !== v.expiresAt) throw new ContractError();
  return { changeToken:v.changeToken,expiresAt:v.expiresAt };
}
