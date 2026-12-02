import { ApiError, NetworkError } from '../src/api/client';
import { WriteReviewRequired } from '../src/auth/session';
import { initialFilters } from '../src/catalog/contracts';
import { catId, cid, company, deferred, item, other, pid, ready } from './catalog-fixtures';

it('carga productos, categorías y detalle por empresa autorizada; nunca persiste catálogo', async () => {
  const f = await ready();
  await Promise.all([f.store.loadProducts(), f.store.loadCategories()]); await f.store.loadDetail(pid);
  expect(f.store.getSnapshot().products).toEqual([item]); expect(f.store.getSnapshot().detail).toEqual(item);
  expect(f.store.getSnapshot().canEdit).toBe(true);
  expect(f.storage.write).toHaveBeenCalledTimes(1); expect(f.storage.write).toHaveBeenCalledWith('a'.repeat(43)); f.disconnect();
});
it('alta/PATCH/desactivación tienen payload exacto; doble pulsación no duplica POST', async () => {
  const f = await ready(); const pending = deferred<unknown>();
  f.transport.mockImplementationOnce(() => pending.promise);
  const work = f.store.saveProduct({ ...item, name: '  Nuevo  ' });
  expect(await f.store.saveProduct(item)).toBeNull(); expect(f.store.getSnapshot().saving).toBe(true);
  pending.resolve({ ...item, name: 'Nuevo' }); expect((await work)?.name).toBe('Nuevo');
  expect(f.transport.mock.calls.filter(([, options]) => options?.method === 'POST' && options?.body && 'name' in (options.body as object))).toHaveLength(1);
  const [, options] = f.transport.mock.calls[f.transport.mock.calls.length - 1]!;
  expect(options?.body).toEqual({ name: 'Nuevo', code: item.code, categoryId: catId, price: '12.50', description: null });
  expect((await f.store.saveProduct({ ...item, description: 'Detalle' }, pid))?.description).toBe('Detalle');
  expect((await f.store.deactivate(pid))?.isActive).toBe(false);
  expect(f.transport.mock.calls.some(([path, options]) => path.endsWith('/deactivate') && options?.method === 'POST' && options.body === undefined)).toBe(true); f.disconnect();
});
it('vendedor no ve permiso local de escritura; backend sigue siendo autoridad', async () => {
  const f = await ready(false); f.transport.mockClear();
  expect(f.store.getSnapshot().canEdit).toBe(false); expect(await f.store.saveProduct(item)).toBeNull();
  expect(f.transport).not.toHaveBeenCalled(); f.disconnect();
});
it('precio/controles inválidos no llegan a la API y no alteran catálogo', async () => {
  const f = await ready(); f.transport.mockClear();
  expect(await f.store.saveProduct({ ...item, price: '12.5' })).toBeNull();
  expect(await f.store.saveCategory('\nNombre')).toBeNull();
  expect(await f.store.loadProducts({ ...initialFilters(), q: '\nName' })).toBe(false);
  expect(f.transport).not.toHaveBeenCalled(); f.disconnect();
});
it('al cambiar empresa limpia inmediatamente y descarta respuesta tardía que ignora abort', async () => {
  const f = await ready(); const pending = deferred<unknown>();
  f.transport.mockImplementationOnce(() => pending.promise);
  const work = f.store.loadProducts(); await f.session.selectCompany(other);
  pending.resolve({ items: [item], nextCursor: null }); await work;
  expect(f.store.getSnapshot().companyId).toBe(other); expect(f.store.getSnapshot().products).toEqual([]); f.disconnect();
});
it('última búsqueda gana aunque termine antes la búsqueda anterior', async () => {
  const f = await ready(); const pending = deferred<unknown>(); f.transport.mockImplementationOnce(() => pending.promise);
  const first = f.store.loadProducts({ ...initialFilters(), q: 'anterior' });
  f.transport.mockImplementationOnce(async () => ({ items: [], nextCursor: null }));
  await f.store.loadProducts({ ...initialFilters(), q: 'nuevo' });
  pending.resolve({ items: [item], nextCursor: null }); await first;
  expect(f.store.getSnapshot().filters.q).toBe('nuevo'); expect(f.store.getSnapshot().products).toEqual([]); f.disconnect();
});
it.each(['logout', 'background'] as const)('%s limpia detalle/listados y descarta escritura tardía', async action => {
  const f = await ready(); await f.store.loadDetail(pid); const pending = deferred<unknown>(); f.transport.mockImplementationOnce(() => pending.promise);
  const save = f.store.saveProduct(item);
  if (action === 'logout') await f.session.logout(); else f.session.suspendContext();
  pending.resolve(item); expect(await save).toBeNull();
  expect(f.store.getSnapshot().detail).toBeNull(); expect(f.store.getSnapshot().products).toEqual([]); expect(f.store.getSnapshot().saving).toBe(false); f.disconnect();
});
it('timeout de escritura bloquea otra escritura, no reintenta y exige consulta explícita', async () => {
  const f = await ready(); f.transport.mockRejectedValueOnce(new NetworkError());
  expect(await f.store.saveProduct(item)).toBeNull(); expect(f.store.getSnapshot().uncertain).toBe(true);
  const calls = f.transport.mock.calls.length; expect(await f.store.saveProduct(item)).toBeNull(); expect(f.transport).toHaveBeenCalledTimes(calls);
  await f.store.checkUncertain(); expect(f.store.getSnapshot().uncertain).toBe(false);
  expect(f.store.getSnapshot().message).toContain('no se repitió'); f.disconnect();
});
it('respuesta de escritura malformada es resultado incierto, no éxito ni reenvío', async () => {
  const f = await ready(); f.transport.mockResolvedValueOnce({ ...item, companyId: other });
  expect(await f.store.saveProduct(item)).toBeNull(); expect(f.store.getSnapshot().uncertain).toBe(true);
  expect(f.store.getSnapshot().products).toEqual([]); f.disconnect();
});
it('409 es conflicto confirmado y permite corregir; no usa mensaje remoto', async () => {
  const f = await ready(); f.transport.mockRejectedValueOnce(new ApiError(409, 'PRODUCT_CODE_ALREADY_EXISTS'));
  expect(await f.store.saveProduct(item)).toBeNull(); expect(f.store.getSnapshot().uncertain).toBe(false);
  expect(f.store.getSnapshot().message).toContain('código'); f.disconnect();
});
it('escritura con access vencido no renueva ni se reproduce automáticamente', async () => {
  const f = await ready(); const context = f.session.companyContext()!;
  f.transport.mockRejectedValueOnce(new ApiError(401, 'ACCESS_TOKEN_EXPIRED'));
  await expect(f.session.companyRequest(context, '/products', 'POST', item)).rejects.toBeInstanceOf(WriteReviewRequired);
  expect(f.transport.mock.calls.filter(([path]) => path === '/auth/refresh')).toHaveLength(0);
  expect(f.session.getSnapshot().user).not.toBeNull(); f.disconnect();
});
it('GET vencido renueva una vez y retoma lectura, no cambia contexto', async () => {
  const f = await ready(); f.transport.mockRejectedValueOnce(new ApiError(401, 'ACCESS_TOKEN_EXPIRED'));
  expect(await f.store.loadProducts()).toBe(true);
  expect(f.transport.mock.calls.filter(([path]) => path === '/auth/refresh')).toHaveLength(1);
  expect(f.store.getSnapshot().products).toEqual([item]); f.disconnect();
});
it('403 de suspensión limpia el contexto sin cerrar toda la identidad', async () => {
  const f = await ready(); await f.store.loadProducts(); f.transport.mockRejectedValueOnce(new ApiError(403, 'COMPANY_SUSPENDED'));
  await f.store.loadDetail(pid);
  expect(f.session.getSnapshot().user).not.toBeNull(); expect(f.session.getSnapshot().company).toBeNull();
  expect(f.store.getSnapshot().products).toEqual([]); f.disconnect();
});
it('404 revalida pertenencia; si también falla empresa elimina el contexto', async () => {
  const f = await ready();
  f.transport.mockRejectedValueOnce(new ApiError(404, 'RESOURCE_NOT_FOUND')).mockRejectedValueOnce(new ApiError(404, 'RESOURCE_NOT_FOUND'));
  await f.store.loadDetail(pid); expect(f.session.getSnapshot().company).toBeNull(); expect(f.store.getSnapshot().detail).toBeNull(); f.disconnect();
});
it('404 de producto conserva empresa válida; 403 revalida representación/rol', async () => {
  const f = await ready(); f.transport.mockRejectedValueOnce(new ApiError(404, 'RESOURCE_NOT_FOUND'));
  await f.store.loadDetail(pid); expect(f.session.getSnapshot().company?.id).toBe(cid);
  f.transport.mockRejectedValueOnce(new ApiError(403, 'FORBIDDEN')).mockResolvedValueOnce(company(cid, false));
  expect(await f.store.saveCategory('Nueva')).toBeNull(); expect(f.store.getSnapshot().canEdit).toBe(false); f.disconnect();
});
it('cursor inválido reinicia una sola vez y rechaza segundos fallos sin bucle', async () => {
  const f = await ready(); f.transport.mockRejectedValueOnce(new ApiError(400, 'INVALID_CURSOR')).mockRejectedValueOnce(new ApiError(400, 'INVALID_CURSOR'));
  const before = f.transport.mock.calls.length; expect(await f.store.loadProducts()).toBe(false);
  expect(f.transport.mock.calls.length - before).toBe(2); expect(f.store.getSnapshot().products).toEqual([]); f.disconnect();
});
it('catálogo nunca admite DTO de otra empresa ni páginas repetidas', async () => {
  const f = await ready(); f.transport.mockResolvedValueOnce({ items: [{ ...item, companyId: other }], nextCursor: null });
  expect(await f.store.loadProducts()).toBe(false); expect(f.store.getSnapshot().products).toEqual([]); f.disconnect();
});
it('pagina20 con continuación, descarta duplicados posteriores y no presenta error como vacío confirmado', async () => {
  const f = await ready();
  const rows = Array.from({ length: 20 }, (_, i) => ({ ...item, id: `aaaaaaaa-aaaa-4aaa-8aaa-${String(i).padStart(12, '0')}` }));
  f.transport.mockResolvedValueOnce({ items: rows, nextCursor: 'page-two' }); await f.store.loadProducts();
  expect(f.store.getSnapshot().products).toHaveLength(20);
  f.transport.mockResolvedValueOnce({ items: [rows[0]], nextCursor: null });
  expect(await f.store.loadProducts(initialFilters(), true)).toBe(false);
  expect(f.store.getSnapshot().products).toEqual([]); expect(f.store.getSnapshot().productsLoaded).toBe(false);
  f.disconnect();
});
it('contexto no admite rutas que puedan escapar del catálogo empresarial', async () => {
  const f = await ready(); const context = f.session.companyContext()!; f.transport.mockClear();
  for (const resource of ['/products/../../platform/companies', '/products/%2e%2e/%2e%2e', '//platform/companies', '/auth/me']) {
    await expect(f.session.companyRequest(context, resource)).rejects.toThrow();
  }
  expect(f.transport).not.toHaveBeenCalled(); f.disconnect();
});
