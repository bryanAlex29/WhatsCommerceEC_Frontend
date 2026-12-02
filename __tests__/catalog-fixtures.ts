import { Session } from '../src/auth/session';
import type { Transport } from '../src/api/client';
import { CatalogStore } from '../src/catalog/store';
import type { Product } from '../src/catalog/contracts';

export const cid = '11111111-1111-4111-8111-111111111111';
export const other = '22222222-2222-4222-8222-222222222222';
export const pid = '33333333-3333-4333-8333-333333333333';
export const catId = '44444444-4444-4444-8444-444444444444';
export const stamp = '2026-12-01T12:00:00.000Z';
export const cat = { id: catId, companyId: cid, name: 'Categoría sintética', createdAt: stamp, updatedAt: stamp };
export const item: Product = { id: pid, companyId: cid, name: 'Producto sintético', code: 'SKU-01', categoryId: catId,
  price: '12.50', description: null, isActive: true, createdAt: stamp, updatedAt: stamp };
export const tokens = (refresh = 'a'.repeat(43), access = 'e30.e30.fixture') => ({ accessToken: access, tokenType: 'Bearer', expiresIn: 900,
  refreshToken: refresh, refreshExpiresAt: '2027-01-01T00:00:00.000Z', user: { id: cid, email: 'synthetic@example.test', platformRole: null } });
export const membership = (id = cid, admin = true) => ({ companyId: id, tradeName: id === cid ? 'Empresa sintética' : 'Otra empresa sintética', status: 'ACTIVE', role: admin ? 'COMPANY_ADMIN' : 'SELLER' });
export function company(id = cid, admin = true) {
  const base = { id, tradeName: id === cid ? 'Empresa sintética' : 'Otra empresa sintética', status: 'ACTIVE' };
  return admin ? { ...base, representation: 'FULL', legalName: 'Synthetic', ruc: '1234567890123', taxAddress: 'Synthetic',
    contactEmail: 'synthetic@example.test', contactPhone: '+593999999999', createdAt: stamp, updatedAt: stamp } : { ...base, representation: 'BASIC' };
}
export function fixture(admin = true) {
  let current = { ...item };
  const storage = { read: jest.fn(async (): Promise<string | null> => null), write: jest.fn(async () => {}), clear: jest.fn(async () => {}) };
  const transport = jest.fn<ReturnType<Transport>, Parameters<Transport>>().mockImplementation(async (path, options) => {
    if (path === '/auth/login') return tokens();
    if (path === '/auth/refresh') return tokens('b'.repeat(43), 'e30.e30.renewed');
    if (path === '/auth/logout') return undefined;
    if (path === '/me/companies') return { items: [membership(cid, admin), membership(other, admin)], nextCursor: null };
    if (path === `/companies/${cid}`) return company(cid, admin);
    if (path === `/companies/${other}`) return company(other, admin);
    if (path.includes('/products?')) return { items: [current], nextCursor: null };
    if (path.endsWith('/categories') && options?.method !== 'POST') return { items: [cat], nextCursor: null };
    if (path.endsWith('/categories') && options?.method === 'POST') return { ...cat, ...options.body as object };
    if (path.endsWith(`/categories/${catId}`)) return { ...cat, ...options?.body as object };
    if (path.endsWith('/deactivate')) { current = { ...current, isActive: false }; return current; }
    if (path.endsWith('/products') || path.endsWith(`/products/${pid}`)) {
      if (options?.method === 'POST' || options?.method === 'PATCH') current = { ...current, ...options.body as object };
      return current;
    }
    throw new Error('UNEXPECTED_TEST_PATH');
  });
  const session = new Session(storage, transport);
  return { session, storage, transport };
}
export async function ready(admin = true) {
  const f = fixture(admin); await f.session.login('synthetic@example.test', 'SyntheticPassword!'); await f.session.selectCompany(cid);
  const store = new CatalogStore(f.session); const disconnect = store.connect();
  return { ...f, store, disconnect };
}
export function deferred<T>() {
  let resolve!: (value: T) => void; let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
