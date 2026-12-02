import { environment } from '../../environments/environment';
import {
  Category, OrderLine, OrderStatus, Product, Profile, PromoBanner, StoreOrder, StoreSettings
} from '../models/store.models';

/** Tiny neutral placeholder so a missing image never triggers a request for the page itself. */
export const PLACEHOLDER_IMAGE =
  'data:image/svg+xml;utf8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><rect width="400" height="400" fill="#f3ead9"/>' +
    '<text x="200" y="215" text-anchor="middle" font-family="serif" font-size="64" fill="#c9a45f">&#10047;</text></svg>');

export const DEFAULT_SETTINGS: StoreSettings = {
  freeShippingThreshold: 999,
  shippingFee: 79,
  supportPhone: '8447868181',
  requirePhoneVerification: true
};

/** A stored image is either a full https URL (stock photos) or a path inside the public `aruva-media` bucket. */
export function mediaUrl(path?: string | null): string {
  if (!path) return PLACEHOLDER_IMAGE;
  if (/^https?:\/\//i.test(path)) return path;
  const encoded = path.split('/').map(encodeURIComponent).join('/');
  return `${environment.supabaseUrl}/storage/v1/object/public/aruva-media/${encoded}`;
}

export const rupees = (paise: number | null | undefined): number => Math.round(Number(paise ?? 0)) / 100;
export const toPaise = (rupeeValue: number): number => Math.round(Number(rupeeValue) * 100);

export function slugify(text: string): string {
  return text.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

// ---- Database row shapes (only the columns we read) ----------------------
export interface ProductImageRow { storage_path: string; sort_order: number; is_primary: boolean; }
export interface ProductRow {
  id: string; sku: string | null; slug: string; name: string; category_id: string | null;
  description: string | null; price_paise: number; compare_at_paise: number | null;
  material: string | null; finish: string | null; colors: string[] | null; stock_quantity: number;
  is_active: boolean; is_featured: boolean; is_new: boolean; badge: string | null;
  categories?: { name: string; slug: string } | null;
  product_images?: ProductImageRow[] | null;
}
export interface CategoryRow {
  id: string; name: string; slug: string; subtitle: string | null; image_path: string | null;
  sort_order: number; is_active: boolean;
}
export interface BannerRow {
  id: string; title: string; subtitle: string | null; storage_path: string; target_url: string;
  sort_order: number; is_active: boolean; starts_at: string | null; ends_at: string | null;
}
export interface OrderItemRow {
  product_id: string | null; product_name: string; image_path: string | null;
  unit_price_paise: number; quantity: number; line_total_paise: number;
}
export interface OrderRow {
  id: string; order_number: string; status: OrderStatus; payment_status: string; payment_method: string;
  customer_name: string; customer_email: string; customer_phone: string;
  shipping_address: Record<string, string | null> | null;
  subtotal_paise: number; shipping_paise: number; discount_paise: number; total_paise: number;
  coupon_code: string | null; created_at: string; order_items?: OrderItemRow[] | null;
}
export interface ProfileRow {
  id: string; full_name: string; email: string | null; phone: string | null;
  email_verified: boolean; phone_verified: boolean;
}

export function mapProduct(row: ProductRow): Product {
  const images = [...(row.product_images ?? [])]
    .sort((a, b) => Number(b.is_primary) - Number(a.is_primary) || a.sort_order - b.sort_order);
  const imagePaths = images.map(image => image.storage_path);
  const urls = imagePaths.map(mediaUrl);
  const price = rupees(row.price_paise);
  const compareAt = rupees(row.compare_at_paise);
  return {
    id: row.id,
    sku: row.sku ?? '',
    slug: row.slug,
    name: row.name,
    category: row.categories?.name ?? '',
    categorySlug: row.categories?.slug ?? '',
    categoryId: row.category_id,
    price,
    compareAt: compareAt > price ? compareAt : 0,
    stock: row.stock_quantity,
    inStock: row.is_active && row.stock_quantity > 0,
    image: urls[0] ?? PLACEHOLDER_IMAGE,
    images: urls.length ? urls : [PLACEHOLDER_IMAGE],
    imagePaths,
    badge: row.badge ?? undefined,
    description: row.description ?? '',
    finish: row.finish ?? '',
    material: row.material ?? '',
    colors: row.colors ?? [],
    featured: row.is_featured,
    isNew: row.is_new,
    active: row.is_active
  };
}

export function mapCategory(row: CategoryRow): Category {
  return {
    id: row.id, name: row.name, slug: row.slug, subtitle: row.subtitle ?? '',
    imagePath: row.image_path ?? '', image: mediaUrl(row.image_path),
    sortOrder: row.sort_order, active: row.is_active
  };
}

export function mapBanner(row: BannerRow): PromoBanner {
  return {
    id: row.id, title: row.title, subtitle: row.subtitle ?? '',
    imagePath: row.storage_path, image: mediaUrl(row.storage_path),
    link: row.target_url, sortOrder: row.sort_order, active: row.is_active
  };
}

export function bannerIsLive(row: BannerRow, now = Date.now()): boolean {
  return (!row.starts_at || Date.parse(row.starts_at) <= now) && (!row.ends_at || Date.parse(row.ends_at) >= now);
}

export function mapSettings(value: Record<string, unknown> | null | undefined): StoreSettings {
  const v = value ?? {};
  const num = (x: unknown, fallback: number) => (typeof x === 'number' && isFinite(x) ? x : fallback);
  return {
    freeShippingThreshold: rupees(num(v['free_shipping_threshold_paise'], DEFAULT_SETTINGS.freeShippingThreshold * 100)),
    shippingFee: rupees(num(v['shipping_fee_paise'], DEFAULT_SETTINGS.shippingFee * 100)),
    supportPhone: typeof v['support_phone'] === 'string' ? (v['support_phone'] as string) : DEFAULT_SETTINGS.supportPhone,
    requirePhoneVerification: typeof v['require_phone_verification'] === 'boolean'
      ? (v['require_phone_verification'] as boolean) : DEFAULT_SETTINGS.requirePhoneVerification
  };
}

export function mapOrder(row: OrderRow): StoreOrder {
  const a = row.shipping_address ?? {};
  const address = [a['line1'], a['line2'], a['city'], a['state']].filter(Boolean).join(', ')
    + (a['postal_code'] ? ` - ${a['postal_code']}` : '');
  const items: OrderLine[] = (row.order_items ?? []).map(item => ({
    productId: item.product_id, name: item.product_name, image: mediaUrl(item.image_path),
    quantity: item.quantity, unitPrice: rupees(item.unit_price_paise), lineTotal: rupees(item.line_total_paise)
  }));
  return {
    id: row.id, orderNumber: row.order_number, customer: row.customer_name, email: row.customer_email,
    phone: row.customer_phone, address, items,
    subtotal: rupees(row.subtotal_paise), shipping: rupees(row.shipping_paise),
    discount: rupees(row.discount_paise), total: rupees(row.total_paise),
    createdAt: row.created_at, status: row.status, paymentStatus: row.payment_status,
    paymentMethod: row.payment_method, couponCode: row.coupon_code ?? undefined
  };
}

export function mapProfile(row: ProfileRow): Profile {
  return {
    id: row.id, fullName: row.full_name, email: row.email ?? '', phone: row.phone ?? '',
    emailVerified: row.email_verified, phoneVerified: row.phone_verified
  };
}

/** Turn whatever Supabase / the network throws into a short, human message. */
export function errorMessage(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  const message = typeof error === 'string' ? error
    : error && typeof error === 'object' && 'message' in error ? String((error as { message: unknown }).message) : '';
  if (!message) return fallback;
  if (/failed to fetch|networkerror|load failed/i.test(message)) {
    return 'Could not reach the ARUVA server. Please check your internet connection and try again.';
  }
  return message;
}

/** "9876543210", "+91 98765 43210", "919876543210" -> "+919876543210" (Indian numbers); other +country numbers are kept. */
export function normalizePhone(input: string): string {
  const raw = input.trim();
  const digits = raw.replace(/[^0-9]/g, '');
  if (raw.startsWith('+')) return `+${digits}`;
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `+91${digits.slice(1)}`;
  return `+${digits}`;
}

export const isValidE164 = (phone: string): boolean => /^\+[1-9][0-9]{7,14}$/.test(phone);
export const isUuid = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
