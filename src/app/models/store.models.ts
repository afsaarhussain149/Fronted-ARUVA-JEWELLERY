export interface Product {
  id: string;
  sku: string;
  slug: string;
  name: string;
  category: string;          // category display name
  categorySlug: string;
  categoryId: string | null;
  price: number;             // rupees
  compareAt: number;         // rupees, 0 when there is no MRP
  stock: number;
  inStock: boolean;
  image: string;             // primary image URL
  images: string[];          // all image URLs (primary first)
  imagePaths: string[];      // raw storage paths / URLs as stored in the database
  badge?: string;
  description: string;
  finish: string;
  material: string;
  colors: string[];
  featured: boolean;
  isNew: boolean;
  active: boolean;
}

export interface CartLine {
  productId: string;
  quantity: number;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  image: string;
  imagePath: string;
  subtitle: string;
  sortOrder: number;
  active: boolean;
}

export interface PromoBanner {
  id: string;
  title: string;
  subtitle: string;
  image: string;
  imagePath: string;
  link: string;
  sortOrder: number;
  active: boolean;
}

export interface StoreSettings {
  freeShippingThreshold: number;   // rupees
  shippingFee: number;             // rupees
  supportPhone: string;
  requirePhoneVerification: boolean;
}

export type OrderStatus = 'placed' | 'confirmed' | 'processing' | 'shipped' | 'delivered' | 'cancelled' | 'refunded';

export interface OrderLine {
  productId: string | null;
  name: string;
  image: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface StoreOrder {
  id: string;
  orderNumber: string;
  customer: string;
  email: string;
  phone: string;
  address: string;
  items: OrderLine[];
  subtotal: number;
  shipping: number;
  discount: number;
  total: number;
  createdAt: string;
  status: OrderStatus;
  paymentStatus: string;
  paymentMethod: string;
  couponCode?: string;
}

export interface PlacedOrder {
  id: string;
  orderNumber: string;
  status: string;
  subtotal: number;
  shipping: number;
  discount: number;
  total: number;
}

export interface Profile {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  emailVerified: boolean;
  phoneVerified: boolean;
}

export interface DeliveryAddress {
  recipient_name: string;
  phone: string;
  line1: string;
  line2?: string;
  city: string;
  state: string;
  postal_code: string;
}
