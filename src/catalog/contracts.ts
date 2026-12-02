import { ContractError, object, uuid, type Page } from '../api/contracts';

// Shared source: docs/CONTRATO-DETALLADO-PROPUESTA.md §8. USD text, never floats.
export type Category = { id: string; companyId: string; name: string; createdAt: string; updatedAt: string };
export type Product = Category & { code: string; categoryId: string; price: string; description: string | null; isActive: boolean };
export type ProductInput = Pick<Product, 'name' | 'code' | 'categoryId' | 'price' | 'description'>;
export type Filters = { q: string; categoryId: string | null; status: 'active' | 'inactive' | 'all' };
export const initialFilters = (): Filters => ({ q: '', categoryId: null, status: 'active' });
function requireValue(value: unknown): asserts value { if (!value) throw new ContractError(); }
function text(value: unknown, max: number): string {
  requireValue(typeof value === 'string' && value.trim() === value && value.length > 0 && [...value].length <= max && !/[\p{Cc}\p{Cs}]/u.test(value));
  return value;
}
function inputText(value: string, max: number): string {
  requireValue(!/[\p{Cc}\p{Cs}]/u.test(value));
  return text(value.trim(), max);
}
function canonicalId(value: unknown): string {
  const result = uuid(value); requireValue(result === result.toLowerCase()); return result;
}
function date(value: unknown): string {
  const v = text(value, 24);
  requireValue(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v);
  return v;
}
export function price(value: unknown): string {
  requireValue(typeof value === 'string' && /^(?:0|[1-9][0-9]{0,9})\.[0-9]{2}$/.test(value) && value.trim() === value);
  return value;
}
function base(v: Record<string, unknown>, companyId: string): Category {
  requireValue(v.companyId === companyId);
  const createdAt = date(v.createdAt); const updatedAt = date(v.updatedAt);
  requireValue(updatedAt >= createdAt);
  return { id: canonicalId(v.id), companyId, name: text(v.name, 150), createdAt, updatedAt };
}
const baseKeys = ['id', 'companyId', 'name', 'createdAt', 'updatedAt'];
export function category(value: unknown, companyId: string): Category { return base(object(value, baseKeys), companyId); }
export function product(value: unknown, companyId: string): Product {
  const v = object(value, [...baseKeys, 'code', 'categoryId', 'price', 'description', 'isActive']);
  requireValue(typeof v.isActive === 'boolean');
  return { ...base(v, companyId), code: text(v.code, 64), categoryId: canonicalId(v.categoryId), price: price(v.price),
    description: v.description === null ? null : text(v.description, 2000), isActive: v.isActive };
}
export function catalogPage<T extends Category>(value: unknown, parse: (value: unknown) => T): Page<T> {
  const v = object(value, ['items', 'nextCursor']);
  requireValue(Array.isArray(v.items) && v.items.length <= 20);
  requireValue(v.nextCursor === null || (typeof v.nextCursor === 'string' && /^[\x21-\x7e]{1,2048}$/.test(v.nextCursor)));
  const items = v.items.map(parse);
  requireValue(new Set(items.map(item => item.id)).size === items.length);
  requireValue(v.nextCursor === null || items.length === 20);
  for (let i = 1; i < items.length; i++) {
    const previous = items[i - 1]!; const current = items[i]!;
    requireValue(previous.createdAt < current.createdAt || (previous.createdAt === current.createdAt && previous.id < current.id));
  }
  return { items, nextCursor: v.nextCursor as string | null };
}
export function productBody(input: ProductInput): ProductInput {
  requireValue(input.description === null || !/[\p{Cc}\p{Cs}]/u.test(input.description));
  return { name: inputText(input.name, 150), code: inputText(input.code, 64), categoryId: canonicalId(input.categoryId),
    price: price(input.price), description: input.description === null || !input.description.trim() ? null : inputText(input.description, 2000) };
}
export function categoryBody(name: string): { name: string } { return { name: inputText(name, 150) }; }
export function productPath(filters: Filters, cursor?: string | null): string {
  requireValue(['active', 'inactive', 'all'].includes(filters.status) && !/[\p{Cc}\p{Cs}]/u.test(filters.q));
  const parameters = [`status=${filters.status}`];
  if (filters.q.trim()) parameters.push(`q=${encodeURIComponent(inputText(filters.q, 150))}`);
  if (filters.categoryId) parameters.push(`categoryId=${encodeURIComponent(canonicalId(filters.categoryId))}`);
  if (cursor) parameters.push(`cursor=${encodeURIComponent(cursor)}`);
  return `/products?${parameters.join('&')}`;
}
