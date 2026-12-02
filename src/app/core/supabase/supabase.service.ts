import { computed, Injectable, signal } from '@angular/core';
import { createClient, Session, SupabaseClient, User } from '@supabase/supabase-js';
import { environment } from '../../../environments/environment';
import {
  BannerRow, CategoryRow, errorMessage, mapBanner, mapCategory, mapOrder, mapProduct, mapProfile, mapSettings,
  OrderRow, ProductRow, ProfileRow, bannerIsLive, isUuid
} from '../mappers';
import {
  Category, DeliveryAddress, OrderStatus, PlacedOrder, Product, Profile, PromoBanner, StoreOrder, StoreSettings
} from '../../models/store.models';

const configured = environment.supabaseUrl.startsWith('https://') &&
  !!environment.supabaseAnonKey &&
  !environment.supabaseAnonKey.includes('PASTE_YOUR') &&
  !environment.supabaseAnonKey.includes('YOUR_SUPABASE');

const PRODUCT_SELECT = '*, categories(name,slug), product_images(storage_path,sort_order,is_primary)';

export interface CatalogueData {
  products: Product[];
  categories: Category[];
  banners: PromoBanner[];
  settings: StoreSettings;
}

export interface ProductWrite {
  name: string;
  slug?: string;
  sku: string | null;
  categoryId: string | null;
  description: string;
  pricePaise: number;
  compareAtPaise: number | null;
  material: string;
  finish: string;
  colors: string[];
  stock: number;
  badge: string | null;
  active: boolean;
  featured: boolean;
  isNew: boolean;
  imagePaths: string[];
}

@Injectable({ providedIn: 'root' })
export class SupabaseService {
  readonly enabled = configured;
  readonly client: SupabaseClient | null = configured
    ? createClient(environment.supabaseUrl, environment.supabaseAnonKey, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
      })
    : null;

  // ---- Reactive auth state -------------------------------------------------
  readonly user = signal<User | null>(null);
  readonly profile = signal<Profile | null>(null);
  readonly isAdmin = signal(false);
  readonly recoveryMode = signal(false);
  readonly emailVerified = computed(() => !!this.user()?.email_confirmed_at);
  readonly phoneVerified = computed(() => !!this.user()?.phone_confirmed_at);
  readonly displayName = computed(() => {
    const name = this.profile()?.fullName || (this.user()?.user_metadata?.['full_name'] as string | undefined) || '';
    return name.trim() || (this.user()?.email ?? '').split('@')[0];
  });

  private markReady!: () => void;
  private readonly readyPromise = new Promise<void>(resolve => (this.markReady = resolve));

  constructor() {
    if (!this.client) { this.markReady(); return; }
    this.client.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') this.recoveryMode.set(true);
      // Never call other Supabase methods synchronously inside this callback (it can deadlock the auth lock).
      setTimeout(() => void this.applySession(session), 0);
    });
    // Safety net: never leave the app waiting forever if the auth event does not arrive.
    setTimeout(() => this.markReady(), 4000);
  }

  whenReady(): Promise<void> { return this.readyPromise; }

  private requireClient(): SupabaseClient {
    if (!this.client) throw new Error('The store is not connected yet. Add the Supabase publishable key in src/environments/environment.ts.');
    return this.client;
  }

  private async applySession(session: Session | null): Promise<void> {
    const user = session?.user ?? null;
    this.user.set(user);
    if (!user) {
      this.profile.set(null);
      this.isAdmin.set(false);
      this.markReady();
      return;
    }
    try {
      const [profile, admin] = await Promise.all([this.fetchProfile(user.id), this.fetchIsAdmin(user.id)]);
      if (this.user()?.id === user.id) { this.profile.set(profile); this.isAdmin.set(admin); }
    } catch (error) {
      console.error('Could not load account details:', error);
    } finally {
      this.markReady();
    }
  }

  private async fetchProfile(userId: string): Promise<Profile | null> {
    const { data, error } = await this.requireClient().from('profiles').select('*').eq('id', userId).maybeSingle();
    if (error) throw error;
    return data ? mapProfile(data as ProfileRow) : null;
  }

  private async fetchIsAdmin(userId: string): Promise<boolean> {
    const { data, error } = await this.requireClient().from('admin_users').select('user_id').eq('user_id', userId).maybeSingle();
    if (error) throw error;
    return !!data;
  }

  /** Re-read the user from the Auth server (e.g. after the phone is verified) and refresh profile/admin flags. */
  async refreshUser(): Promise<void> {
    const c = this.requireClient();
    await c.auth.refreshSession().catch(() => undefined);
    const { data } = await c.auth.getSession();
    await this.applySession(data.session);
  }

  // ---- Authentication -------------------------------------------------------
  async signUpWithEmail(email: string, password: string, fullName: string) {
    const { data, error } = await this.requireClient().auth.signUp({
      email: email.trim().toLowerCase(), password,
      options: { data: { full_name: fullName.trim() }, emailRedirectTo: `${location.origin}/account` }
    });
    if (error) throw error;
    return data;
  }

  async resendConfirmation(email: string) {
    const { error } = await this.requireClient().auth.resend({
      type: 'signup', email: email.trim().toLowerCase(), options: { emailRedirectTo: `${location.origin}/account` }
    });
    if (error) throw error;
  }

  async signIn(email: string, password: string) {
    const { data, error } = await this.requireClient().auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
    if (error) throw error;
    await this.applySession(data.session);   // profile + admin flag are ready before the caller continues
    return data;
  }

  async signOut() {
    const { error } = await this.requireClient().auth.signOut();
    if (error) throw error;
  }

  async sendPasswordReset(email: string) {
    const { error } = await this.requireClient().auth.resetPasswordForEmail(email.trim().toLowerCase(), {
      redirectTo: `${location.origin}/account`
    });
    if (error) throw error;
  }

  async setNewPassword(password: string) {
    const { error } = await this.requireClient().auth.updateUser({ password });
    if (error) throw error;
    this.recoveryMode.set(false);
  }

  async updateFullName(fullName: string) {
    const user = this.user();
    if (!user) throw new Error('Please sign in first.');
    const c = this.requireClient();
    const { error } = await c.from('profiles').update({ full_name: fullName.trim() }).eq('id', user.id);
    if (error) throw error;
    await c.auth.updateUser({ data: { full_name: fullName.trim() } });
    await this.refreshUser();
  }

  /** Step 1: Supabase texts a 6-digit code to this number (needs an SMS provider enabled in Supabase Auth). */
  async sendPhoneVerification(phoneE164: string) {
    const { data, error } = await this.requireClient().auth.updateUser({ phone: phoneE164 });
    if (error) throw error;
    return data;
  }

  /** Step 2: confirm the code. */
  async verifyPhoneOtp(phoneE164: string, token: string) {
    const { data, error } = await this.requireClient().auth.verifyOtp({ phone: phoneE164, token: token.trim(), type: 'phone_change' });
    if (error) throw error;
    await this.refreshUser();
    return data;
  }

  // ---- Public catalogue -----------------------------------------------------
  async fetchCatalogue(): Promise<CatalogueData> {
    const c = this.requireClient();
    const [products, categories, banners, settings] = await Promise.all([
      c.from('products').select(PRODUCT_SELECT).eq('is_active', true).order('created_at', { ascending: false }),
      c.from('categories').select('*').eq('is_active', true).order('sort_order').order('name'),
      c.from('banners').select('*').eq('is_active', true).order('sort_order'),
      c.from('site_settings').select('value').eq('key', 'store').maybeSingle()
    ]);
    if (products.error) throw products.error;
    if (categories.error) throw categories.error;
    if (banners.error) throw banners.error;
    return {
      products: (products.data as ProductRow[]).map(mapProduct),
      categories: (categories.data as CategoryRow[]).map(mapCategory),
      banners: (banners.data as BannerRow[]).filter(row => bannerIsLive(row)).map(mapBanner),
      settings: mapSettings(settings.data?.value as Record<string, unknown> | null)
    };
  }

  async subscribeNewsletter(email: string): Promise<void> {
    const { error } = await this.requireClient().from('newsletter_subscribers').insert({ email: email.trim().toLowerCase() });
    // 23505 = already subscribed; treat as success.
    if (error && error.code !== '23505') throw error;
  }

  // ---- Wishlist -------------------------------------------------------------
  async fetchWishlist(): Promise<string[]> {
    const { data, error } = await this.requireClient().from('wishlists').select('product_id');
    if (error) throw error;
    return (data ?? []).map(row => row.product_id as string);
  }

  async addToWishlist(productIds: string[]): Promise<void> {
    const user = this.user();
    const ids = productIds.filter(isUuid);
    if (!user || !ids.length) return;
    const { error } = await this.requireClient().from('wishlists')
      .upsert(ids.map(product_id => ({ user_id: user.id, product_id })), { onConflict: 'user_id,product_id', ignoreDuplicates: true });
    if (error) throw error;
  }

  async removeFromWishlist(productId: string): Promise<void> {
    const user = this.user();
    if (!user || !isUuid(productId)) return;
    const { error } = await this.requireClient().from('wishlists').delete().eq('user_id', user.id).eq('product_id', productId);
    if (error) throw error;
  }

  // ---- Addresses & orders ---------------------------------------------------
  async fetchDefaultAddress(): Promise<DeliveryAddress | null> {
    const { data, error } = await this.requireClient().from('addresses').select('*')
      .order('is_default', { ascending: false }).order('created_at', { ascending: false }).limit(1).maybeSingle();
    if (error) throw error;
    if (!data) return null;
    return {
      recipient_name: data.recipient_name, phone: data.phone, line1: data.line1, line2: data.line2 ?? '',
      city: data.city, state: data.state, postal_code: data.postal_code
    };
  }

  async saveFirstAddress(address: DeliveryAddress): Promise<void> {
    const user = this.user();
    if (!user) return;
    const c = this.requireClient();
    const { count } = await c.from('addresses').select('id', { count: 'exact', head: true });
    if (count) return;
    await c.from('addresses').insert({ user_id: user.id, ...address, line2: address.line2 || null, is_default: true });
  }

  async previewCoupon(code: string, subtotalRupees: number): Promise<{ code: string; discount: number }> {
    const { data, error } = await this.requireClient().rpc('preview_coupon', {
      p_code: code, p_subtotal: Math.round(subtotalRupees * 100)
    });
    if (error) throw error;
    const result = data as { code: string; discount_paise: number };
    return { code: result.code, discount: result.discount_paise / 100 };
  }

  async createOrder(
    items: Array<{ product_id: string; quantity: number }>,
    address: DeliveryAddress,
    options: { note?: string; coupon?: string } = {}
  ): Promise<PlacedOrder> {
    const { data, error } = await this.requireClient().rpc('place_order', {
      p_items: items, p_address: address, p_payment_method: 'cod',
      p_customer_note: options.note || null, p_coupon_code: options.coupon || null
    });
    if (error) throw error;
    const r = data as Record<string, unknown>;
    return {
      id: r['id'] as string, orderNumber: r['order_number'] as string, status: r['status'] as string,
      subtotal: Number(r['subtotal_paise']) / 100, shipping: Number(r['shipping_paise']) / 100,
      discount: Number(r['discount_paise']) / 100, total: Number(r['total_paise']) / 100
    };
  }

  async listMyOrders(): Promise<StoreOrder[]> {
    const { data, error } = await this.requireClient().from('orders')
      .select('*, order_items(*)').order('created_at', { ascending: false });
    if (error) throw error;
    return (data as OrderRow[]).map(mapOrder);
  }

  // ---- Admin ----------------------------------------------------------------
  private requireAdmin(): SupabaseClient {
    if (!this.isAdmin()) throw new Error('Admin access required.');
    return this.requireClient();
  }

  async adminListProducts(): Promise<Product[]> {
    const { data, error } = await this.requireAdmin().from('products').select(PRODUCT_SELECT).order('created_at', { ascending: false });
    if (error) throw error;
    return (data as ProductRow[]).map(mapProduct);
  }

  async adminListCategories(): Promise<Category[]> {
    const { data, error } = await this.requireAdmin().from('categories').select('*').order('sort_order').order('name');
    if (error) throw error;
    return (data as CategoryRow[]).map(mapCategory);
  }

  async adminListBanners(): Promise<PromoBanner[]> {
    const { data, error } = await this.requireAdmin().from('banners').select('*').order('sort_order');
    if (error) throw error;
    return (data as BannerRow[]).map(mapBanner);
  }

  async adminListOrders(): Promise<StoreOrder[]> {
    const { data, error } = await this.requireAdmin().from('orders')
      .select('*, order_items(*)').order('created_at', { ascending: false }).limit(500);
    if (error) throw error;
    return (data as OrderRow[]).map(mapOrder);
  }

  async adminSetOrderStatus(orderId: string, status: OrderStatus): Promise<void> {
    const { error } = await this.requireAdmin().from('orders').update({ status }).eq('id', orderId);
    if (error) throw error;
  }

  async adminSaveProduct(input: ProductWrite, productId?: string): Promise<void> {
    const c = this.requireAdmin();
    const payload = {
      name: input.name, sku: input.sku, category_id: input.categoryId, description: input.description,
      price_paise: input.pricePaise, compare_at_paise: input.compareAtPaise, material: input.material || null,
      finish: input.finish || null, colors: input.colors, stock_quantity: input.stock, badge: input.badge,
      is_active: input.active, is_featured: input.featured, is_new: input.isNew, updated_at: new Date().toISOString()
    };
    let id = productId;
    if (id) {
      const { error } = await c.from('products').update(payload).eq('id', id);
      if (error) throw error;
    } else {
      const base = input.slug || 'product';
      let slug = base;
      for (let attempt = 0; attempt < 4; attempt++) {
        const { data, error } = await c.from('products').insert({ ...payload, slug }).select('id').single();
        if (!error) { id = data.id as string; break; }
        if (error.code === '23505' && /slug/.test(error.message)) { slug = `${base}-${Math.random().toString(36).slice(2, 6)}`; continue; }
        throw error;
      }
      if (!id) throw new Error('Could not create the product. Try a different name.');
    }
    // Replace the image list (first image = primary).
    const { error: clearError } = await c.from('product_images').delete().eq('product_id', id);
    if (clearError) throw clearError;
    if (input.imagePaths.length) {
      const rows = input.imagePaths.map((storage_path, index) => ({
        product_id: id, storage_path, alt_text: `${input.name} image ${index + 1}`, sort_order: index, is_primary: index === 0
      }));
      const { error } = await c.from('product_images').insert(rows);
      if (error) throw error;
    }
  }

  async adminDeleteProduct(productId: string): Promise<void> {
    const { error } = await this.requireAdmin().from('products').delete().eq('id', productId);
    if (error) throw error;
  }

  async adminSaveCategory(
    input: { name: string; slug: string; subtitle: string; imagePath: string; sortOrder: number; active: boolean },
    categoryId?: string
  ): Promise<void> {
    const c = this.requireAdmin();
    const payload = {
      name: input.name, subtitle: input.subtitle || null, image_path: input.imagePath || null,
      sort_order: input.sortOrder, is_active: input.active, updated_at: new Date().toISOString()
    };
    const { error } = categoryId
      ? await c.from('categories').update(payload).eq('id', categoryId)
      : await c.from('categories').insert({ ...payload, slug: input.slug });
    if (error) throw error;
  }

  async adminDeleteCategory(categoryId: string): Promise<void> {
    const { error } = await this.requireAdmin().from('categories').delete().eq('id', categoryId);
    if (error) throw error;
  }

  async adminSaveBanner(
    input: { title: string; subtitle: string; imagePath: string; link: string; sortOrder: number; active: boolean },
    bannerId?: string
  ): Promise<void> {
    const c = this.requireAdmin();
    const payload = {
      title: input.title, subtitle: input.subtitle || null, storage_path: input.imagePath, target_url: input.link || '/collections/all',
      sort_order: input.sortOrder, is_active: input.active, updated_at: new Date().toISOString()
    };
    const { error } = bannerId ? await c.from('banners').update(payload).eq('id', bannerId) : await c.from('banners').insert(payload);
    if (error) throw error;
  }

  async adminDeleteBanner(bannerId: string): Promise<void> {
    const { error } = await this.requireAdmin().from('banners').delete().eq('id', bannerId);
    if (error) throw error;
  }

  async uploadStoreImage(file: File, folder: 'products' | 'categories' | 'banners' = 'products'): Promise<{ path: string; publicUrl: string }> {
    const c = this.requireAdmin();
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(file.type)) throw new Error('Use a JPG, PNG, WEBP or AVIF image.');
    if (file.size > 10 * 1024 * 1024) throw new Error('Image must be 10 MB or smaller.');
    const ext = file.type === 'image/jpeg' ? 'jpg' : file.type.split('/')[1];
    const path = `${folder}/${crypto.randomUUID()}.${ext}`;
    const { error } = await c.storage.from('aruva-media').upload(path, file, { upsert: false, contentType: file.type, cacheControl: '31536000' });
    if (error) throw error;
    const { data } = c.storage.from('aruva-media').getPublicUrl(path);
    return { path, publicUrl: data.publicUrl };
  }

  /** Convenience for UI code that just wants a readable message. */
  messageFor(error: unknown, fallback?: string): string { return errorMessage(error, fallback); }
}
