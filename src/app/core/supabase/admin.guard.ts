import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { SupabaseService } from './supabase.service';

/**
 * Client-side convenience only. The real protection is Row Level Security in the database:
 * a non-admin who somehow opens /admin still cannot read or change anything.
 */
export const adminGuard: CanActivateFn = async () => {
  const supabase = inject(SupabaseService);
  const router = inject(Router);
  await supabase.whenReady();
  if (supabase.enabled && supabase.user() && supabase.isAdmin()) return true;
  return router.createUrlTree(['/account'], { queryParams: { redirect: '/admin' } });
};
