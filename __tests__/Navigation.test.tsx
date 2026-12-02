import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { AppState } from 'react-native';
import { createNavigationContainerRef } from '@react-navigation/native';
import App from '../App';
import { Session } from '../src/auth/session';
import type { Routes } from '../src/navigation/AppNavigator';
import {ApiError,type Transport} from '../src/api/client';

// Actual native-stack JS router, with native views/SafeArea/storage/API simulated.
// POP actions are not physical Android/iOS gestures.
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('../src/auth/secureStorage', () => ({ secureStorage: { read: jest.fn(), write: jest.fn(), clear: jest.fn() } }));
const id = '11111111-1111-4111-8111-111111111111';
const password = 'SyntheticPassword!';
const email = 'synthetic@example.test';
const user = { id, email, platformRole: null };
const tokens = () => ({ accessToken: 'e30.e30.fixture', tokenType: 'Bearer', expiresIn: 900,
  refreshToken: 'a'.repeat(43), refreshExpiresAt: '2027-01-01T00:00:00.000Z', user });
const membership = (companyId=id,status='ACTIVE') => ({companyId,tradeName:companyId===id?'Empresa sintética':'Otra empresa',status,role:'SELLER'});
const other='22222222-2222-4222-8222-222222222222';
function setup(login?: () => Promise<unknown>, memberships=[membership(),membership(other)]) {
  const storage = { read: jest.fn(async (): Promise<string | null> => null), write: jest.fn(async () => {}), clear: jest.fn(async () => {}) };
  const transport = jest.fn<ReturnType<Transport>, Parameters<Transport>>().mockImplementation(async path => {
    if (path === '/auth/login') return login ? login() : tokens();
    if (path === '/me/companies') return { items: memberships, nextCursor: null };
    if (path === `/companies/${id}`) return { representation: 'BASIC', id, tradeName: 'Empresa sintética', status: 'ACTIVE' };
    return undefined;
  });
  const session = new Session(storage, transport); const ref = createNavigationContainerRef<Routes>();
  render(<App session={session} navigationRef={ref} />);
  fireEvent.press(screen.getByRole('button', { name: 'Comenzar' }));
  return { session, storage, transport, ref };
}
function fill() {
  fireEvent.changeText(screen.getByLabelText('Correo electrónico'), email);
  fireEvent.changeText(screen.getByLabelText('Contraseña'), password);
}
beforeEach(() => jest.spyOn(AppState, 'addEventListener').mockReturnValue({ remove: jest.fn() }));
afterEach(() => jest.restoreAllMocks());
it('login temporal abre solo cambio inicial y vuelve a login definitivo sin secretos en rutas',async () => {
  const grant={action:'CHANGE_INITIAL_PASSWORD',changeToken:'A'.repeat(43),expiresAt:'2026-12-03T12:00:00.000Z'};
  const {session,storage,transport}=setup(async()=>grant);fill();
  fireEvent.press(screen.getByRole('button',{name:'Ingresar'}));
  await waitFor(()=>expect(screen.getByText('Cambiar contraseña inicial')).toBeTruthy());
  expect(screen.queryByRole('button',{name:'¿Olvidaste tu contraseña?'})).toBeNull();expect(storage.write).not.toHaveBeenCalled();
  fireEvent.changeText(screen.getByLabelText('Contraseña definitiva'),'SyntheticFinal!');
  fireEvent.changeText(screen.getByLabelText('Confirmar contraseña definitiva'),'SyntheticFinal!');
  fireEvent.press(screen.getByRole('button',{name:'Establecer contraseña definitiva'}));
  await waitFor(()=>expect(screen.getByLabelText('Correo electrónico')).toBeTruthy());
  expect(session.getSnapshot().user).toBeNull();expect(screen.getByLabelText('Contraseña').props.value).toBe('');
  expect(transport.mock.calls.filter(([path])=>path==='/auth/initial-access/complete')).toHaveLength(1);
});

it('retrocede recuperación→login→bienvenida sin conservar correo/contraseña ni secretos en rutas', () => {
  const { ref, transport, storage } = setup(); fill();
  fireEvent.press(screen.getByRole('button', { name: 'Mostrar contraseña' }));
  fireEvent.press(screen.getByRole('button', { name: '¿Olvidaste tu contraseña?' }));
  expect(ref.getCurrentRoute()?.name).toBe('RecoveryEmail');
  expect(screen.getByLabelText('Correo registrado')).toBeTruthy();
  act(() => ref.goBack());
  expect(ref.getCurrentRoute()?.name).toBe('Login');
  expect(screen.getByLabelText('Contraseña').props.value).toBe('');
  expect(screen.getByLabelText('Contraseña').props.secureTextEntry).toBe(true);
  expect(screen.getByLabelText('Correo electrónico').props.value).toBe('');
  fill(); act(() => ref.goBack());
  expect(ref.getCurrentRoute()?.name).toBe('Welcome');
  fireEvent.press(screen.getByRole('button', { name: 'Comenzar' }));
  expect(screen.getByLabelText('Contraseña').props.value).toBe('');
  fireEvent.press(screen.getByRole('button', { name: 'Volver a bienvenida' }));
  expect(ref.getCurrentRoute()?.name).toBe('Welcome');
  expect(JSON.stringify(ref.getRootState())).not.toContain(password);
  expect(JSON.stringify(ref.getRootState())).not.toContain(email);
  expect(transport).not.toHaveBeenCalled(); expect(storage.read).not.toHaveBeenCalled();
});
it('diagnóstico separado no conserva el formulario al regresar ni activa invitaciones', () => {
  const { ref, transport } = setup(); fill();
  fireEvent.press(screen.getByRole('button', { name: 'Comprobar conexión' }));
  expect(screen.getByRole('button', { name: 'Comprobar backend' })).toBeTruthy();
  act(() => ref.goBack());
  expect(screen.getByLabelText('Contraseña').props.value).toBe('');
  expect(screen.queryByRole('button', { name: /invitación|Registr|Google|Restaurar sesión/i })).toBeNull();
  expect(transport).not.toHaveBeenCalled();
});
it('login sustituye historial público; retroceso de empresa limpia contexto y logout elimina historial privado', async () => {
  const { session, ref, storage } = setup(); fill();
  fireEvent.press(screen.getByRole('button', { name: 'Ingresar' }));
  await screen.findByRole('button', { name: 'Abrir Empresa sintética' });
  expect(ref.getRootState()?.routes.map(route => route.name)).toEqual(['Workspace']);
  expect(ref.canGoBack()).toBe(false);
  fireEvent.press(screen.getByRole('button', { name: 'Abrir Empresa sintética' }));
   await screen.findByText('Bienvenido a Empresa sintética');
  expect(ref.getCurrentRoute()?.name).toBe('Company');
  act(() => ref.goBack());
  expect(ref.getCurrentRoute()?.name).toBe('Workspace');
  expect(session.getSnapshot().company).toBeNull();
  expect(screen.queryByText('Bienvenido a Empresa sintética')).toBeNull();
  fireEvent.press(screen.getByRole('button', { name: 'Cerrar sesión y borrar acceso local' }));
  await waitFor(() => expect(session.getSnapshot().busy).toBe(false));
  expect(ref.getCurrentRoute()?.name).toBe('Login');
  expect(ref.getRootState()?.routes.map(route => route.name)).toEqual(['Login']);
  expect(ref.canGoBack()).toBe(false);
  expect(storage.clear).toHaveBeenCalled();
  expect(screen.getByLabelText('Contraseña').props.value).toBe('');
});
it('login en curso bloquea POP y doble envío; permite sustituir la ruta al confirmar sesión', async () => {
  let finish!: (value: unknown) => void;
  const { ref, transport } = setup(() => new Promise(resolve => { finish = resolve; })); fill();
  fireEvent.press(screen.getByRole('button', { name: 'Ingresar' }));
  fireEvent.press(screen.getByRole('button', { name: 'Ingresar' }));
  act(() => ref.goBack());
  expect(ref.getCurrentRoute()?.name).toBe('Login');
  expect(transport.mock.calls.filter(([path]) => path === '/auth/login')).toHaveLength(1);
  expect(screen.getByLabelText('Contraseña').props.value).toBe('');
  await act(async () => finish(tokens()));
  expect(ref.getCurrentRoute()?.name).toBe('Workspace');
});
it('fallo de red no inicia sesión ni conserva la contraseña', async () => {
  const { ref } = setup(async () => { throw new Error('synthetic-private-diagnostic'); }); fill();
  fireEvent.press(screen.getByRole('button', { name: 'Mostrar contraseña' }));
  fireEvent.press(screen.getByRole('button', { name: 'Ingresar' }));
  await screen.findByText(/No se pudo completar la operación de forma segura/);
  expect(ref.getCurrentRoute()?.name).toBe('Login');
  expect(screen.getByLabelText('Contraseña').props.value).toBe('');
  expect(screen.getByLabelText('Contraseña').props.secureTextEntry).toBe(true);
  expect(screen.queryByText('synthetic-private-diagnostic')).toBeNull();
});
it('salir de una empresa por logout no libera el bloqueo mientras se borra el almacén seguro', async () => {
  const { session, storage } = setup(); fill();
  fireEvent.press(screen.getByRole('button', { name: 'Ingresar' }));
  await screen.findByRole('button', { name: 'Abrir Empresa sintética' });
  fireEvent.press(screen.getByRole('button', { name: 'Abrir Empresa sintética' }));
  await screen.findByText('Bienvenido a Empresa sintética');
  let cleared!: () => void;
  storage.clear.mockImplementation(() => new Promise(resolve => { cleared = resolve; }));
  fireEvent.press(screen.getByRole('button', { name: 'Cerrar sesión y borrar acceso local' }));
  await waitFor(() => expect(storage.clear).toHaveBeenCalled());
  expect(session.getSnapshot().user).toBeNull(); expect(session.getSnapshot().busy).toBe(true);
  expect(screen.getByRole('button', { name: 'Ingresar' }).props.accessibilityState.disabled).toBe(true);
  await act(async () => cleared());
  await waitFor(() => expect(session.getSnapshot().busy).toBe(false));
});
it('una empresa activa entra directo a Inicio sin selector, administración ni ruta pública detrás',async()=>{
  const {ref,transport}=setup(undefined,[membership()]);fill();fireEvent.press(screen.getByRole('button',{name:'Ingresar'}));
  await screen.findByText('Bienvenido a Empresa sintética');
  expect(screen.getByRole('header',{name:'¡Hola!'})).toBeTruthy();
  expect(screen.getByRole('button',{name:'Inicio'}).props.accessibilityState.selected).toBe(true);
  expect(screen.queryByText('Selecciona una empresa')).toBeNull();
  expect(screen.queryByRole('button',{name:'Cambiar empresa'})).toBeNull();
  expect(screen.queryByText('Vista básica autorizada por servidor')).toBeNull();
  expect(ref.getRootState()?.routes.map(r=>r.name)).toEqual(['Company']);expect(ref.canGoBack()).toBe(false);
  expect(transport.mock.calls.filter(([path])=>path===`/companies/${id}`)).toHaveLength(1);
});
it.each(['SUSPENDED','PENDING_ACTIVATION'])('una empresa %s no muestra selector ni habilita Inicio comercial',async status=>{
  const {transport}=setup(undefined,[membership(id,status)]);fill();fireEvent.press(screen.getByRole('button',{name:'Ingresar'}));
  await screen.findByText(/Tu empresa está/);
  expect(screen.queryByText('Selecciona una empresa')).toBeNull();expect(screen.queryByText('Bienvenido a Empresa sintética')).toBeNull();
  expect(transport.mock.calls.some(([path])=>path.startsWith('/companies/'))).toBe(false);
});
it('sin empresas muestra estado vacío sin registro ni selector',async()=>{
  setup(undefined,[]);fill();fireEvent.press(screen.getByRole('button',{name:'Ingresar'}));
  await screen.findByText(/No tienes empresas vinculadas/);expect(screen.queryByText('Selecciona una empresa')).toBeNull();
  expect(screen.queryByRole('button',{name:/Registrar empresa|Invitación/i})).toBeNull();
});
it('dos empresas requieren elegir y no cargan el contexto antes de la selección',async()=>{
  const {transport}=setup();fill();fireEvent.press(screen.getByRole('button',{name:'Ingresar'}));await screen.findByText('Selecciona una empresa');
  expect(transport.mock.calls.some(([path])=>path.startsWith('/companies/'))).toBe(false);
  fireEvent.press(screen.getByRole('button',{name:'Abrir Empresa sintética'}));await screen.findByText('Bienvenido a Empresa sintética');
  expect(screen.getByRole('button',{name:'Cambiar empresa'})).toBeTruthy();
});
it('una fila con cursor no se trata como empresa única; comprueba la siguiente página',async()=>{
  const {transport}=setup();transport.mockImplementation(async path=>{
    if(path==='/auth/login')return tokens();
    if(path==='/me/companies')return{items:[membership()],nextCursor:'second-page'};
    if(path==='/me/companies?cursor=second-page')return{items:[membership(other)],nextCursor:null};
    throw new Error('unexpected');
  });fill();fireEvent.press(screen.getByRole('button',{name:'Ingresar'}));await screen.findByText('Selecciona una empresa');
  expect(transport.mock.calls.some(([path])=>path==='/me/companies?cursor=second-page')).toBe(true);
  expect(transport.mock.calls.some(([path])=>path.startsWith('/companies/'))).toBe(false);
});
it('un rechazo del servidor al abrir la única empresa no se repite en bucle',async()=>{
  const {transport}=setup(undefined,[membership()]);
  transport.mockImplementation(async path=>path==='/auth/login'?tokens():path==='/me/companies'?{items:[membership()],nextCursor:null}:Promise.reject(new ApiError(403,'COMPANY_SUSPENDED')));
  fill();fireEvent.press(screen.getByRole('button',{name:'Ingresar'}));await screen.findByText(/La empresa está suspendida/);
  expect(transport.mock.calls.filter(([path])=>path===`/companies/${id}`)).toHaveLength(1);
  expect(screen.queryByText('Bienvenido a Empresa sintética')).toBeNull();
});
it('descubre una segunda empresa al actualizar acceso y permite elegir sin volver al login',async()=>{
  const memberships=[membership()];const {session,transport}=setup(undefined,memberships);fill();fireEvent.press(screen.getByRole('button',{name:'Ingresar'}));
  await screen.findByText('Bienvenido a Empresa sintética');memberships.push(membership(other));
  await act(async()=>session.focus());expect(screen.getByRole('button',{name:'Cambiar empresa'})).toBeTruthy();
  fireEvent.press(screen.getByRole('button',{name:'Cambiar empresa'}));await screen.findByText('Selecciona una empresa');
  expect(screen.getByRole('button',{name:'Abrir Otra empresa'})).toBeTruthy();expect(transport.mock.calls.filter(([path])=>path==='/auth/login')).toHaveLength(1);
});
it('si pierde todas sus vinculaciones, no conserva el nombre ni la vista de Inicio',async()=>{
  const memberships=[membership()];const {session}=setup(undefined,memberships);fill();fireEvent.press(screen.getByRole('button',{name:'Ingresar'}));
  await screen.findByText('Bienvenido a Empresa sintética');memberships.splice(0);
  await act(async()=>session.focus());await screen.findByText(/No tienes empresas vinculadas/);
  expect(screen.queryByText('Bienvenido a Empresa sintética')).toBeNull();expect(session.getSnapshot().company).toBeNull();
});
