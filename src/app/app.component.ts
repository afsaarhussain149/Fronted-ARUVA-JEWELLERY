import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { NotificationService } from './core/notification.service';
import { StoreService } from './core/store.service';
import { SupabaseService } from './core/supabase/supabase.service';
import { errorMessage } from './core/mappers';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, RouterLinkActive, RouterOutlet],
  templateUrl: './app.component.html'
})
export class AppComponent {
  readonly store = inject(StoreService);
  readonly supabase = inject(SupabaseService);
  readonly notice = inject(NotificationService);
  private readonly router = inject(Router);

  get categories() { return this.store.categories(); }
  readonly searchText = signal('');
  readonly mobileMenuOpen = signal(false);
  readonly showSearch = signal(false);
  readonly searchResults = computed(() => {
    const query = this.searchText().trim().toLowerCase();
    return query ? this.store.products().filter(product => `${product.name} ${product.category}`.toLowerCase().includes(query)).slice(0, 5) : [];
  });
  readonly accountLabel = computed(() => this.supabase.user() ? (this.supabase.displayName().split(' ')[0] || 'Account') : 'Login');
  readonly freeShippingText = computed(() => `₹${this.store.settings().freeShippingThreshold.toLocaleString('en-IN')}`);
  readonly supportPhone = computed(() => {
    const digits = this.store.settings().supportPhone.replace(/\D/g, '');
    return digits.length === 10 ? `${digits.slice(0, 5)} ${digits.slice(5)}` : this.store.settings().supportPhone;
  });
  readonly supportWhatsapp = computed(() => {
    const digits = this.store.settings().supportPhone.replace(/\D/g, '');
    return digits.length === 10 ? `https://wa.me/91${digits}` : 'https://wa.me/';
  });

  readonly whatsappChatLink = computed(() =>
    `${this.supportWhatsapp()}?text=${encodeURIComponent("Hi! I'm interested in your products.")}`);
  readonly year = new Date().getFullYear();

  search(): void {
    const query = this.searchText().trim();
    if (!query) return;
    this.showSearch.set(false);
    this.mobileMenuOpen.set(false);
    this.router.navigate(['/collections/all'], { queryParams: { q: query } });
  }

  openSearchResult(slug: string): void {
    this.showSearch.set(false);
    this.searchText.set('');
    this.router.navigate(['/products', slug]);
  }

  closeMobileMenu(): void { this.mobileMenuOpen.set(false); }

  async subscribe(input: HTMLInputElement): Promise<void> {
    const email = input.value.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      this.notice.show('Please enter a valid email address.');
      return;
    }
    try {
      await this.store.subscribe(email);
      input.value = '';
      this.notice.show('Thank you! You are on the ARUVA list.');
    } catch (error) {
      this.notice.show(errorMessage(error, 'Could not subscribe right now. Please try again.'));
    }
  }
}
