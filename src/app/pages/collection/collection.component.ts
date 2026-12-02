import { CommonModule } from '@angular/common';
import { Component, computed, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { ProductCardComponent } from '../../shared/product-card.component';
import { StoreService } from '../../core/store.service';
import { Product } from '../../models/store.models';

@Component({
  selector: 'app-collection',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, ProductCardComponent],
  templateUrl: './collection.component.html'
})
export class CollectionComponent {
  readonly slug = signal('all');
  readonly query = signal('');
  readonly sortBy = signal('featured');
  /** null = no budget limit. (A fixed default ceiling used to hide expensive pieces.) */
  readonly maxPriceChoice = signal<number | null>(null);
  readonly selectedColors = signal<string[]>([]);
  readonly inStockOnly = signal(false);
  readonly filtersOpen = signal(false);
  get categories() { return this.store.categories(); }

  readonly priceCeiling = computed(() => {
    const highest = Math.max(0, ...this.store.products().map(product => product.price));
    return Math.max(500, Math.ceil(highest / 100) * 100);
  });
  readonly maxPrice = computed(() => Math.min(this.maxPriceChoice() ?? this.priceCeiling(), this.priceCeiling()));
  readonly availableColors = computed(() => [...new Set(this.store.products().flatMap(product => product.colors))].sort());

  readonly filteredProducts = computed(() => {
    const key = this.slug();
    const q = this.query().toLowerCase().trim();
    let list = this.store.products().filter(product => {
      const special = key === 'all' || key === 'sale' || key === 'bestsellers' || key === 'new-arrivals';
      const byCollection = special ? true : product.categorySlug === key;
      const bySpecial = key === 'bestsellers' ? product.featured : key === 'new-arrivals' ? product.isNew : key === 'sale' ? product.compareAt > product.price : true;
      const byQuery = !q || `${product.name} ${product.category} ${product.description}`.toLowerCase().includes(q);
      const byPrice = product.price <= this.maxPrice();
      const byStock = !this.inStockOnly() || product.inStock;
      const byColor = !this.selectedColors().length || this.selectedColors().some(color => product.colors.includes(color));
      return byCollection && bySpecial && byQuery && byPrice && byStock && byColor;
    });
    if (this.sortBy() === 'price-low') list = [...list].sort((a, b) => a.price - b.price);
    if (this.sortBy() === 'price-high') list = [...list].sort((a, b) => b.price - a.price);
    if (this.sortBy() === 'newest') list = [...list].sort((a, b) => Number(b.isNew) - Number(a.isNew));
    return list;
  });

  constructor(public store: StoreService, route: ActivatedRoute) {
    route.paramMap.subscribe(params => this.slug.set(params.get('slug') || 'all'));
    route.queryParamMap.subscribe(params => this.query.set(params.get('q') || ''));
  }

  get title(): string {
    const key = this.slug();
    if (key === 'all') return 'Shop All Jewellery';
    if (key === 'bestsellers') return 'Bestsellers';
    if (key === 'new-arrivals') return 'New Arrivals';
    if (key === 'sale') return 'The ARUVA Sale';
    return this.store.categories().find(item => item.slug === key)?.name || 'Shop Jewellery';
  }

  get description(): string {
    if (this.slug() === 'bestsellers') return 'The pieces you love, collected in one place.';
    if (this.slug() === 'new-arrivals') return 'Fresh designs and lovely new details to discover.';
    if (this.slug() === 'all') return 'Explore the ARUVA collection and find your next favourite.';
    return `Discover ${this.title.toLowerCase()} made for your moments.`;
  }

  clearFilters(): void {
    this.maxPriceChoice.set(null);
    this.selectedColors.set([]);
    this.inStockOnly.set(false);
    this.sortBy.set('featured');
  }

  toggleColor(color: string): void {
    this.selectedColors.update(colors => colors.includes(color) ? colors.filter(item => item !== color) : [...colors, color]);
  }

  trackByProduct(_index: number, product: Product): string { return product.id; }
}
