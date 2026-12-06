import { CommonModule } from '@angular/common';
import { Component, OnDestroy, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { StoreService } from '../../core/store.service';
import { ProductCardComponent } from '../../shared/product-card.component';
import { VideoShowcaseComponent } from '../../shared/video-showcase.component';
import { LookCarouselComponent } from '../../shared/look-carousel.component';

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [CommonModule, RouterLink, ProductCardComponent, VideoShowcaseComponent, LookCarouselComponent],
  templateUrl: './home.component.html'
})
export class HomeComponent implements OnDestroy {
  get categories() { return this.store.categories(); }
  get freeShippingText(): string { return `₹${this.store.settings().freeShippingThreshold.toLocaleString('en-IN')}`; }
  readonly activeSlide = signal(0);
  get slides() { return this.store.banners(); }
  get activeIndex(): number { return this.slides.length ? this.activeSlide() % this.slides.length : 0; }
  private slideTimer: ReturnType<typeof setInterval>;

  constructor(public store: StoreService) {
    this.slideTimer = setInterval(() => this.nextSlide(), 5600);
  }

  ngOnDestroy(): void { clearInterval(this.slideTimer); }
  nextSlide(): void { const count = this.slides.length; if (count) this.activeSlide.update(index => (index + 1) % count); }
  previousSlide(): void { const count = this.slides.length; if (count) this.activeSlide.update(index => (index - 1 + count) % count); }
  goToSlide(index: number): void { this.activeSlide.set(index); }
  get bestsellers() { return this.store.products().filter(product => product.featured).slice(0, 4); }
  get newArrivals() { return this.store.products().filter(product => product.isNew).slice(0, 4); }
}
