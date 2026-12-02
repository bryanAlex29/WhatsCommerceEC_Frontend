import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react-native/pure';
import { AppState, type AppStateStatus } from 'react-native';
import { createNavigationContainerRef } from '@react-navigation/native';
import App from '../App';
import type { Routes } from '../src/navigation/AppNavigator';
import { ApiError, NetworkError } from '../src/api/client';
import { cid, deferred, fixture, item, pid } from './catalog-fixtures';

// Real JS navigation/components; native views, API and SecureStore are simulated.
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('../src/auth/secureStorage', () => ({ secureStorage: { read: jest.fn(), write: jest.fn(), clear: jest.fn() } }));
const appStateListeners = new Set<(state: AppStateStatus) => void>();
beforeEach(() => {
  appStateListeners.clear();
  jest.spyOn(AppState, 'addEventListener').mockImplementation((event, listener) => {
    const change = listener as (state: AppStateStatus) => void;
    if (event === 'change') appStateListeners.add(change);
    return { remove: () => { appStateListeners.delete(change); } };
  });
});
afterEach(async () => { await act(async () => {}); cleanup(); jest.restoreAllMocks(); });
async function open(admin = true) {
  const f = fixture(admin); const ref = createNavigationContainerRef<Routes>(); render(<App session={f.session} navigationRef={ref} />);
  fireEvent.press(screen.getByRole('button', { name: 'Comenzar' }));
  fireEvent.changeText(screen.getByLabelText('Correo electrónico'), 'synthetic@example.test');
  fireEvent.changeText(screen.getByLabelText('Contraseña'), 'SyntheticPassword!');
  fireEvent.press(screen.getByRole('button', { name: 'Ingresar' }));
  fireEvent.press(await screen.findByRole('button', { name: 'Abrir Empresa sintética' }));
  fireEvent.press(await screen.findByRole('button', { name: 'Abrir catálogo' }));
  await screen.findByRole('button', { name: 'Ver producto Producto sintético, código SKU-01' });
  return { ...f, ref };
}
it('Inicio→catálogo→detalle→Inicio conserva empresa y no muestra stock/métricas ficticias', async () => {
  const f = await open(); expect(f.session.getSnapshot().company?.id).toBe(cid);
  expect(screen.getByText('USD 12.50')).toBeTruthy(); expect(screen.queryByText(/Stock:|Existencias:|Ventas del día/)).toBeNull();
  fireEvent.press(screen.getByRole('button', { name: 'Ver producto Producto sintético, código SKU-01' }));
  await screen.findByRole('button', { name: 'Editar producto' }); expect(screen.getByText('Sin descripción.')).toBeTruthy();
  act(() => f.ref.goBack()); await screen.findByRole('button', { name: 'Volver a Inicio' });
  fireEvent.press(screen.getByRole('button', { name: 'Volver a Inicio' }));
  await screen.findByText('Bienvenido a Empresa sintética'); expect(f.session.getSnapshot().company?.id).toBe(cid);
});
it('vendedor consulta sin altas/edición/desactivación ni administración de plataforma', async () => {
  await open(false);
  expect(screen.queryByRole('button', { name: 'Agregar producto' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Consultar categorías' })).toBeTruthy();
  fireEvent.press(screen.getByRole('button', { name: 'Ver producto Producto sintético, código SKU-01' }));
  await screen.findByText('Sin descripción.');
  expect(screen.queryByRole('button', { name: 'Editar producto' })).toBeNull(); expect(screen.queryByRole('button', { name: 'Desactivar producto' })).toBeNull();
  expect(screen.queryByRole('button', { name: /Plataforma|Registrar empresa/i })).toBeNull();
});
it('búsqueda solo al confirmar y filtros accesibles solicitan backend, no recortan datos locales', async () => {
  const f = await open(); const before = f.transport.mock.calls.length;
  fireEvent.changeText(screen.getByLabelText('Buscar por nombre o código'), '  SKU &  '); expect(f.transport).toHaveBeenCalledTimes(before);
  fireEvent.press(screen.getByRole('button', { name: 'Buscar productos' }));
  await waitFor(() => expect(f.transport.mock.calls.some(([path]) => path.includes('q=SKU%20%26'))).toBe(true));
  fireEvent.press(screen.getByRole('radio', { name: 'Inactivos' }));
  await waitFor(() => expect(f.transport.mock.calls.some(([path]) => path.includes('status=inactive'))).toBe(true));
  expect(screen.getByRole('radio', { name: 'Inactivos' }).props.accessibilityState.checked).toBe(true);
});
it('formulario valida y guarda USDtextual; doble envío no duplica y navega al detalle', async () => {
  const f = await open(); fireEvent.press(screen.getByRole('button', { name: 'Agregar producto' }));
  fireEvent.press(await screen.findByRole('button', { name: 'Guardar producto' }));
  await screen.findByText(/Revisa nombre/);
  fireEvent.changeText(screen.getByLabelText('Nombre del producto'), 'Nuevo sintético');
  fireEvent.changeText(screen.getByLabelText('Código del producto'), 'NEW-01');
  fireEvent.changeText(screen.getByLabelText('Precio USD (ejemplo: 12.50)'), '0.10');
  fireEvent.press(await screen.findByRole('radio', { name: 'Categoría sintética' }));
  fireEvent.press(screen.getByRole('button', { name: 'Guardar producto' })); fireEvent.press(screen.getByRole('button', { name: 'Guardar producto' }));
  await screen.findByRole('button', { name: 'Editar producto' });
  const writes = f.transport.mock.calls.filter(([path, options]) => path.endsWith('/products') && options?.method === 'POST');
  expect(writes).toHaveLength(1); expect(writes[0]?.[1]?.body).toMatchObject({ price: '0.10', name: 'Nuevo sintético' });
  expect(JSON.stringify(f.ref.getRootState())).not.toContain('NEW-01');
  expect(JSON.stringify(f.ref.getRootState())).not.toContain('e30.e30.fixture');
});
it('desactivar requiere confirmación y conserva el detalle inactivo', async () => {
  const f = await open(); fireEvent.press(screen.getByRole('button', { name: 'Ver producto Producto sintético, código SKU-01' }));
  fireEvent.press(await screen.findByRole('button', { name: 'Desactivar producto' }));
  expect(f.transport.mock.calls.some(([path]) => path.endsWith('/deactivate'))).toBe(false);
  fireEvent.press(screen.getByRole('button', { name: 'Confirmar desactivación' }));
  await screen.findByText('Producto inactivo'); expect(screen.queryByRole('button', { name: /Eliminar producto|Reactivar producto/ })).toBeNull();
});
it('categorías se crean/renombran sin pantallas de registro empresarial', async () => {
  const f = await open(); fireEvent.press(screen.getByRole('button', { name: 'Gestionar categorías' }));
  fireEvent.press(await screen.findByRole('button', { name: 'Agregar categoría' }));
  fireEvent.changeText(screen.getByLabelText('Nombre de la categoría'), 'Nueva sintética');
  fireEvent.press(screen.getByRole('button', { name: 'Guardar categoría' }));
  await screen.findByRole('button', { name: 'Agregar categoría' });
  expect(f.transport.mock.calls.some(([path, options]) => path.endsWith('/categories') && options?.method === 'POST' && (options.body as { name: string }).name === 'Nueva sintética')).toBe(true);
});
it('error503 al abrir no se presenta como catálogo vacío ni datos de ejemplo', async () => {
  const f = await open(); f.transport.mockRejectedValueOnce(new ApiError(503, 'SERVICE_TEMPORARILY_UNAVAILABLE'));
  fireEvent.press(screen.getByRole('button', { name: 'Actualizar catálogo y limpiar filtros' }));
  await screen.findByText(/Servicio temporalmente no disponible/);
  expect(screen.queryByText('No hay productos para estos filtros.')).toBeNull();
});
it('logout con detalle pendiente retira historial privado y no revive producto tardío', async () => {
  const f = await open(); const pending = deferred<unknown>(); f.transport.mockImplementationOnce(() => pending.promise);
  fireEvent.press(screen.getByRole('button', { name: 'Ver producto Producto sintético, código SKU-01' }));
  await act(async () => { await f.session.logout(); pending.resolve(item); });
  await screen.findByRole('button', { name: 'Ingresar' }); expect(screen.queryByText('USD 12.50')).toBeNull();
  expect(JSON.stringify(f.ref.getRootState())).not.toContain(pid);
});
it('resultado incierto no muestra éxito ni reenvía la escritura desde formulario', async () => {
  const f = await open(); fireEvent.press(screen.getByRole('button', { name: 'Agregar producto' }));
  fireEvent.changeText(screen.getByLabelText('Nombre del producto'), 'Synthetic'); fireEvent.changeText(screen.getByLabelText('Código del producto'), 'UNCERTAIN');
  fireEvent.changeText(screen.getByLabelText('Precio USD (ejemplo: 12.50)'), '1.00'); fireEvent.press(await screen.findByRole('radio', { name: 'Categoría sintética' }));
  f.transport.mockRejectedValueOnce(new NetworkError()); fireEvent.press(screen.getByRole('button', { name: 'Guardar producto' }));
  await screen.findByRole('button', { name: 'Comprobar catálogo sin repetir escritura' });
  expect(screen.getByRole('button', { name: 'Guardar producto' }).props.accessibilityState.disabled).toBe(true);
  expect(f.transport.mock.calls.filter(([path, options]) => path.endsWith('/products') && options?.method === 'POST')).toHaveLength(1);
});
it('editar conserva borrador al consultar categorías, sin guardarlo en navegación', async () => {
  const f = await open(); fireEvent.press(screen.getByRole('button', { name: 'Ver producto Producto sintético, código SKU-01' }));
  fireEvent.press(await screen.findByRole('button', { name: 'Editar producto' }));
  const name = await screen.findByLabelText('Nombre del producto'); fireEvent.changeText(name, 'Borrador privado sintético');
  fireEvent.press(screen.getByRole('button', { name: 'Ver o crear categorías' }));
  await screen.findByRole('button', { name: 'Agregar categoría' });
  act(() => f.ref.goBack());
  expect((await screen.findByLabelText('Nombre del producto')).props.value).toBe('Borrador privado sintético');
  expect(JSON.stringify(f.ref.getRootState())).not.toContain('Borrador privado');
});
it('background elimina formularios y foreground reinicia catálogo tras revalidar acceso', async () => {
  const f = await open(); fireEvent.press(screen.getByRole('button', { name: 'Agregar producto' }));
  fireEvent.changeText(await screen.findByLabelText('Nombre del producto'), 'Draft fuera de primer plano');
  act(() => appStateListeners.forEach(change => change('background')));
  expect(f.session.getSnapshot().company).toBeNull();
  expect(screen.queryByLabelText('Nombre del producto')).toBeNull(); expect(screen.queryByText('USD 12.50')).toBeNull();
  act(() => appStateListeners.forEach(change => change('active')));
  await screen.findByRole('button', { name: 'Ver producto Producto sintético, código SKU-01' });
  fireEvent.press(screen.getByRole('button', { name: 'Agregar producto' }));
  expect((await screen.findByLabelText('Nombre del producto')).props.value).toBe('');
});
