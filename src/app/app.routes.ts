import { adminGuard } from './core/supabase/admin.guard';
import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', loadComponent: () => import('./pages/home/home.component').then(m => m.HomeComponent), title: 'ARUVA JEWELLERS | Home' },
  { path: 'collections/:slug', loadComponent: () => import('./pages/collection/collection.component').then(m => m.CollectionComponent), title: 'Shop Jewellery | ARUVA JEWELLERS' },
  { path: 'products/:slug', loadComponent: () => import('./pages/product/product.component').then(m => m.ProductComponent), title: 'Product | ARUVA JEWELLERS' },
  { path: 'cart', loadComponent: () => import('./pages/cart/cart.component').then(m => m.CartComponent), title: 'Your Bag | ARUVA JEWELLERS' },
  { path: 'checkout', loadComponent: () => import('./pages/checkout/checkout.component').then(m => m.CheckoutComponent), title: 'Checkout | ARUVA JEWELLERS' },
  { path: 'wishlist', loadComponent: () => import('./pages/wishlist/wishlist.component').then(m => m.WishlistComponent), title: 'Your Wishlist | ARUVA JEWELLERS' },
  { path: 'account', loadComponent: () => import('./pages/account/account.component').then(m => m.AccountComponent), title: 'My Account | ARUVA JEWELLERS' },
  { path: 'admin', canActivate: [adminGuard], loadComponent: () => import('./pages/admin/admin.component').then(m => m.AdminComponent), title: 'Store Admin | ARUVA JEWELLERS' },
  { path: '**', redirectTo: '' }
];
