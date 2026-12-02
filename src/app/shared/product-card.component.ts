import { CommonModule } from '@angular/common';
import { Component, Input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NotificationService } from '../core/notification.service';
import { StoreService } from '../core/store.service';
import { Product } from '../models/store.models';

@Component({
  selector: 'app-product-card',
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `
    <article class="product-card group">
      <div class="product-image-wrap">
        <a [routerLink]="['/products', product.slug]" class="product-image-link">
          <img [src]="product.image" [alt]="product.name" loading="lazy" />
        </a>
        @if (!product.inStock) { <span class="product-badge sold-out-badge">Sold out</span> }
        @else if (product.badge) { <span class="product-badge" [class.new-badge]="product.badge === 'New Arrival'">{{ product.badge }}</span> }
        <button class="wishlist-btn" type="button" [class.is-active]="store.isWishlisted(product.id)" (click)="toggleWishlist()" [attr.aria-label]="store.isWishlisted(product.id) ? 'Remove from wishlist' : 'Add to wishlist'">
          <svg viewBox="0 0 24 24"><path d="M20.5 8.5c0 5.1-8.5 11-8.5 11s-8.5-5.9-8.5-11a4.5 4.5 0 0 1 8.5-1.9 4.5 4.5 0 0 1 8.5 1.9Z"/></svg>
        </button>
        @if (product.inStock) { <button class="quick-add" type="button" (click)="addToCart()"><span>＋</span> Quick add</button> }
      </div>
      <div class="product-card-info">
        <a [routerLink]="['/products', product.slug]" class="product-name">{{ product.name }}</a>
        <div class="price-row"><span class="product-price">₹{{ product.price | number }}</span>@if (discount) {<del>₹{{ product.compareAt | number }}</del><span class="discount-pill">{{ discount }}% OFF</span>}</div>
        @if (product.inStock && product.stock <= 5) { <p class="low-stock">Only {{ product.stock }} left</p> }
        <button class="card-add-button" type="button" [disabled]="!product.inStock" (click)="addToCart()"><span>♧</span> {{ product.inStock ? 'Add to Cart' : 'Sold out' }}</button>
      </div>
    </article>
  `
})
export class ProductCardComponent {
  @Input({ required: true }) product!: Product;
  constructor(public store: StoreService, private notice: NotificationService) {}
  get discount(): number { return this.product.compareAt > this.product.price ? Math.round((1 - this.product.price / this.product.compareAt) * 100) : 0; }
  addToCart(): void {
    const added = this.store.addToCart(this.product.id);
    this.notice.show(added ? `${this.product.name} added to your bag` : 'Sorry, you already have all available pieces in your bag.');
  }
  toggleWishlist(): void {
    const alreadySaved = this.store.isWishlisted(this.product.id);
    this.store.toggleWishlist(this.product.id);
    this.notice.show(alreadySaved ? 'Removed from your wishlist' : 'Saved to your wishlist');
  }
}
