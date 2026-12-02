import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { CartLine, Category, DeliveryAddress, PlacedOrder, Product, PromoBanner, StoreSettings } from '../models/store.models';
import { DEFAULT_SETTINGS, errorMessage, isUuid } from './mappers';
import { SupabaseService } from './supabase/supabase.service';

const MAX_PER_LINE = 20;

const readSaved = <T>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) as T : fallback;
  } catch {
    return fallback;
  }
};

const readCart = (): CartLine[] => {
  const saved = readSaved<unknown>('aruva-cart', []);
  if (!Array.isArray(saved)) return [];
  return saved
    .filter((line): line is CartLine => !!line && isUuid((line as CartLine).productId) && Number.isInteger((line as CartLine).quantity))
    .map(line => ({ productId: line.productId, quantity: Math.min(MAX_PER_LINE, Math.max(1, line.quantity)) }));
};

const readWishlist = (): string[] => {
  const saved = readSaved<unknown>('aruva-wishlist', []);
  return Array.isArray(saved) ? saved.filter(isUuid) : [];
};

@Injectable({ providedIn: 'root' })
export class StoreService {
  private readonly supabase = inject(SupabaseService);

  // Catalogue (read from Supabase)
  readonly products = signal<Product[]>([]);
  readonly categories = signal<Category[]>([]);
  readonly banners = signal<PromoBanner[]>([]);
  readonly settings = signal<StoreSettings>(DEFAULT_SETTINGS);
  readonly loaded = signal(false);
  readonly loadError = signal('');

  // Shopper state (cart lives in the browser; wishlist also syncs to the account when signed in)
  readonly cart = signal<CartLine[]>(readCart());
  readonly wishlist = signal<string[]>(readWishlist());

  readonly cartCount = computed(() => this.cartItems().reduce((sum, line) => sum + line.quantity, 0));
  readonly cartItems = computed(() => {
    const items: Array<CartLine & { product: Product }> = [];
    for (const line of this.cart()) {
      const product = this.products().find(item => item.id === line.productId);
      if (product) items.push({ ...line, quantity: Math.max(1, Math.min(line.quantity, this.maxQuantity(product))), product });
    }
    return items;
  });
  readonly cartSubtotal = computed(() => this.cartItems().reduce((sum, line) => sum + line.product.price * line.quantity, 0));
  readonly wishlistProducts = computed(() => this.products().filter(product => this.wishlist().includes(product.id)));

  private lastUserId: string | null = null;

  constructor() {
    void this.loadCatalogue();
    effect(() => {
      const userId = this.supabase.user()?.id ?? null;
      untracked(() => void this.onUserChanged(userId));
    });
  }

  // ---- Catalogue ------------------------------------------------------------
  async loadCatalogue(): Promise<void> {
    if (!this.supabase.enabled) {
      this.loadError.set('The store is not connected to Supabase yet (publishable key missing in src/environments/environment.ts).');
      this.loaded.set(true);
      return;
    }
    try {
      const data = await this.supabase.fetchCatalogue();
      this.products.set(data.products);
      this.categories.set(data.categories);
      this.banners.set(data.banners);
      this.settings.set(data.settings);
      this.loadError.set('');
      this.pruneCart();
    } catch (error) {
      console.error('Catalogue load failed:', error);
      this.loadError.set(errorMessage(error, 'We could not load the collection right now.'));
    } finally {
      this.loaded.set(true);
    }
  }

  findProduct(idOrSlug: string | undefined): Product | undefined {
    if (!idOrSlug) return undefined;
    return this.products().find(product => product.id === idOrSlug || product.slug === idOrSlug);
  }

  maxQuantity(product: Product): number { return Math.max(0, Math.min(MAX_PER_LINE, product.stock)); }

  shippingFor(subtotal: number): number {
    const { freeShippingThreshold, shippingFee } = this.settings();
    return subtotal === 0 || subtotal >= freeShippingThreshold ? 0 : shippingFee;
  }

  // ---- Cart -----------------------------------------------------------------
  /** Returns how many units were actually added (0 when sold out / limit reached). */
  addToCart(productId: string, quantity = 1): number {
    const product = this.findProduct(productId);
    if (!product || !product.inStock) return 0;
    const existing = this.cart().find(line => line.productId === productId)?.quantity ?? 0;
    const allowed = Math.max(0, this.maxQuantity(product) - existing);
    const added = Math.min(allowed, Math.max(1, quantity));
    if (added <= 0) return 0;
    this.cart.update(lines => existing
      ? lines.map(line => line.productId === productId ? { ...line, quantity: existing + added } : line)
      : [...lines, { productId, quantity: added }]);
    this.persist('aruva-cart', this.cart());
    return added;
  }

  setQuantity(productId: string, quantity: number): void {
    const product = this.findProduct(productId);
    const capped = product ? Math.min(quantity, this.maxQuantity(product)) : quantity;
    this.cart.update(lines => capped <= 0
      ? lines.filter(line => line.productId !== productId)
      : lines.map(line => line.productId === productId ? { ...line, quantity: capped } : line));
    this.persist('aruva-cart', this.cart());
  }

  removeFromCart(productId: string): void { this.setQuantity(productId, 0); }

  private pruneCart(): void {
    const known = new Set(this.products().map(product => product.id));
    const kept = this.cart().filter(line => known.has(line.productId));
    if (kept.length !== this.cart().length) { this.cart.set(kept); this.persist('aruva-cart', kept); }
  }

  // ---- Wishlist -------------------------------------------------------------
  toggleWishlist(productId: string): void {
    const saved = this.wishlist().includes(productId);
    this.wishlist.update(ids => saved ? ids.filter(id => id !== productId) : [...ids, productId]);
    this.persist('aruva-wishlist', this.wishlist());
    if (this.supabase.user()) {
      const task = saved ? this.supabase.removeFromWishlist(productId) : this.supabase.addToWishlist([productId]);
      task.catch(error => console.error('Wishlist sync failed:', error));
    }
  }

  isWishlisted(productId: string): boolean { return this.wishlist().includes(productId); }

  private async onUserChanged(userId: string | null): Promise<void> {
    if (userId === this.lastUserId) return;
    const previous = this.lastUserId;
    this.lastUserId = userId;
    if (!userId) {
      if (previous) { this.wishlist.set([]); this.persist('aruva-wishlist', []); }   // signed out: do not leave the previous person's list behind
      return;
    }
    try {
      const remote = await this.supabase.fetchWishlist();
      const local = this.wishlist();
      const missing = local.filter(id => !remote.includes(id));
      if (missing.length) await this.supabase.addToWishlist(missing).catch(() => undefined);
      const merged = [...new Set([...remote, ...local])];
      this.wishlist.set(merged);
      this.persist('aruva-wishlist', merged);
    } catch (error) {
      console.error('Wishlist load failed:', error);
    }
  }

  // ---- Checkout -------------------------------------------------------------
  async previewCoupon(code: string): Promise<{ code: string; discount: number }> {
    return this.supabase.previewCoupon(code, this.cartSubtotal());
  }

  async placeOrder(address: DeliveryAddress, coupon: string | null, note?: string): Promise<PlacedOrder> {
    const items = this.cartItems().map(line => ({ product_id: line.productId, quantity: line.quantity }));
    if (!items.length) throw new Error('Your bag is empty.');
    const order = await this.supabase.createOrder(items, address, { coupon: coupon || undefined, note });
    this.cart.set([]);
    this.persist('aruva-cart', []);
    void this.supabase.saveFirstAddress(address).catch(() => undefined);
    void this.loadCatalogue();     // stock changed
    return order;
  }

  async subscribe(email: string): Promise<void> { await this.supabase.subscribeNewsletter(email); }

  private persist(key: string, value: unknown): void {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage unavailable: the app still works for this visit */ }
  }
}
