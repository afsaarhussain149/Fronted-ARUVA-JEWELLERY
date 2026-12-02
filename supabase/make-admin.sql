-- Make YOUR login an ARUVA store admin.
-- 1) Sign up on the website (/account) with the email you want to use and confirm the email link.
-- 2) Put that same email below, then run this in Supabase -> SQL Editor.
insert into public.admin_users(user_id)
select id from auth.users where lower(email) = lower('PUT-YOUR-EMAIL-HERE@example.com')
on conflict do nothing;

-- Check: this should return one row.
select u.email, a.created_at from public.admin_users a join auth.users u on u.id = a.user_id;
