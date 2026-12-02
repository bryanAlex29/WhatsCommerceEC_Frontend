import { ApiError, NetworkError } from '../api/client';
import { ContractError, uuid, type Page } from '../api/contracts';
import { Session, WriteReviewRequired, WriteUnconfirmed, type CompanyContext } from '../auth/session';
import { catalogPage, category, categoryBody, initialFilters, product, productBody, productPath,
  type Category, type Filters, type Product, type ProductInput } from './contracts';

export type CatalogState = {
  companyId: string | null; revision: number; canEdit: boolean;
  products: Product[]; productCursor: string | null; productsLoaded: boolean; loadingProducts: boolean;
  categories: Category[]; categoryCursor: string | null; categoriesLoaded: boolean; loadingCategories: boolean;
  detail: Product | null; loadingDetail: boolean; saving: boolean; uncertain: boolean; message: string; filters: Filters;
};
function empty(context: CompanyContext | null, canEdit: boolean): CatalogState {
  return { companyId: context?.companyId ?? null, revision: context?.revision ?? -1, canEdit,
    products: [], productCursor: null, productsLoaded: false, loadingProducts: false,
    categories: [], categoryCursor: null, categoriesLoaded: false, loadingCategories: false,
    detail: null, loadingDetail: false, saving: false, uncertain: false, message: '', filters: initialFilters() };
}
export function catalogMessage(error: unknown): string {
  if (error instanceof ApiError && error.code === 'VALIDATION_ERROR') return 'Revisa los campos y el precio USD con dos decimales.';
  return error instanceof ApiError || error instanceof NetworkError || error instanceof ContractError || error instanceof WriteReviewRequired || error instanceof WriteUnconfirmed
    ? error.message : 'No se pudo completar la operación de forma segura.';
}
/** Ephemeral data only. Session exclusively owns credentials and invalidates company requests. */
export class CatalogStore {
  private context: CompanyContext | null;
  private state: CatalogState;
  private listeners = new Set<() => void>();
  private epochs = { products: 0, categories: 0, detail: 0 };
  constructor(private readonly session: Session) {
    this.context = session.companyContext(); this.state = empty(this.context, this.editable());
  }
  private editable() { return this.session.getSnapshot().company?.representation === 'FULL'; }
  getSnapshot = () => this.state;
  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  private update(patch: Partial<CatalogState>) { this.state = { ...this.state, ...patch }; this.listeners.forEach(fn => fn()); }
  private clear() { this.epochs.products++; this.epochs.categories++; this.epochs.detail++; this.state = empty(this.context, this.editable()); this.update({}); }
  connect(): () => void {
    const sync = () => {
      const next = this.session.companyContext();
      if (next?.companyId !== this.context?.companyId || next?.revision !== this.context?.revision) { this.context = next; this.clear(); }
      else if (this.state.canEdit !== this.editable()) this.update({ canEdit: this.editable() });
    };
    sync(); const disconnect = this.session.subscribe(sync);
    return () => { disconnect(); this.listeners.clear(); this.context = null; this.clear(); };
  }
  private current(context: CompanyContext) {
    const next = this.session.companyContext();
    return next?.companyId === context.companyId && next.revision === context.revision && this.context?.revision === context.revision;
  }
  private async list<T extends Category>(kind: 'products' | 'categories', more: boolean,
    read: () => { items: T[]; cursor: string | null }, parse: (value: unknown, cid: string) => T,
    path: (cursor: string | null) => string, commit: (page: Page<T>) => void): Promise<boolean> {
    const context = this.context; if (!context || (more && !read().cursor)) return false;
    const epoch = ++this.epochs[kind]; let cursor = more ? read().cursor : null; let restarted = false;
    const fresh = () => this.current(context) && epoch === this.epochs[kind];
    const busy = (value: boolean) => this.update(kind === 'products' ? { loadingProducts: value } : { loadingCategories: value });
    if (!more) commit({ items: [], nextCursor: null });
    busy(true); this.update({ message: '' });
    try {
      while (true) {
        try {
          const page = catalogPage(await this.session.companyRequest(context, path(cursor)), row => parse(row, context.companyId));
          if (!fresh()) return false;
          const previous = cursor ? read().items : [];
          if (cursor && page.nextCursor === cursor || page.items.some(item => previous.some(old => old.id === item.id))) throw new ContractError();
          const last = previous[previous.length - 1]; const first = page.items[0];
          if (last && first && (first.createdAt < last.createdAt || (first.createdAt === last.createdAt && first.id <= last.id))) throw new ContractError();
          commit({ items: [...previous, ...page.items], nextCursor: page.nextCursor });
          this.update(kind === 'products' ? { productsLoaded: true } : { categoriesLoaded: true });
          return true;
        } catch (error) {
          if (!fresh()) return false;
          if (error instanceof ApiError && error.code === 'INVALID_CURSOR' && !restarted) {
            restarted = true; cursor = null; commit({ items: [], nextCursor: null });
            this.update(kind === 'products' ? { productsLoaded: false } : { categoriesLoaded: false }); continue;
          }
          if (error instanceof ContractError || (error instanceof ApiError && [400, 403, 404].includes(error.status))) {
            commit({ items: [], nextCursor: null }); this.update(kind === 'products' ? { productsLoaded: false } : { categoriesLoaded: false });
          }
          throw error;
        }
      }
    } catch (error) { if (fresh()) this.update({ message: catalogMessage(error) }); return false; }
    finally { if (fresh()) busy(false); }
  }
  loadProducts(filters: Filters = this.state.filters, more = false): Promise<boolean> {
    if (more && this.state.loadingProducts) return Promise.resolve(false);
    try { productPath(filters); } catch { this.update({ message: 'Revisa los filtros: búsqueda de hasta 150 caracteres y categoría válida.' }); return Promise.resolve(false); }
    const canonical = { ...filters, q: filters.q.trim() };
    this.update({ filters: canonical, ...(!more ? { productsLoaded: false } : {}) });
    return this.list('products', more, () => ({ items: this.state.products, cursor: this.state.productCursor }), product,
      cursor => productPath(canonical, cursor), page => this.update({ products: page.items, productCursor: page.nextCursor }));
  }
  loadCategories(more = false): Promise<boolean> {
    if (more && this.state.loadingCategories) return Promise.resolve(false);
    if (!more) this.update({ categoriesLoaded: false });
    return this.list('categories', more, () => ({ items: this.state.categories, cursor: this.state.categoryCursor }), category,
      cursor => `/categories${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`, page => this.update({ categories: page.items, categoryCursor: page.nextCursor }));
  }
  async loadDetail(id: string): Promise<Product | null> {
    const context = this.context; if (!context) return null;
    const epoch = ++this.epochs.detail; const fresh = () => this.current(context) && epoch === this.epochs.detail;
    this.update({ detail: null, loadingDetail: true, message: '' });
    try {
      const p = product(await this.session.companyRequest(context, `/products/${encodeURIComponent(uuid(id))}`), context.companyId);
      if (p.id !== id) throw new ContractError();
      if (fresh()) { this.update({ detail: p }); return p; }
      return null;
    } catch (error) { if (fresh()) this.update({ message: catalogMessage(error) }); return null; }
    finally { if (fresh()) this.update({ loadingDetail: false }); }
  }
  private async mutate<T>(resource: string, method: 'POST' | 'PATCH', body: unknown, parse: (value: unknown, cid: string) => T): Promise<T | null> {
    const context = this.context;
    if (!context || this.state.saving || this.state.uncertain) return null;
    if (!this.editable()) { this.update({ message: 'No tienes permiso para modificar el catálogo.' }); return null; }
    this.update({ saving: true, message: '' });
    try {
      const raw = await this.session.companyRequest(context, resource, method, body);
      if (!this.current(context)) return null;
      let result: T;
      try { result = parse(raw, context.companyId); } catch { throw new WriteUnconfirmed(); }
      this.epochs.products++; this.epochs.categories++; this.epochs.detail++;
      this.update({ products: [], productCursor: null, productsLoaded: false, loadingProducts: false,
        categories: [], categoryCursor: null, categoriesLoaded: false, loadingCategories: false, detail: null, loadingDetail: false });
      return result;
    } catch (error) {
      if (this.current(context)) {
        const uncertain = !(error instanceof ApiError) && !(error instanceof WriteReviewRequired) || error instanceof ApiError && (error.status === 0 || error.status >= 500);
        this.update({ uncertain, message: catalogMessage(uncertain ? new WriteUnconfirmed() : error) });
      }
      return null;
    } finally { if (this.current(context)) this.update({ saving: false }); }
  }
  saveProduct(input: ProductInput, id?: string): Promise<Product | null> {
    let body: ProductInput;
    try { body = productBody(input); } catch { this.update({ message: 'Revisa nombre (150), código (64), categoría, precio USD con dos decimales y descripción (2000).' }); return Promise.resolve(null); }
    return this.mutate(`/products${id ? `/${encodeURIComponent(uuid(id))}` : ''}`, id ? 'PATCH' : 'POST', body, (raw, cid) => {
      const p = product(raw, cid); if (id && p.id !== id) throw new ContractError(); return p;
    });
  }
  saveCategory(name: string, id?: string): Promise<Category | null> {
    let body: { name: string };
    try { body = categoryBody(name); } catch { this.update({ message: 'La categoría necesita un nombre válido de 1 a 150 caracteres.' }); return Promise.resolve(null); }
    return this.mutate(`/categories${id ? `/${encodeURIComponent(uuid(id))}` : ''}`, id ? 'PATCH' : 'POST', body, (raw, cid) => {
      const c = category(raw, cid); if (id && c.id !== id) throw new ContractError(); return c;
    });
  }
  deactivate(id: string): Promise<Product | null> {
    return this.mutate(`/products/${encodeURIComponent(uuid(id))}/deactivate`, 'POST', undefined, (raw, cid) => {
      const p = product(raw, cid); if (p.id !== id || p.isActive) throw new ContractError(); return p;
    });
  }
  async checkUncertain(): Promise<void> {
    const context = this.context; if (!context) return;
    this.update({ detail: null });
    const results = await Promise.all([this.loadProducts(initialFilters()), this.loadCategories()]);
    if (results.every(Boolean) && this.current(context)) this.update({ uncertain: false, message: 'Listado actualizado. Comprueba los datos antes de realizar otra operación; no se repitió la escritura anterior.' });
  }
}
