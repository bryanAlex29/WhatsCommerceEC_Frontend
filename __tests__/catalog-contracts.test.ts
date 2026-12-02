import { ContractError } from '../src/api/contracts';
import { catalogPage, category, categoryBody, initialFilters, price, product, productBody, productPath } from '../src/catalog/contracts';
import { cat, catId, cid, item, other, stamp } from './catalog-fixtures';

it('valida DTO de catálogo exactos, empresa y dinero textual', () => {
  expect(product(item, cid)).toEqual(item); expect(category(cat, cid)).toEqual(cat);
  expect(productBody({ ...item, name: '  Cafe\u0301  ', code: '  sku-01  ', description: '  ' }))
    .toEqual({ name: 'Cafe\u0301', code: 'sku-01', categoryId: catId, price: '12.50', description: null });
  expect(categoryBody('  Categoría  ')).toEqual({ name: 'Categoría' });
});
it.each([0.1, null, '', '1', '01.00', '1.0', '1.000', '-1.00', '+1.00', '1,00', '1e2', ' 1.00', '1.00\n', '10000000000.00', '１２.５０'])('rechaza precio no canónico %j', value => {
  expect(() => price(value)).toThrow(ContractError);
});
it.each(['0.00', '0.01', '0.10', '9999999999.99'])('no redondea ni convierte USD %s', value => { expect(price(value)).toBe(value); });
it.each([{ ...item, companyId: other }, { ...item, stock: 0 }, { ...item, isActive: 'true' }, { ...item, price: 12.5 },
  { ...item, name: '\nNombre' }, { ...item, name: '😀'.repeat(151) }, { ...item, description: '' }, { ...item, categoryId: 'invalid' },
  { ...item, updatedAt: '2026-01-01T00:00:00.000Z' }, { ...item, id: 'AAAAAAAA-aaaa-4aaa-8aaa-aaaaaaaaaaaa' },
])('rechaza DTO malformado/cruzado %j', raw => { expect(() => product(raw, cid)).toThrow(ContractError); });
it('controla puntos de código y rechaza controles antes del trim de entrada', () => {
  expect(productBody({ ...item, name: '😀'.repeat(150) }).name).toHaveLength(300);
  for (const patch of [{ name: '\nName' }, { code: '\tSKU' }, { description: '\n' }, { categoryId: 'invalid' }, { code: 'a'.repeat(65) }]) {
    expect(() => productBody({ ...item, ...patch })).toThrow();
  }
  expect(() => categoryBody('\nNombre')).toThrow();
});
it('construye filtros codificados, sin límite arbitrario ni role/companyId cliente', () => {
  expect(productPath(initialFilters())).toBe('/products?status=active');
  expect(productPath({ q: '  %_&?  ', categoryId: catId, status: 'all' }, 'opaque+token'))
    .toBe(`/products?status=all&q=%25_%26%3F&categoryId=${catId}&cursor=opaque%2Btoken`);
  expect(() => productPath({ ...initialFilters(), q: '\nName' })).toThrow();
  expect(() => productPath({ ...initialFilters(), q: 'a'.repeat(151) })).toThrow();
});
it('página estricta20, continuación, orden, duplicados y pertenencia', () => {
  expect(catalogPage({ items: [], nextCursor: null }, v => category(v, cid))).toEqual({ items: [], nextCursor: null });
  const rows = Array.from({ length: 20 }, (_, i) => ({ ...cat, id: `aaaaaaaa-aaaa-4aaa-8aaa-${String(i).padStart(12, '0')}` }));
  expect(catalogPage({ items: rows, nextCursor: 'opaque' }, v => category(v, cid)).items).toHaveLength(20);
  for (const page of [{ items: [...rows, cat], nextCursor: null }, { items: [cat], nextCursor: 'opaque' },
    { items: [cat, cat], nextCursor: null }, { items: [...rows].reverse(), nextCursor: null },
    { items: [{ ...cat, companyId: other }], nextCursor: null }, { items: [], nextCursor: '' },
    { items: [{ ...cat, createdAt: 'invalid' }], nextCursor: null }, { items: [], nextCursor: null, total: 0 }]) {
    expect(() => catalogPage(page, v => category(v, cid))).toThrow(ContractError);
  }
  expect(category({ ...cat, createdAt: stamp }, cid).createdAt).toBe(stamp);
});
