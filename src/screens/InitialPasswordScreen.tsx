import { useEffect, useState, useSyncExternalStore } from 'react';
import { AppState, Text } from 'react-native';
import type { Session } from '../auth/session';
import { passwordPolicyMessage } from '../auth/password-policy';
import { CredentialField } from '../components/CredentialField';
import { ScreenFrame } from '../components/ScreenFrame';
import { Button, Notice, TextAction, ui } from '../components/ui';

export function InitialPasswordScreen({ session }: { session:Session }) {
  const state = useSyncExternalStore(session.subscribe,session.getSnapshot);
  const [password,setPassword] = useState(''); const [confirmation,setConfirmation] = useState('');
  const [shown,setShown] = useState(false); const [confirmedShown,setConfirmedShown] = useState(false);
  useEffect(() => {
    const subscription = AppState.addEventListener('change',next => { if (next !== 'active') { setPassword(''); setConfirmation(''); setShown(false); setConfirmedShown(false); } });
    return () => subscription.remove();
  },[]);
  const submit = () => { const value = password; const confirmed = confirmation; setPassword(''); setConfirmation(''); setShown(false); setConfirmedShown(false); void session.completeInitial(value,confirmed); };
  return <ScreenFrame>
    <Text accessibilityRole="header" style={ui.title}>Cambiar contraseña inicial</Text>
    <Text style={ui.text}>Este acceso solo permite establecer tu contraseña. La empresa se activará al completar el cambio; después deberás iniciar sesión.</Text>
    <Notice>{state.message}</Notice>
    <CredentialField label="Contraseña definitiva" password revealed={shown} onToggle={() => setShown(!shown)} value={password} onChangeText={setPassword}
      autoComplete="off" textContentType="none" autoCapitalize="none" autoCorrect={false} editable={!state.busy} />
    <CredentialField label="Confirmar contraseña definitiva" password revealed={confirmedShown} onToggle={() => setConfirmedShown(!confirmedShown)} value={confirmation} onChangeText={setConfirmation}
      autoComplete="off" textContentType="none" autoCapitalize="none" autoCorrect={false} editable={!state.busy} onSubmitEditing={submit} />
    <Text style={ui.text}>{passwordPolicyMessage}</Text>
    <Button variant="brand" disabled={state.busy} onPress={submit}>Establecer contraseña definitiva</Button>
    <TextAction disabled={state.busy} onPress={() => session.cancelInitial()}>Salir del acceso inicial</TextAction>
  </ScreenFrame>;
}
