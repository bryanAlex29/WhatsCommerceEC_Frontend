import { createContext, useCallback, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, usePreventRemove } from '@react-navigation/native';
import { createNativeStackNavigator, type NativeStackScreenProps } from '@react-navigation/native-stack';
import type { Session } from '../auth/session';
import { ScreenFrame as Frame } from '../components/ScreenFrame';
import { Button, Card, Field, Notice, TextAction, ui } from '../components/ui';
import { colors } from '../theme';
import { CatalogStore } from './store';
import { initialFilters, type Product, type ProductInput } from './contracts';

export type CatalogRoutes = { Products: undefined; ProductDetail: { productId: string }; ProductForm: { productId?: string } | undefined;
  Categories: undefined; CategoryForm: { categoryId?: string } | undefined };
const Stack = createNativeStackNavigator<CatalogRoutes>();
const Context = createContext<{ store: CatalogStore; onExit: () => void } | null>(null);
function useCatalog() {
  const value = useContext(Context); if (!value) throw new Error('CATALOG_CONTEXT_REQUIRED');
  const state = useSyncExternalStore(value.store.subscribe, value.store.getSnapshot);
  return { ...value, state };
}
function Choice({ label, selected, onPress, disabled = false }: { label: string; selected: boolean; onPress: () => void; disabled?: boolean }) {
  const [focused, setFocused] = useState(false);
  return <Pressable accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ checked: selected, disabled }} disabled={disabled}
    onPress={onPress} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} style={({ pressed }) => [styles.choice, selected && styles.selected, (focused || pressed) && ui.focus]}>
    <Text style={ui.text}>{selected ? `✓ ${label}` : label}</Text>
  </Pressable>;
}
function PendingWrite() {
  const { state, store } = useCatalog();
  return <>
    {state.saving && <Text accessibilityLiveRegion="polite" style={ui.text}>Guardando cambios…</Text>}
    {state.uncertain ? <Card><Notice>{state.message}</Notice><Button disabled={state.loadingProducts || state.loadingCategories} onPress={() => void store.checkUncertain()}>Comprobar catálogo sin repetir escritura</Button></Card> : <Notice>{state.message}</Notice>}
  </>;
}
function Products({ navigation }: NativeStackScreenProps<CatalogRoutes, 'Products'>) {
  const { store, state, onExit } = useCatalog(); const [query, setQuery] = useState('');
  useFocusEffect(useCallback(() => { void store.loadProducts(); void store.loadCategories(); }, [store]));
  const apply = (patch: Partial<typeof state.filters> = {}) => void store.loadProducts({ ...state.filters, q: query, ...patch });
  return <Frame>
    <Text accessibilityRole="header" style={ui.title}>Catálogo</Text>
    <PendingWrite />
    <Field label="Buscar por nombre o código" value={query} onChangeText={setQuery} returnKeyType="search" onSubmitEditing={() => apply()} />
    <Button disabled={state.loadingProducts} onPress={() => apply()}>Buscar productos</Button>
    <Text style={ui.text}>Estado</Text>
    <View style={styles.choices}>{([['active', 'Activos'], ['inactive', 'Inactivos'], ['all', 'Todos los estados']] as const).map(([status, label]) =>
      <Choice key={status} label={label} selected={state.filters.status === status} onPress={() => apply({ status })} />)}</View>
    <Text style={ui.text}>Categoría</Text>
    <View style={styles.choices}>
      <Choice label="Todas las categorías" selected={!state.filters.categoryId} onPress={() => apply({ categoryId: null })} />
      {state.categories.map(c => <Choice key={c.id} label={c.name} selected={state.filters.categoryId === c.id} onPress={() => apply({ categoryId: c.id })} />)}
    </View>
    {state.categoryCursor && <Button disabled={state.loadingCategories} onPress={() => void store.loadCategories(true)}>Cargar más categorías</Button>}
    {state.loadingCategories && <Text style={ui.text}>Cargando categorías…</Text>}
    <TextAction onPress={() => navigation.navigate('Categories')}>{state.canEdit ? 'Gestionar categorías' : 'Consultar categorías'}</TextAction>
    {state.canEdit && <Button disabled={state.saving || state.uncertain} onPress={() => navigation.navigate('ProductForm')}>Agregar producto</Button>}
    {state.loadingProducts && <Text accessibilityLiveRegion="polite" style={ui.text}>Cargando productos…</Text>}
    {state.productsLoaded && !state.products.length && <Text style={ui.text}>No hay productos para estos filtros.</Text>}
    {state.products.map(p => <Card key={p.id}>
      <Text style={styles.productTitle}>{p.name}</Text><Text style={ui.text}>{`Código: ${p.code}`}</Text>
      <Text style={styles.price}>{`USD ${p.price}`}</Text><Text style={ui.text}>{p.isActive ? 'Activo' : 'Inactivo'}</Text>
      <TextAction accessibilityLabel={`Ver producto ${p.name}, código ${p.code}`} onPress={() => navigation.navigate('ProductDetail', { productId: p.id })}>Ver detalle</TextAction>
    </Card>)}
    {state.productCursor && <Button disabled={state.loadingProducts} onPress={() => void store.loadProducts(state.filters, true)}>Cargar más productos</Button>}
    <Button disabled={state.loadingProducts} onPress={() => { setQuery(''); void store.loadProducts(initialFilters()); }}>Actualizar catálogo y limpiar filtros</Button>
    <TextAction onPress={onExit}>Volver a Inicio</TextAction>
  </Frame>;
}
function ProductDetail({ route, navigation }: NativeStackScreenProps<CatalogRoutes, 'ProductDetail'>) {
  const { state, store } = useCatalog(); const [confirm, setConfirm] = useState(false); const id = route.params.productId;
  usePreventRemove(state.saving, () => {});
  useFocusEffect(useCallback(() => { setConfirm(false); void store.loadDetail(id); }, [id, store]));
  const p = state.detail?.id === id ? state.detail : null;
  return <Frame>
    <Text accessibilityRole="header" style={ui.title}>Detalle del producto</Text><PendingWrite />
    {state.loadingDetail && <Text style={ui.text}>Cargando detalle…</Text>}
    {p && <>
      <Text style={styles.productTitle}>{p.name}</Text><Text style={styles.price}>{`USD ${p.price}`}</Text>
      <Text style={ui.text}>{`Código: ${p.code}`}</Text>
      <Text style={ui.text}>{`Categoría: ${state.categories.find(c => c.id === p.categoryId)?.name ?? 'Vinculada a este producto (consulta el listado de categorías)'}`}</Text>
      <Text style={ui.text}>{p.description ?? 'Sin descripción.'}</Text><Text style={ui.text}>{p.isActive ? 'Producto activo' : 'Producto inactivo'}</Text>
      {state.canEdit && <Button disabled={state.saving || state.uncertain} onPress={() => navigation.navigate('ProductForm', { productId: p.id })}>Editar producto</Button>}
      {state.canEdit && p.isActive && !confirm && <Button disabled={state.saving || state.uncertain} onPress={() => setConfirm(true)}>Desactivar producto</Button>}
      {confirm && state.canEdit && <Card><Text style={ui.text}>{`¿Desactivar ${p.name}? Se conserva su registro y deja de aparecer entre los activos.`}</Text>
        <Button disabled={state.saving || state.uncertain} onPress={() => { void store.deactivate(id).then(result => { if (result) { setConfirm(false); void store.loadDetail(id); } }); }}>Confirmar desactivación</Button>
        <TextAction disabled={state.saving} onPress={() => setConfirm(false)}>Cancelar desactivación</TextAction>
      </Card>}
    </>}
    <Button disabled={state.loadingDetail || state.saving} onPress={() => void store.loadDetail(id)}>Actualizar detalle</Button>
    <TextAction disabled={state.saving} onPress={() => navigation.popToTop()}>Volver al catálogo</TextAction>
  </Frame>;
}
function ProductFields({ initial, onSave, disabled, categories, more, loading, onMore }: {
  initial?: Product; onSave: (input: ProductInput) => void; disabled: boolean;
  categories: ReturnType<CatalogStore['getSnapshot']>['categories']; more: boolean; loading: boolean; onMore: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? ''); const [code, setCode] = useState(initial?.code ?? '');
  const [amount, setAmount] = useState(initial?.price ?? ''); const [description, setDescription] = useState(initial?.description ?? '');
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? '');
  return <View style={ui.stack}>
    <Field label="Nombre del producto" value={name} onChangeText={setName} editable={!disabled} />
    <Field label="Código del producto" value={code} onChangeText={setCode} autoCapitalize="none" editable={!disabled} />
    <Field label="Precio USD (ejemplo: 12.50)" value={amount} onChangeText={setAmount} keyboardType="numbers-and-punctuation" editable={!disabled} />
    <Text style={ui.text}>Usa punto y exactamente dos decimales. No se redondea el precio.</Text>
    <Text style={ui.text}>Categoría del producto</Text>
    {categoryId && !categories.some(c => c.id === categoryId) && <Text style={ui.text}>Se conserva la categoría actual. Puedes cargar más categorías para cambiarla.</Text>}
    <View style={styles.choices}>{categories.map(c => <Choice key={c.id} label={c.name} selected={categoryId === c.id} disabled={disabled} onPress={() => setCategoryId(c.id)} />)}</View>
    {loading && <Text style={ui.text}>Cargando categorías…</Text>}
    {more && <Button disabled={disabled || loading} onPress={onMore}>Cargar más categorías</Button>}
    {!categories.length && !loading && <Text style={ui.text}>No hay categorías cargadas. Crea o consulta una categoría antes de guardar.</Text>}
    <Field label="Descripción (opcional)" value={description} onChangeText={setDescription} multiline editable={!disabled} />
    <Button disabled={disabled} onPress={() => onSave({ name, code, price: amount, categoryId, description })}>Guardar producto</Button>
  </View>;
}
function ProductForm({ route, navigation }: NativeStackScreenProps<CatalogRoutes, 'ProductForm'>) {
  const { state, store } = useCatalog(); const id = route.params?.productId; const [saved, setSaved] = useState<string | null>(null);
  const [initial, setInitial] = useState<Product | undefined>(undefined);
  usePreventRemove(state.saving, () => {});
  useFocusEffect(useCallback(() => { void store.loadCategories(); }, [store]));
  useEffect(() => {
    let active = true;
    if (id) void store.loadDetail(id).then(result => { if (active && result) setInitial(result); });
    return () => { active = false; };
  }, [id, store]);
  useEffect(() => { if (saved && !state.saving) navigation.replace('ProductDetail', { productId: saved }); }, [navigation, saved, state.saving]);
  const initialRecord = initial?.id === id ? initial : undefined;
  return <Frame>
    <Text accessibilityRole="header" style={ui.title}>{id ? 'Editar producto' : 'Agregar producto'}</Text><PendingWrite />
    {!state.canEdit ? <Text style={ui.text}>Solo el administrador de la empresa puede modificar el catálogo.</Text> :
      id && !initialRecord ? <><Text style={ui.text}>{state.loadingDetail ? 'Cargando producto…' : 'Producto no disponible. Actualiza el detalle antes de editar.'}</Text>
        <Button disabled={state.loadingDetail} onPress={() => { void store.loadDetail(id).then(result => { if (result) setInitial(result); }); }}>Volver a consultar producto</Button></> :
        <ProductFields initial={initialRecord} categories={state.categories} more={!!state.categoryCursor} loading={state.loadingCategories}
          onMore={() => void store.loadCategories(true)} disabled={state.saving || state.uncertain || !!saved}
          onSave={input => { void store.saveProduct(input, id).then(result => { if (result) setSaved(result.id); }); }} />}
    <TextAction disabled={state.saving} onPress={() => navigation.navigate('Categories')}>Ver o crear categorías</TextAction>
    <TextAction disabled={state.saving} onPress={() => navigation.popToTop()}>Volver al catálogo</TextAction>
  </Frame>;
}
function Categories({ navigation }: NativeStackScreenProps<CatalogRoutes, 'Categories'>) {
  const { state, store } = useCatalog();
  useFocusEffect(useCallback(() => { void store.loadCategories(); }, [store]));
  return <Frame>
    <Text accessibilityRole="header" style={ui.title}>Categorías</Text><PendingWrite />
    {state.canEdit && <Button disabled={state.saving || state.uncertain} onPress={() => navigation.navigate('CategoryForm')}>Agregar categoría</Button>}
    {state.loadingCategories && <Text style={ui.text}>Cargando categorías…</Text>}
    {state.categoriesLoaded && !state.categories.length && <Text style={ui.text}>Todavía no hay categorías.</Text>}
    {state.categories.map(c => <Card key={c.id}><Text style={styles.productTitle}>{c.name}</Text>
      {state.canEdit && <TextAction disabled={state.saving || state.uncertain} accessibilityLabel={`Editar categoría ${c.name}`} onPress={() => navigation.navigate('CategoryForm', { categoryId: c.id })}>Editar categoría</TextAction>}
    </Card>)}
    {state.categoryCursor && <Button disabled={state.loadingCategories} onPress={() => void store.loadCategories(true)}>Cargar más categorías</Button>}
    <Button disabled={state.loadingCategories} onPress={() => void store.loadCategories()}>Actualizar categorías</Button>
    <TextAction onPress={() => navigation.goBack()}>Volver</TextAction>
  </Frame>;
}
function CategoryForm({ route, navigation }: NativeStackScreenProps<CatalogRoutes, 'CategoryForm'>) {
  const { state, store } = useCatalog(); const id = route.params?.categoryId;
  const current = state.categories.find(c => c.id === id); const [name, setName] = useState(current?.name ?? ''); const [saved, setSaved] = useState(false);
  usePreventRemove(state.saving, () => {});
  useEffect(() => { if (saved && !state.saving) navigation.goBack(); }, [navigation, saved, state.saving]);
  return <Frame>
    <Text accessibilityRole="header" style={ui.title}>{id ? 'Editar categoría' : 'Agregar categoría'}</Text><PendingWrite />
    {!state.canEdit ? <Text style={ui.text}>Solo el administrador de la empresa puede modificar categorías.</Text> : id && !current && !saved ? <Text style={ui.text}>Categoría no disponible. Vuelve al listado y actualiza.</Text> : <>
      <Field label="Nombre de la categoría" value={name} onChangeText={setName} editable={!state.saving && !state.uncertain && !saved} />
      <Button disabled={state.saving || state.uncertain || saved} onPress={() => { void store.saveCategory(name, id).then(result => { if (result) setSaved(true); }); }}>Guardar categoría</Button>
    </>}
    <TextAction disabled={state.saving} onPress={() => navigation.goBack()}>Cancelar</TextAction>
  </Frame>;
}
export function CatalogNavigator({ session, onExit }: { session: Session; onExit: () => void }) {
  const [store] = useState(() => new CatalogStore(session));
  useEffect(() => store.connect(), [store]);
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const auth = useSyncExternalStore(session.subscribe, session.getSnapshot);
  if (!state.companyId) return <Frame><Text accessibilityRole="header" style={ui.title}>Catálogo</Text>
    <Notice>{auth.message}</Notice><Text style={ui.text}>Se necesita verificar el acceso a la empresa antes de mostrar el catálogo.</Text>
    <Button disabled={auth.busy} onPress={() => void session.focus()}>Actualizar acceso</Button><TextAction onPress={onExit}>Volver a Inicio</TextAction>
  </Frame>;
  return <Context.Provider value={{ store, onExit }}>
    <Stack.Navigator key={`${state.companyId}:${state.revision}`} initialRouteName="Products" screenOptions={{
      headerStyle: { backgroundColor: colors.primaryDark }, headerTintColor: colors.background, headerBackButtonDisplayMode: 'minimal',
      contentStyle: { backgroundColor: colors.background }, gestureEnabled: true,
    }}>
      <Stack.Screen name="Products" component={Products} options={{ title: 'Productos' }} />
      <Stack.Screen name="ProductDetail" component={ProductDetail} options={{ title: 'Detalle' }} />
      <Stack.Screen name="ProductForm" component={ProductForm} options={{ title: 'Producto' }} />
      <Stack.Screen name="Categories" component={Categories} options={{ title: 'Categorías' }} />
      <Stack.Screen name="CategoryForm" component={CategoryForm} options={{ title: 'Categoría' }} />
    </Stack.Navigator>
  </Context.Provider>;
}
const styles = StyleSheet.create({
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: { minHeight: 48, flexShrink: 1, padding: 10, borderWidth: 2, borderRadius: 8, borderColor: colors.primaryDark, justifyContent: 'center' },
  selected: { borderWidth: 3, borderColor: colors.primary },
  productTitle: { color: colors.primaryDark, fontSize: 20, fontWeight: '700', flexShrink: 1 },
  price: { color: colors.text, fontSize: 20, fontWeight: '700' },
});
