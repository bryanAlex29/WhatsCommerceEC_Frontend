import { fireEvent, render, screen } from '@testing-library/react-native';
import { HomeScreen } from '../src/screens/HomeScreen';
import type { SessionState } from '../src/auth/session';
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
const id='11111111-1111-4111-8111-111111111111';
const state:SessionState={ user:{id,email:'synthetic@example.test',platformRole:null},company:{representation:'BASIC',id,tradeName:'Empresa sintética',status:'ACTIVE'},companies:[],nextCursor:null,listLoaded:true,busy:false,message:'' };
function setup(patch:Partial<SessionState>={},canChangeCompany=false){
  const actions={onChangeCompany:jest.fn(),onRefresh:jest.fn(),onDiagnostics:jest.fn(),onLogout:jest.fn(),onCatalog:jest.fn()};
  render(<HomeScreen state={{...state,...patch}} canChangeCompany={canChangeCompany} {...actions}/>);return actions;
}
it('dashboard uses official identity, authorized company and explicit absent metrics, no example values',()=>{
  setup();expect(screen.getByText('Empresa sintética')).toBeTruthy();expect(screen.getByLabelText('Logo oficial de WhatsCommerce EC')).toBeTruthy();
  expect(screen.getByLabelText('Ventas: no disponible. Datos todavía no integrados.')).toBeTruthy();
  expect(screen.getByText('Tus estadísticas aparecerán aquí')).toBeTruthy();
  expect(screen.queryByText(/342\.90|Chats IA|¡Hola, Bryan/)).toBeNull();expect(screen.queryByRole('button',{name:'Cambiar empresa'})).toBeNull();
});
it('catalog shortcuts call existing action and More exposes working account utilities',()=>{
  const actions=setup();fireEvent.press(screen.getByRole('button',{name:'Catálogo'}));expect(actions.onCatalog).toHaveBeenCalledTimes(1);
  fireEvent.press(screen.getByRole('button',{name:'Más'}));expect(screen.getByText('Más opciones')).toBeTruthy();
  fireEvent.press(screen.getByRole('button',{name:'Volver al inicio'}));expect(screen.queryByText('Más opciones')).toBeNull();
  fireEvent.press(screen.getByRole('button',{name:'Actualizar acceso'}));expect(actions.onRefresh).toHaveBeenCalledTimes(1);
});
it('unverified context never shows dashboard data or enables catalog',()=>{
  const actions=setup({company:null,busy:true});expect(screen.getByText('Verificando tu acceso…')).toBeTruthy();
  expect(screen.queryByText('Ventas · últimos 7 días')).toBeNull();fireEvent.press(screen.getByRole('button',{name:'Catálogo'}));expect(actions.onCatalog).not.toHaveBeenCalled();
});
it('company switch exists only when authorized cardinality allows it',()=>{
  const actions=setup({},true);fireEvent.press(screen.getByRole('button',{name:'Cambiar empresa'}));expect(actions.onChangeCompany).toHaveBeenCalledTimes(1);
});
