import { useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { SessionState } from '../auth/session';
import { Button, Notice, TextAction, ui } from '../components/ui';
import { colors } from '../theme';

type Props = {
  state: SessionState; canChangeCompany: boolean; onChangeCompany: () => void;
  onRefresh: () => void; onDiagnostics: () => void; onLogout: () => void; onCatalog?: () => void;
};
const summaries = [
  { title: 'Ventas', icon: '↗', accent: colors.primaryDark },
  { title: 'Pedidos', icon: '▤', accent: colors.text },
  { title: 'Conversaciones', icon: '◎', accent: colors.primaryDark },
  { title: 'Pendientes', icon: '◷', accent: colors.accent },
];

function NavItem({ label, icon, selected = false, disabled = false, onPress, accessibilityLabel }: {
  label: string; icon: string; selected?: boolean; disabled?: boolean; onPress: () => void; accessibilityLabel?: string;
}) {
  const [focused, setFocused] = useState(false);
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} accessibilityState={{ selected, disabled }}
    disabled={disabled} onPress={onPress} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
    style={({ pressed }) => [styles.navItem, selected && styles.navSelected, (focused || pressed) && styles.focus]}>
    <Text accessible={false} style={[styles.navIcon, selected && styles.navActive]}>{icon}</Text>
    <Text style={[styles.navLabel, selected && styles.navActive]}>{label}</Text>
  </Pressable>;
}

/** Reference-inspired dashboard. No fake sales, chart, notifications, user names or AI claims. */
export function HomeScreen({ state, canChangeCompany, onChangeCompany, onRefresh, onDiagnostics, onLogout, onCatalog }: Props) {
  const [more, setMore] = useState(false);
  const [companyFocused, setCompanyFocused] = useState(false);
  const { width, fontScale } = useWindowDimensions();
  const oneColumn = width < 350 || fontScale > 1.3;
  const authorized = state.company?.status === 'ACTIVE';
  const companyName = state.company?.tradeName ?? 'Tu empresa';
  const closeAnd = (action: () => void) => { setMore(false); action(); };
  return <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
    <View style={styles.header}>
      <View style={styles.companyIdentity}>
        <Text style={styles.brand}>WHATSCOMMERCE EC</Text>
        <Text accessibilityRole="header" style={styles.companyName}>{companyName}</Text>
        {canChangeCompany && <Pressable accessibilityRole="button" accessibilityLabel="Cambiar empresa" accessibilityState={{ disabled:state.busy }} disabled={state.busy} onPress={onChangeCompany}
          onFocus={() => setCompanyFocused(true)} onBlur={() => setCompanyFocused(false)}
          style={({ pressed }) => [styles.companySwitch, (pressed || companyFocused) && styles.focus]}><Text style={styles.companySwitchText}>Cambiar empresa ⌄</Text></Pressable>}
      </View>
      <View style={styles.logoBox}><Image source={require('../../assets/logo.png')} resizeMode="contain" accessibilityLabel="Logo oficial de WhatsCommerce EC" style={styles.logo} /></View>
    </View>
    <View style={styles.surface}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.content}>
          <View style={styles.welcomeRow}>
            <View style={styles.greeting}><Text accessibilityRole="header" style={styles.hello}>¡Hola!</Text><Text style={styles.subtitle}>Tu negocio, en un solo lugar.</Text></View>
            <View style={styles.period}><Text style={styles.periodText}>Vista general</Text></View>
          </View>
          <Notice>{state.message}</Notice>
          {authorized ? <>
            <Text style={styles.welcome}>{`Bienvenido a ${companyName}`}</Text>
            <View style={styles.grid}>
              {summaries.map(item => <View key={item.title} style={[styles.metric, { borderLeftColor: item.accent, width: oneColumn ? '100%' : '47.5%' }]}
                accessible accessibilityLabel={`${item.title}: no disponible. Datos todavía no integrados.`}>
                <Text accessible={false} style={[styles.metricIcon, { color: item.accent === colors.accent ? colors.text : item.accent }]}>{item.icon}</Text>
                <View style={styles.metricBody}><Text style={styles.metricTitle}>{item.title}</Text><Text style={styles.metricValue}>—</Text><Text style={styles.metricHint}>Sin datos integrados</Text></View>
              </View>)}
            </View>
            <View style={styles.report}>
              <Text accessibilityRole="header" style={styles.sectionTitle}>Ventas · últimos 7 días</Text>
              <View style={styles.emptyChart}>
                <Text accessible={false} style={styles.chartIcon}>↗</Text>
                <Text style={styles.emptyTitle}>Tus estadísticas aparecerán aquí</Text>
                <Text style={styles.caption}>El módulo de reportes aún no está integrado. No se muestran importes ni tendencias de ejemplo.</Text>
              </View>
            </View>
            <View style={styles.catalogCard}>
              <View style={styles.catalogHeading}><Text accessible={false} style={styles.catalogIcon}>▦</Text><Text accessibilityRole="header" style={styles.sectionTitle}>Tu catálogo</Text></View>
              <Text style={styles.caption}>Consulta tus productos y categorías con el acceso autorizado de tu empresa.</Text>
              {onCatalog && <Button disabled={state.busy} onPress={onCatalog}>Abrir catálogo</Button>}
            </View>
            <Text style={styles.footnote}>Ventas, pedidos, conversaciones y pendientes se mostrarán cuando sus módulos estén disponibles.</Text>
          </> : <View style={styles.report}><Text style={ui.text}>{state.busy ? 'Verificando tu acceso…' : 'No se pudo verificar el acceso a tu espacio de trabajo.'}</Text></View>}
          <View style={styles.utilities}>
            <TextAction disabled={state.busy} onPress={onRefresh}>Actualizar acceso</TextAction>
            <TextAction onPress={onDiagnostics}>Comprobar conexión</TextAction>
            <TextAction onPress={onLogout}>Cerrar sesión y borrar acceso local</TextAction>
          </View>
        </View>
      </ScrollView>
      <SafeAreaView edges={['bottom']} style={styles.navigationSafe}>
        <View style={styles.navigation}>
          <NavItem label="Inicio" icon="⌂" selected onPress={() => setMore(false)} />
          <NavItem label="Catálogo" icon="▦" disabled={state.busy || !authorized || !onCatalog} onPress={() => onCatalog?.()} />
          <NavItem label="Más" icon="•••" onPress={() => setMore(true)} />
        </View>
      </SafeAreaView>
    </View>
    <Modal visible={more} transparent animationType="slide" onRequestClose={() => setMore(false)}>
      <View style={styles.modalBackdrop}>
        <SafeAreaView edges={['bottom']} style={styles.sheet} accessibilityViewIsModal>
          <ScrollView contentContainerStyle={styles.sheetContent}>
            <Text accessibilityRole="header" style={ui.title}>Más opciones</Text>
            <Text style={styles.caption}>{companyName}</Text>
            <Button disabled={state.busy} onPress={() => closeAnd(onRefresh)}>Actualizar acceso</Button>
            {canChangeCompany && <Button disabled={state.busy} onPress={() => closeAnd(onChangeCompany)}>Cambiar empresa</Button>}
            <Button onPress={() => closeAnd(onDiagnostics)}>Comprobar conexión</Button>
            <Button onPress={() => closeAnd(onLogout)}>Cerrar sesión y borrar acceso local</Button>
            <TextAction onPress={() => setMore(false)}>Volver al inicio</TextAction>
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.primaryDark },
  header: { paddingHorizontal: 22, paddingVertical: 18, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 },
  companyIdentity: { flex: 1, minWidth: 140, gap: 5 }, brand: { color: colors.background, fontSize: 11, fontWeight: '600', letterSpacing: 1.1 },
  companyName: { color: colors.background, fontSize: 22, fontWeight: '700', flexShrink: 1 },
  companySwitch: { minHeight: 48, alignSelf: 'flex-start', justifyContent: 'center', paddingHorizontal: 8, borderWidth: 2, borderColor: colors.primaryDark, borderRadius: 10 },
  companySwitchText: { color: colors.background, fontSize: 14, fontWeight: '600' },
  logoBox: { borderRadius: 12, backgroundColor: colors.background, padding: 4 }, logo: { width: 116, height: 64 },
  surface: { flex: 1, backgroundColor: colors.background, borderTopLeftRadius: 26, borderTopRightRadius: 26, overflow: 'hidden' },
  scroll: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 24, paddingBottom: 20 }, content: { width: '100%', maxWidth: 600, alignSelf: 'center', gap: 20 },
  welcomeRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }, greeting: { flexShrink: 1, gap: 5 },
  hello: { color: colors.text, fontSize: 28, fontWeight: '800' }, subtitle: { color: colors.text, fontSize: 15, lineHeight: 22 },
  period: { borderWidth: 1, borderColor: colors.primaryDark, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9 }, periodText: { color: colors.primaryDark, fontSize: 13, fontWeight: '600' },
  welcome: { color: colors.primaryDark, fontSize: 14, fontWeight: '600', lineHeight: 21 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 14 },
  metric: { minHeight: 132, flexDirection: 'row', alignItems: 'flex-start', gap: 9, borderWidth: 1, borderColor: colors.primaryDark, borderLeftWidth: 4, borderRadius: 16, padding: 13 },
  metricIcon: { fontSize: 26, fontWeight: '700' }, metricBody: { flex: 1, minWidth: 0, gap: 4 },
  metricTitle: { color: colors.text, fontWeight: '600', fontSize: 14 }, metricValue: { color: colors.text, fontSize: 26, fontWeight: '700' }, metricHint: { color: colors.text, fontSize: 12, lineHeight: 18 },
  report: { padding: 18, borderWidth: 1, borderColor: colors.primaryDark, borderRadius: 18, gap: 16 },
  sectionTitle: { color: colors.text, fontWeight: '700', fontSize: 17, flexShrink: 1 }, emptyChart: { minHeight: 166, justifyContent: 'center', alignItems: 'center', gap: 10 },
  chartIcon: { color: colors.primaryDark, fontSize: 36 }, emptyTitle: { color: colors.primaryDark, fontWeight: '600', fontSize: 16, textAlign: 'center' },
  caption: { color: colors.text, fontSize: 14, lineHeight: 21 }, footnote: { color: colors.text, fontSize: 12, lineHeight: 19 },
  catalogCard: { borderRadius: 18, borderWidth: 1, borderColor: colors.primaryDark, padding: 18, gap: 14 }, catalogHeading: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  catalogIcon: { color: colors.primaryDark, fontSize: 26 }, utilities: { gap: 4 },
  navigationSafe: { backgroundColor: colors.background, borderTopWidth: 1, borderColor: colors.primaryDark }, navigation: { flexDirection: 'row', maxWidth: 600, width: '100%', alignSelf: 'center', paddingHorizontal: 12, paddingVertical: 8, gap: 8 },
  navItem: { flex: 1, minHeight: 60, alignItems: 'center', justifyContent: 'center', gap: 3, borderWidth: 2, borderColor: colors.background, borderRadius: 12, paddingVertical: 6 },
  navSelected: { borderColor: colors.primaryDark }, navIcon: { fontSize: 23, color: colors.text, fontWeight: '700' }, navLabel: { color: colors.text, fontSize: 12, fontWeight: '600', textAlign: 'center' }, navActive: { color: colors.primaryDark },
  focus: { borderColor: colors.accent }, modalBackdrop: { flex: 1, backgroundColor: colors.primaryDark, justifyContent: 'flex-end' },
  sheet: { maxHeight: '90%', backgroundColor: colors.background, borderTopLeftRadius: 26, borderTopRightRadius: 26 }, sheetContent: { padding: 24, gap: 16 },
});
