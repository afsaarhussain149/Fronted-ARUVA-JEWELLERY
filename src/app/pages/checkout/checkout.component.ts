import { CommonModule } from '@angular/common';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { NotificationService } from '../../core/notification.service';
import { StoreService } from '../../core/store.service';
import { SupabaseService } from '../../core/supabase/supabase.service';
import { errorMessage } from '../../core/mappers';
import { PlacedOrder } from '../../models/store.models';

@Component({
  selector: 'app-checkout',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './checkout.component.html'
})
export class CheckoutComponent {
  readonly store = inject(StoreService);
  readonly supabase = inject(SupabaseService);
  private readonly notice = inject(NotificationService);

  name = '';
  phone = '';
  address = '';
  address2 = '';
  city = '';
  state = '';
  pincode = '';
  note = '';
  couponInput = '';
  readonly coupon = signal<{ code: string; discount: number } | null>(null);
  readonly confirmation = signal<PlacedOrder | null>(null);
  readonly busy = signal(false);
  readonly couponBusy = signal(false);
  readonly errorText = signal('');
  private prefilled = false;

  /** What (if anything) stops the shopper from ordering right now. */
  readonly gate = computed<'signin' | 'email' | 'phone' | null>(() => {
    if (!this.supabase.user()) return 'signin';
    if (!this.supabase.emailVerified()) return 'email';
    if (this.store.settings().requirePhoneVerification && !this.supabase.phoneVerified()) return 'phone';
    return null;
  });

  constructor() {
    effect(() => {
      const user = this.supabase.user();
      if (user && !this.prefilled) {
        this.prefilled = true;
        untracked(() => void this.prefill());
      }
    });
  }

  get discount(): number { return Math.min(this.coupon()?.discount ?? 0, this.store.cartSubtotal()); }
  get shipping(): number { return this.store.shippingFor(Math.max(0, this.store.cartSubtotal() - this.discount)); }
  get total(): number { return Math.max(0, this.store.cartSubtotal() - this.discount + this.shipping); }

  private async prefill(): Promise<void> {
    const profile = this.supabase.profile();
    this.name = this.name || profile?.fullName || '';
    const verifiedPhone = (this.supabase.user()?.phone ?? '').replace(/\D/g, '');
    this.phone = this.phone || (verifiedPhone.length >= 10 ? verifiedPhone.slice(-10) : '');
    try {
      const saved = await this.supabase.fetchDefaultAddress();
      if (saved) {
        this.name = saved.recipient_name || this.name;
        this.phone = saved.phone || this.phone;
        this.address = saved.line1; this.address2 = saved.line2 ?? '';
        this.city = saved.city; this.state = saved.state; this.pincode = saved.postal_code;
      }
    } catch { /* prefill is a convenience only */ }
  }

  async applyCoupon(): Promise<void> {
    const code = this.couponInput.trim();
    if (!code) { this.notice.show('Enter a discount code first.'); return; }
    this.couponBusy.set(true);
    try {
      const result = await this.store.previewCoupon(code);
      this.coupon.set(result);
      this.notice.show(`${result.code} applied — you save ₹${result.discount.toLocaleString('en-IN')}`);
    } catch (error) {
      this.coupon.set(null);
      this.notice.show(errorMessage(error, 'That code is not valid.'));
    } finally {
      this.couponBusy.set(false);
    }
  }

  async placeOrder(): Promise<void> {
    this.errorText.set('');
    if (this.gate()) { this.errorText.set('Please finish signing in and verifying your account to place your order.'); return; }
    if (!this.store.cartItems().length) { this.notice.show('Your bag is empty. Add a piece before checkout.'); return; }
    const phone = this.phone.replace(/\D/g, '');
    if (!this.name.trim() || !this.address.trim() || !this.city.trim() || !this.state.trim()) {
      this.errorText.set('Please complete all delivery details.'); return;
    }
    if (!/^[6-9][0-9]{9}$/.test(phone)) { this.errorText.set('Enter a valid 10-digit mobile number.'); return; }
    if (!/^[0-9]{6}$/.test(this.pincode.trim())) { this.errorText.set('Enter a valid 6-digit PIN code.'); return; }

    this.busy.set(true);
    try {
      const order = await this.store.placeOrder({
        recipient_name: this.name.trim(), phone, line1: this.address.trim(), line2: this.address2.trim(),
        city: this.city.trim(), state: this.state.trim(), postal_code: this.pincode.trim()
      }, this.coupon()?.code ?? null, this.note.trim() || undefined);
      this.confirmation.set(order);
      window.scrollTo({ top: 0 });
    } catch (error) {
      console.error('Order failed:', error);
      this.errorText.set(errorMessage(error, 'We could not place your order. Please try again.'));
      void this.store.loadCatalogue();
    } finally {
      this.busy.set(false);
    }
  }
}
