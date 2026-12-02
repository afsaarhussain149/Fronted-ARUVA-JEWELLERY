import { CommonModule } from '@angular/common';
import { Component, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { NotificationService } from '../../core/notification.service';
import { SupabaseService } from '../../core/supabase/supabase.service';
import { StoreService } from '../../core/store.service';
import { errorMessage, isValidE164, normalizePhone } from '../../core/mappers';
import { StoreOrder } from '../../models/store.models';

type AccountMode = 'signin' | 'signup' | 'forgot';

@Component({
  selector: 'app-account',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './account.component.html'
})
export class AccountComponent {
  readonly supabase = inject(SupabaseService);
  readonly store = inject(StoreService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly notice = inject(NotificationService);

  email = '';
  password = '';
  fullName = '';
  newPassword = '';
  phoneInput = '';
  otp = '';
  readonly mode = signal<AccountMode>('signin');
  readonly busy = signal(false);
  readonly message = signal('');
  readonly errorMessage = signal('');
  readonly needsConfirmation = signal(false);
  readonly otpSentTo = signal('');
  readonly orders = signal<StoreOrder[]>([]);
  readonly ordersLoaded = signal(false);
  readonly ordersError = signal('');
  private ordersFor: string | null = null;

  constructor() {
    effect(() => {
      const user = this.supabase.user();
      untracked(() => {
        if (user && this.ordersFor !== user.id) { this.ordersFor = user.id; void this.loadOrders(); }
        if (!user) { this.ordersFor = null; this.orders.set([]); this.ordersLoaded.set(false); }
      });
    });
  }

  /** Only allow same-site relative redirects (prevents open-redirect tricks). */
  private get redirectTarget(): string | null {
    const target = this.route.snapshot.queryParamMap.get('redirect');
    return target && target.startsWith('/') && !target.startsWith('//') ? target : null;
  }

  setMode(mode: AccountMode): void {
    this.mode.set(mode);
    this.message.set('');
    this.errorMessage.set('');
    this.needsConfirmation.set(false);
  }

  async submit(): Promise<void> {
    this.message.set('');
    this.errorMessage.set('');
    this.needsConfirmation.set(false);

    if (!this.supabase.enabled) {
      this.errorMessage.set('The store is not connected yet: the Supabase publishable key is missing in src/environments/environment.ts.');
      return;
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(this.email.trim())) { this.errorMessage.set('Please enter a valid email address.'); return; }
    if (this.mode() !== 'forgot' && this.password.length < 6) { this.errorMessage.set('Password must contain at least 6 characters.'); return; }
    if (this.mode() === 'signup' && !this.fullName.trim()) { this.errorMessage.set('Please enter your full name.'); return; }

    this.busy.set(true);
    try {
      if (this.mode() === 'signup') {
        const result = await this.supabase.signUpWithEmail(this.email, this.password, this.fullName);
        if (!result.session) {
          this.message.set('Account created. We have emailed you a confirmation link — please open it, then sign in.');
          this.needsConfirmation.set(true);
        } else {
          this.message.set('Your account has been created successfully.');
        }
      } else if (this.mode() === 'forgot') {
        await this.supabase.sendPasswordReset(this.email);
        this.message.set('If that email has an account, a password-reset link is on its way.');
      } else {
        await this.supabase.signIn(this.email, this.password);
        this.password = '';
        this.notice.show('Signed in successfully.');
        await this.router.navigateByUrl(this.redirectTarget ?? (this.supabase.isAdmin() ? '/admin' : '/account'));
      }
    } catch (error: unknown) {
      console.error('Account request failed:', error);
      const message = errorMessage(error, 'Unknown authentication error.');
      if (/email not confirmed/i.test(message)) {
        this.needsConfirmation.set(true);
        this.errorMessage.set('Please confirm your email first — open the link we sent you.');
      } else if (/invalid login credentials/i.test(message)) {
        this.errorMessage.set('That email and password do not match.');
      } else {
        this.errorMessage.set(message);
      }
    } finally {
      this.busy.set(false);
    }
  }

  async resendConfirmation(): Promise<void> {
    try {
      await this.supabase.resendConfirmation(this.email);
      this.message.set('Confirmation email sent again. Please check your inbox (and spam folder).');
    } catch (error) {
      this.errorMessage.set(errorMessage(error));
    }
  }

  async saveNewPassword(): Promise<void> {
    this.errorMessage.set('');
    if (this.newPassword.length < 6) { this.errorMessage.set('Password must contain at least 6 characters.'); return; }
    this.busy.set(true);
    try {
      await this.supabase.setNewPassword(this.newPassword);
      this.newPassword = '';
      this.notice.show('Your password has been updated.');
    } catch (error) {
      this.errorMessage.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }

  async sendOtp(): Promise<void> {
    this.errorMessage.set(''); this.message.set('');
    const phone = normalizePhone(this.phoneInput);
    if (!isValidE164(phone)) { this.errorMessage.set('Enter a valid mobile number, e.g. 9876543210.'); return; }
    this.busy.set(true);
    try {
      await this.supabase.sendPhoneVerification(phone);
      this.otpSentTo.set(phone);
      this.message.set(`We sent a 6-digit code to ${phone}.`);
    } catch (error) {
      const text = errorMessage(error);
      this.errorMessage.set(/provider|sms|twilio/i.test(text)
        ? 'SMS verification is not switched on for this store yet. (Store owner: enable a phone/SMS provider in Supabase → Authentication.)'
        : text);
    } finally {
      this.busy.set(false);
    }
  }

  async verifyOtp(): Promise<void> {
    this.errorMessage.set(''); this.message.set('');
    if (!/^[0-9]{6}$/.test(this.otp.trim())) { this.errorMessage.set('Enter the 6-digit code from the SMS.'); return; }
    this.busy.set(true);
    try {
      await this.supabase.verifyPhoneOtp(this.otpSentTo(), this.otp);
      this.otp = ''; this.otpSentTo.set('');
      this.notice.show('Mobile number verified.');
      const target = this.redirectTarget;
      if (target) await this.router.navigateByUrl(target);
    } catch (error) {
      this.errorMessage.set(errorMessage(error, 'That code is not correct or has expired.'));
    } finally {
      this.busy.set(false);
    }
  }

  async loadOrders(): Promise<void> {
    this.ordersError.set('');
    try {
      this.orders.set(await this.supabase.listMyOrders());
    } catch (error) {
      this.ordersError.set(errorMessage(error, 'We could not load your orders.'));
    } finally {
      this.ordersLoaded.set(true);
    }
  }

  async signOut(): Promise<void> {
    try {
      await this.supabase.signOut();
      this.notice.show('You have been signed out.');
      await this.router.navigateByUrl('/');
    } catch (error) {
      this.notice.show(errorMessage(error));
    }
  }
}
