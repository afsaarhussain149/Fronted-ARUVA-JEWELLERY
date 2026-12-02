# ARUVA JEWELLERS – Storefront (Angular 21 + Supabase)

Supabase project: `https://vonjktwnljmjekzkdsju.supabase.co`

## Setup (ek baar)

1. **Publishable key paste karo** – `src/environments/environment.ts` me `supabaseAnonKey` me
   Supabase → Project Settings → API Keys → *Publishable key* (`sb_publishable_...`) daalo.
   ❌ Secret key (`sb_secret_...`) kabhi yahan mat daalo.
2. **Database banao** – Supabase → SQL Editor me ye files order me run karo:
   1. `supabase/migrations/202612010001_aruva_store.sql`  (tables, security, orders, storage)
   2. `supabase/seed.sql`  (sample categories/products)
3. **Admin banao** – site par Account → Create account, email confirm karo. Phir `supabase/make-admin.sql`
   me apna email daal ke SQL Editor me run karo. Uske baad footer me *Admin* link dikhega (`/admin`).
4. **Auth → URL Configuration** – Site URL aur Redirect URLs me `http://localhost:4200` aur apna live domain add karo.
5. **Email** – free built-in email bahut kam limit ka hai; Auth → SMTP me apna SMTP lagao.
6. **Phone OTP** – Auth → Providers → Phone me SMS provider (Twilio etc.) lagao. Testing ke liye band karna ho to:
   ```sql
   update site_settings set value = value || '{"require_phone_verification": false}' where key = 'store';
   ```
7. Dashboard "Unhealthy" dikhe to Project Settings → General → Restart project.
8. Stock photos (Unsplash) ki jagah Admin → Products se apni photos upload karo.

## Run

```
npm install
npm start          # http://localhost:4200
npm run build      # production build -> dist/
```
Node 20.19+ / 22.12+ chahiye.

## Kya kya hai
- Products, categories, banners, settings Supabase se live.
- Cart browser me; wishlist login ke baad account me sync.
- Checkout: COD, server-side price/stock/coupon check (`place_order`), phone+email verification required (setting se).
- Coupon `ARUVA10` (10%, max ₹250).
- Admin: products (images upload), categories, banners, orders status, low-stock.
- Sab security rules (RLS) database me hain; browser me sirf publishable key.
