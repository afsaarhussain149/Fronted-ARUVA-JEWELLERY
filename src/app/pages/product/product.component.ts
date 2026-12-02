import { CommonModule } from '@angular/common';
import { Component, computed, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { NotificationService } from '../../core/notification.service';
import { StoreService } from '../../core/store.service';
import { ProductCardComponent } from '../../shared/product-card.component';
import { Product } from '../../models/store.models';

@Component({
  selector: 'app-product',
  standalone: true,
  imports: [CommonModule, RouterLink, ProductCardComponent],
  templateUrl: './product.component.html'
})
export class ProductComponent {
  readonly slug = signal('');
  readonly product = computed<Product | undefined>(() => this.store.findProduct(this.slug()));
  readonly selectedImage = signal(0);
  readonly quantity = signal(1);
  readonly selectedColor = signal('');
  readonly openAccordion = signal('description');
  readonly maxQuantity = computed(() => { const p = this.product(); return p ? Math.max(1, this.store.maxQuantity(p)) : 1; });
  readonly relatedProducts = computed(() => {
    const current = this.product();
    return current ? this.store.products().filter(item => item.categoryId === current.categoryId && item.id !== current.id).slice(0, 4) : [];
  });
  readonly discount = computed(() => {
    const p = this.product();
    return p && p.compareAt > p.price ? Math.round((1 - p.price / p.compareAt) * 100) : 0;
  });
  readonly shippingNote = computed(() => {
    const s = this.store.settings();
    return `Free shipping on orders above ₹${s.freeShippingThreshold.toLocaleString('en-IN')}; otherwise a flat ₹${s.shippingFee} applies. Orders are carefully packed and currently ship as Cash on Delivery.`;
  });

  constructor(private route: ActivatedRoute, public store: StoreService, private notice: NotificationService) {
    this.route.paramMap.subscribe(params => {
      this.slug.set(params.get('slug') || '');
      this.selectedImage.set(0);
      this.quantity.set(1);
      this.selectedColor.set(this.product()?.colors[0] || '');
    });
  }

  decrease(): void { this.quantity.update(q => (q > 1 ? q - 1 : 1)); }
  increase(): void { this.quantity.update(q => (q < this.maxQuantity() ? q + 1 : q)); }

  addToCart(): void {
    const product = this.product();
    if (!product) return;
    const added = this.store.addToCart(product.id, this.quantity());
    this.notice.show(added ? `${added} × ${product.name} added to your bag` : 'Sorry, you already have all available pieces in your bag.');
  }

  toggleWishlist(): void {
    const product = this.product();
    if (!product) return;
    const wasSaved = this.store.isWishlisted(product.id);
    this.store.toggleWishlist(product.id);
    this.notice.show(wasSaved ? 'Removed from your wishlist' : 'Saved to your wishlist');
  }
}
