import { ApiError, request } from '../src/api/client';
// Fetch simulado; no integración HTTP real ni cuentas.
const fetchMock = jest.fn();
const originalFetch = globalThis.fetch;
const originalUrl = process.env.EXPO_PUBLIC_API_URL;
beforeEach(() => { globalThis.fetch = fetchMock; process.env.EXPO_PUBLIC_API_URL = 'http://localhost:3000'; fetchMock.mockReset(); });
afterAll(() => { globalThis.fetch = originalFetch; if (originalUrl === undefined) delete process.env.EXPO_PUBLIC_API_URL; else process.env.EXPO_PUBLIC_API_URL = originalUrl; });
it('centraliza /api, auth en cabecera, token refresh en body, sin cookies', async () => {
  fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ fixture: true }) });
  await request('/auth/me', { access: 'synthetic-access' });
  expect(fetchMock).toHaveBeenCalledWith('http://localhost:3000/api/auth/me', expect.objectContaining({ credentials: 'omit', cache: 'no-store', headers: { Accept: 'application/json', Authorization: 'Bearer synthetic-access' } }));
});
it('no reintenta POST ni muestra errores privados', async () => {
  fetchMock.mockResolvedValue({ ok: false, status: 401, json: async () => ({ error: { code: 'INVALID_CREDENTIALS', message: 'private fixture' } }) });
  await expect(request('/auth/login', { method: 'POST', body: { email: 'fixture@example.test', password: 'synthetic' } })).rejects.toThrow('Credenciales inválidas');
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
it('código desconocido y errores de red se sanitizan', async () => {
  fetchMock.mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({ error: { code: 'SQL_PRIVATE', message: 'private fixture' } }) });
  await expect(request('/auth/me')).rejects.toEqual(new ApiError(500, ''));
  fetchMock.mockRejectedValueOnce(new Error('private fixture'));
  await expect(request('/auth/me')).rejects.toThrow('No se pudo conectar');
});
it('logout requiere 204 y no lee JSON de éxito', async () => {
  const json = jest.fn(); fetchMock.mockResolvedValue({ ok: true, status: 204, json });
  await request('/auth/logout', { method: 'POST', body: { refreshToken: 'a'.repeat(43) } }); expect(json).not.toHaveBeenCalled();
});
it('recuperación exige 202/204 y rechaza otros éxitos sin reintentar', async () => {
  const json = jest.fn(async () => ({ message: 'synthetic' }));
  fetchMock.mockResolvedValueOnce({ ok: true, status: 202, json });
  await expect(request('/auth/password-recovery/request', { method: 'POST' })).resolves.toEqual({ message: 'synthetic' });
  fetchMock.mockResolvedValueOnce({ ok: true, status: 204, json });
  await expect(request('/auth/password-recovery/reset', { method: 'POST' })).resolves.toBeUndefined();
  fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json });
  await expect(request('/auth/password-recovery/reset', { method: 'POST' })).rejects.toBeInstanceOf(ApiError);
});
it('verify exige200 y complete204 sin leer JSON ni repetir el POST', async () => {
  const grant={resetToken:'A'.repeat(43),expiresAt:'2027-01-01T00:00:00.000Z'};
  fetchMock.mockResolvedValueOnce({ok:true,status:200,json:async()=>grant});
  await expect(request('/auth/password-recovery/verify',{method:'POST'})).resolves.toEqual(grant);
  const json=jest.fn();fetchMock.mockResolvedValueOnce({ok:true,status:204,json});
  await expect(request('/auth/password-recovery/complete',{method:'POST'})).resolves.toBeUndefined();
  expect(json).not.toHaveBeenCalled();
  fetchMock.mockResolvedValueOnce({ok:true,status:200,json});
  await expect(request('/auth/password-recovery/complete',{method:'POST'})).rejects.toBeInstanceOf(ApiError);
  expect(fetchMock).toHaveBeenCalledTimes(3);
});
it('propaga Retry-After acotado sin exponer el mensaje remoto', async () => {
  fetchMock.mockResolvedValueOnce({ok:false,status:429,headers:{get:()=> '180'},json:async()=>({error:{code:'RATE_LIMITED',message:'private fixture'}})});
  await expect(request('/auth/password-recovery/verify',{method:'POST'})).rejects.toMatchObject({code:'RATE_LIMITED',retryAfter:180});
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
it.each(['products', 'categories'])('alta de %s exige201 y no acepta200 como éxito', async collection => {
  const path = `/companies/11111111-1111-4111-8111-111111111111/${collection}`;
  fetchMock.mockResolvedValueOnce({ ok: true, status: 201, json: async () => ({ synthetic: true }) });
  await expect(request(path, { method: 'POST', body: { name: 'Synthetic' } })).resolves.toEqual({ synthetic: true });
  fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ synthetic: true }) });
  await expect(request(path, { method: 'POST', body: { name: 'Synthetic' } })).rejects.toBeInstanceOf(ApiError);
});
it('PATCH usaJSON, conserva dinero textual y no reproduce solicitudes', async () => {
  fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ price: '0.10' }) });
  await request('/companies/11111111-1111-4111-8111-111111111111/products/33333333-3333-4333-8333-333333333333', { method: 'PATCH', body: { price: '0.10' } });
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ method: 'PATCH', body: '{"price":"0.10"}' });
});
it('conflicto código solo expone mensaje local conocido', async () => {
  fetchMock.mockResolvedValue({ ok: false, status: 409, json: async () => ({ error: { code: 'PRODUCT_CODE_ALREADY_EXISTS', message: 'PRIVATE SQL' } }) });
  await expect(request('/companies/11111111-1111-4111-8111-111111111111/products', { method: 'POST' })).rejects.toThrow('Este código ya está registrado');
});
