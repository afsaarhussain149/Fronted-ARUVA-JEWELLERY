import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { NotificationService } from '../../core/notification.service';
import { StoreService } from '../../core/store.service';
import { SupabaseService } from '../../core/supabase/supabase.service';
import { errorMessage, mediaUrl, slugify, toPaise } from '../../core/mappers';
import { Category, OrderStatus, Product, PromoBanner, StoreOrder } from '../../models/store.models';
import { AdminVideosComponent } from './admin-videos.component';
import { AdminLookSlidesComponent } from './admin-look-slides.component';

type AdminTab = 'overview' | 'products' | 'categories' | 'orders' | 'banners';

interface ProductDraft {
  name: string; categoryId: string; price: number | null; compareAt: number | null; stock: number;
  sku: string; finish: string; material: string; colorsText: string; description: string;
  badge: string; active: boolean; featured: boolean; isNew: boolean;
}
interface CategoryDraft { name: string; subtitle: string; sortOrder: number; active: boolean; }
interface BannerDraft { title: string; subtitle: string; link: string; sortOrder: number; active: boolean; }

export const ORDER_STATUSES: OrderStatus[] = ['placed', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded'];

@Component({
  selector: 'app-admin',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, AdminVideosComponent, AdminLookSlidesComponent],
  templateUrl: './admin.component.html'
})
export class AdminComponent {
  private readonly supabase = inject(SupabaseService);
  private readonly storefront = inject(StoreService);
  private readonly notice = inject(NotificationService);

  readonly statuses = ORDER_STATUSES;
  readonly activeTab = signal<AdminTab>('overview');
  readonly loading = signal(true);
  readonly loadError = signal('');
  readonly saving = signal(false);
  readonly uploading = signal(false);

  readonly products = signal<Product[]>([]);
  readonly categories = signal<Category[]>([]);
  readonly banners = signal<PromoBanner[]>([]);
  readonly orders = signal<StoreOrder[]>([]);

  readonly productSearch = signal('');
  readonly expandedOrder = signal<string | null>(null);

  // Editors
  readonly showProductForm = signal(false);
  readonly editingProductId = signal<string | null>(null);
  readonly productDraft: ProductDraft = this.blankProduct();
  readonly draftImagePaths = signal<string[]>([]);
  imageUrlInput = '';

  readonly showCategoryForm = signal(false);
  readonly editingCategoryId = signal<string | null>(null);
  readonly categoryDraft: CategoryDraft = { name: '', subtitle: '', sortOrder: 0, active: true };
  readonly categoryImagePath = signal('');
  private editingCategorySlug = '';

  readonly showBannerForm = signal(false);
  readonly editingBannerId = signal<string | null>(null);
  readonly bannerDraft: BannerDraft = { title: '', subtitle: '', link: '/collections/all', sortOrder: 0, active: true };
  readonly bannerImagePath = signal('');

  // Derived
  readonly filteredProducts = computed(() => {
    const q = this.productSearch().toLowerCase().trim();
    return this.products().filter(product => !q || `${product.name} ${product.category} ${product.sku}`.toLowerCase().includes(q));
  });
  readonly activeProductCount = computed(() => this.products().filter(product => product.active).length);
  readonly lowStock = computed(() => this.products().filter(product => product.active && product.stock <= 3));
  readonly openOrders = computed(() => this.orders().filter(order => ['placed', 'confirmed', 'processing'].includes(order.status)).length);
  readonly revenue = computed(() => this.orders().filter(order => !['cancelled', 'refunded'].includes(order.status)).reduce((sum, order) => sum + order.total, 0));
  readonly greeting = computed(() => {
    const hour = new Date().getHours();
    return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  });
  readonly weekday = new Date().toLocaleDateString('en-IN', { weekday: 'long' }).toUpperCase();
  readonly productImageUrls = computed(() => this.draftImagePaths().map(mediaUrl));
  readonly categoryImageUrl = computed(() => this.categoryImagePath() ? mediaUrl(this.categoryImagePath()) : '');
  readonly bannerImageUrl = computed(() => this.bannerImagePath() ? mediaUrl(this.bannerImagePath()) : '');

  constructor() { void this.refresh(); }

  async refresh(): Promise<void> {
    this.loading.set(true);
    this.loadError.set('');
    try {
      const [products, categories, banners, orders] = await Promise.all([
        this.supabase.adminListProducts(), this.supabase.adminListCategories(),
        this.supabase.adminListBanners(), this.supabase.adminListOrders()
      ]);
      this.products.set(products); this.categories.set(categories); this.banners.set(banners); this.orders.set(orders);
    } catch (error) {
      console.error('Admin load failed:', error);
      this.loadError.set(errorMessage(error, 'Could not load the admin data.'));
    } finally {
      this.loading.set(false);
    }
  }

  setTab(tab: AdminTab): void {
    this.activeTab.set(tab);
    this.showProductForm.set(false); this.showBannerForm.set(false); this.showCategoryForm.set(false);
  }

  private async afterWrite(message: string): Promise<void> {
    this.notice.show(message);
    await Promise.all([this.refresh(), this.storefront.loadCatalogue()]);   // keep the public storefront in sync
  }

  private fail(error: unknown, fallback: string): void {
    console.error(fallback, error);
    this.notice.show(errorMessage(error, fallback));
  }

  // ---- Products -------------------------------------------------------------
  private blankProduct(): ProductDraft {
    return {
      name: '', categoryId: '', price: null, compareAt: null, stock: 10, sku: '', finish: 'Gold tone', material: 'Premium alloy',
      colorsText: 'Gold', description: '', badge: '', active: true, featured: false, isNew: false
    };
  }

  openNewProduct(): void {
    Object.assign(this.productDraft, this.blankProduct(), { categoryId: this.categories()[0]?.id ?? '' });
    this.draftImagePaths.set([]);
    this.editingProductId.set(null);
    this.showProductForm.set(true);
  }

  editProduct(product: Product): void {
    Object.assign(this.productDraft, {
      name: product.name, categoryId: product.categoryId ?? '', price: product.price, compareAt: product.compareAt || null,
      stock: product.stock, sku: product.sku, finish: product.finish, material: product.material,
      colorsText: product.colors.join(', '), description: product.description, badge: product.badge ?? '',
      active: product.active, featured: product.featured, isNew: product.isNew
    } satisfies ProductDraft);
    this.draftImagePaths.set([...product.imagePaths]);
    this.editingProductId.set(product.id);
    this.showProductForm.set(true);
  }

  async onProductPhotos(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    await this.uploadInto(files, 'products', path => this.draftImagePaths.update(list => [...list, path]));
  }

  addImageUrl(): void {
    const url = this.imageUrlInput.trim();
    if (!/^https:\/\//i.test(url)) { this.notice.show('Paste a full https:// image link.'); return; }
    this.draftImagePaths.update(list => [...list, url]);
    this.imageUrlInput = '';
  }

  makeMainImage(index: number): void {
    this.draftImagePaths.update(list => [list[index], ...list.filter((_, i) => i !== index)]);
  }

  removeImage(index: number): void { this.draftImagePaths.update(list => list.filter((_, i) => i !== index)); }

  async saveProduct(): Promise<void> {
    const d = this.productDraft;
    const price = Number(d.price);
    const compareAt = Number(d.compareAt || 0);
    if (!d.name.trim() || !(price > 0)) { this.notice.show('Add a product name and a valid price.'); return; }
    if (compareAt && compareAt < price) { this.notice.show('The MRP (compare-at price) cannot be lower than the selling price.'); return; }
    if (!this.draftImagePaths().length) { this.notice.show('Add at least one product photo.'); return; }
    if (!Number.isInteger(Number(d.stock)) || Number(d.stock) < 0) { this.notice.show('Stock must be a whole number, 0 or more.'); return; }
    this.saving.set(true);
    try {
      await this.supabase.adminSaveProduct({
        name: d.name.trim(), slug: slugify(d.name) || 'product', sku: d.sku.trim() || null, categoryId: d.categoryId || null,
        description: d.description.trim(), pricePaise: toPaise(price), compareAtPaise: compareAt ? toPaise(compareAt) : null,
        material: d.material.trim(), finish: d.finish.trim(),
        colors: d.colorsText.split(',').map(color => color.trim()).filter(Boolean),
        stock: Number(d.stock), badge: d.badge.trim() || null, active: d.active, featured: d.featured, isNew: d.isNew,
        imagePaths: this.draftImagePaths()
      }, this.editingProductId() ?? undefined);
      const wasEditing = !!this.editingProductId();
      this.showProductForm.set(false);
      await this.afterWrite(wasEditing ? 'Product updated' : 'Product added');
    } catch (error) {
      this.fail(error, 'Could not save the product.');
    } finally {
      this.saving.set(false);
    }
  }

  async deleteProduct(product: Product): Promise<void> {
    if (!confirm(`Delete “${product.name}”? Past orders keep their record. (To just hide it, untick Active instead.)`)) return;
    try {
      await this.supabase.adminDeleteProduct(product.id);
      await this.afterWrite('Product deleted');
    } catch (error) {
      this.fail(error, 'Could not delete the product.');
    }
  }

  async toggleActive(product: Product): Promise<void> {
    try {
      await this.supabase.adminSaveProduct({
        name: product.name, sku: product.sku || null, categoryId: product.categoryId, description: product.description,
        pricePaise: toPaise(product.price), compareAtPaise: product.compareAt ? toPaise(product.compareAt) : null,
        material: product.material, finish: product.finish, colors: product.colors, stock: product.stock,
        badge: product.badge ?? null, active: !product.active, featured: product.featured, isNew: product.isNew,
        imagePaths: product.imagePaths
      }, product.id);
      await this.afterWrite(product.active ? 'Product hidden from the store' : 'Product is live again');
    } catch (error) {
      this.fail(error, 'Could not update the product.');
    }
  }

  // ---- Categories -----------------------------------------------------------
  openNewCategory(): void {
    Object.assign(this.categoryDraft, { name: '', subtitle: '', sortOrder: this.categories().length, active: true });
    this.categoryImagePath.set(''); this.editingCategoryId.set(null); this.editingCategorySlug = '';
    this.showCategoryForm.set(true);
  }

  editCategory(category: Category): void {
    Object.assign(this.categoryDraft, { name: category.name, subtitle: category.subtitle, sortOrder: category.sortOrder, active: category.active });
    this.categoryImagePath.set(category.imagePath); this.editingCategoryId.set(category.id); this.editingCategorySlug = category.slug;
    this.showCategoryForm.set(true);
  }

  async onCategoryPhoto(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []).slice(0, 1);
    input.value = '';
    await this.uploadInto(files, 'categories', path => this.categoryImagePath.set(path));
  }

  async saveCategory(): Promise<void> {
    const d = this.categoryDraft;
    if (!d.name.trim() || !this.categoryImagePath()) { this.notice.show('Add a category name and image.'); return; }
    this.saving.set(true);
    try {
      await this.supabase.adminSaveCategory({
        name: d.name.trim(), slug: this.editingCategorySlug || slugify(d.name), subtitle: d.subtitle.trim(),
        imagePath: this.categoryImagePath(), sortOrder: Number(d.sortOrder) || 0, active: d.active
      }, this.editingCategoryId() ?? undefined);
      this.showCategoryForm.set(false);
      await this.afterWrite('Category saved');
    } catch (error) {
      this.fail(error, 'Could not save the category (is the name already used?).');
    } finally {
      this.saving.set(false);
    }
  }

  async deleteCategory(category: Category): Promise<void> {
    if (!confirm(`Delete category “${category.name}”? Its products stay in the store, just without a category.`)) return;
    try {
      await this.supabase.adminDeleteCategory(category.id);
      await this.afterWrite('Category removed');
    } catch (error) {
      this.fail(error, 'Could not delete the category.');
    }
  }

  // ---- Banners --------------------------------------------------------------
  openNewBanner(): void {
    Object.assign(this.bannerDraft, { title: '', subtitle: '', link: '/collections/all', sortOrder: this.banners().length, active: true });
    this.bannerImagePath.set(''); this.editingBannerId.set(null);
    this.showBannerForm.set(true);
  }

  editBanner(banner: PromoBanner): void {
    Object.assign(this.bannerDraft, { title: banner.title, subtitle: banner.subtitle, link: banner.link, sortOrder: banner.sortOrder, active: banner.active });
    this.bannerImagePath.set(banner.imagePath); this.editingBannerId.set(banner.id);
    this.showBannerForm.set(true);
  }

  async onBannerPhoto(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []).slice(0, 1);
    input.value = '';
    await this.uploadInto(files, 'banners', path => this.bannerImagePath.set(path));
  }

  async saveBanner(): Promise<void> {
    const d = this.bannerDraft;
    if (!d.title.trim() || !this.bannerImagePath()) { this.notice.show('Add a banner heading and image.'); return; }
    if (!d.link.startsWith('/')) { this.notice.show('The link should start with “/”, e.g. /collections/new-arrivals'); return; }
    this.saving.set(true);
    try {
      await this.supabase.adminSaveBanner({
        title: d.title.trim(), subtitle: d.subtitle.trim(), imagePath: this.bannerImagePath(),
        link: d.link.trim(), sortOrder: Number(d.sortOrder) || 0, active: d.active
      }, this.editingBannerId() ?? undefined);
      this.showBannerForm.set(false);
      await this.afterWrite('Banner saved');
    } catch (error) {
      this.fail(error, 'Could not save the banner.');
    } finally {
      this.saving.set(false);
    }
  }

  async deleteBanner(banner: PromoBanner): Promise<void> {
    if (!confirm(`Delete banner “${banner.title}”?`)) return;
    try {
      await this.supabase.adminDeleteBanner(banner.id);
      await this.afterWrite('Banner removed');
    } catch (error) {
      this.fail(error, 'Could not delete the banner.');
    }
  }

  // ---- Orders ---------------------------------------------------------------
  toggleOrder(id: string): void { this.expandedOrder.update(current => current === id ? null : id); }

  async updateStatus(order: StoreOrder, status: string): Promise<void> {
    if (status === order.status) return;
    if (['cancelled', 'refunded'].includes(status) && !confirm(`Mark ${order.orderNumber} as ${status}? This cannot be undone${status === 'cancelled' ? ' and the items go back into stock' : ''}.`)) {
      await this.refresh(); return;
    }
    try {
      await this.supabase.adminSetOrderStatus(order.id, status as OrderStatus);
      await this.afterWrite('Order status updated');
    } catch (error) {
      this.fail(error, 'Could not update the order.');
      await this.refresh();
    }
  }

  // ---- Uploads --------------------------------------------------------------
  private async uploadInto(files: File[], folder: 'products' | 'categories' | 'banners', onUploaded: (path: string) => void): Promise<void> {
    if (!files.length) return;
    this.uploading.set(true);
    try {
      for (const file of files) {
        const { path } = await this.supabase.uploadStoreImage(file, folder);
        onUploaded(path);
      }
    } catch (error) {
      this.fail(error, 'Image upload failed.');
    } finally {
      this.uploading.set(false);
    }
  }

  protected readonly mediaUrl = mediaUrl;
}
