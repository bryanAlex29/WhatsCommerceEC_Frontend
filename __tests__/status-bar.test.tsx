import {render} from '@testing-library/react-native';
import {AppState,StatusBar} from 'react-native';
import App from '../App';

jest.mock('react-native-safe-area-context',()=>jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('../src/auth/secureStorage',()=>({secureStorage:{read:jest.fn(),write:jest.fn(),clear:jest.fn()}}));
it('centraliza barra clara en React Native sin requerir configuración nativa de Expo Go',()=>{
  jest.spyOn(AppState,'addEventListener').mockReturnValue({remove:jest.fn()});
  const view=render(<App/>);
  expect(view.UNSAFE_getByType(StatusBar).props.barStyle).toBe('light-content');
  jest.restoreAllMocks();
});
