-- ARUVA JEWELLERS starter catalogue. Safe to run more than once (existing slugs are left untouched).
-- Run AFTER supabase/migrations/202612010001_aruva_store.sql.
-- Images point at stock photos; replace them with your own from Store Admin -> Products. Stock is set to 25 each so test orders work.

insert into public.categories(name, slug, subtitle, image_path, sort_order) values
('Earrings','earrings','The finishing touch','https://images.unsplash.com/photo-1535632066927-ab7c9ab60908?auto=format&fit=crop&w=420&q=85',0),
('Necklaces','necklaces','Made to be treasured','https://images.unsplash.com/photo-1599643478518-a784e5dc4c8f?auto=format&fit=crop&w=420&q=85',1),
('Rings','rings','A little extra sparkle','https://images.unsplash.com/photo-1605100804763-247f67b3557e?auto=format&fit=crop&w=420&q=85',2),
('Bracelets','bracelets','Everyday favourites','https://images.unsplash.com/photo-1611591437281-460bfbe1220a?auto=format&fit=crop&w=420&q=85',3),
('Bangles','bangles','Classic with a twist','https://images.unsplash.com/photo-1611652022419-a9419f74343d?auto=format&fit=crop&w=420&q=85',4),
('Pendants','pendants','Little keepsakes','https://images.unsplash.com/photo-1617038220319-276d3cfab638?auto=format&fit=crop&w=420&q=85',5),
('Combos','combos','Beautifully paired','https://images.unsplash.com/photo-1611085583191-a3b181a88401?auto=format&fit=crop&w=420&q=85',6),
('Gifts','gifts','A gift to remember','https://images.unsplash.com/photo-1512909006721-3d6018887383?auto=format&fit=crop&w=420&q=85',7)
on conflict (slug) do nothing;

insert into public.products(sku, slug, name, category_id, description, price_paise, compare_at_paise, material, finish, colors, stock_quantity, is_featured, is_new, badge)
select v.sku, v.slug, v.name, c.id, v.description, v.price*100, v.compare*100, v.material, v.finish, v.colors, 25, v.featured, v.is_new, v.badge
from (values
('ARU-001','floral-drop-earrings','Floral Drop Earrings','earrings','A graceful floral silhouette finished with delicate shimmer. Designed to bring a special touch to celebrations and everyday moments.',549,799,'Premium alloy','Gold tone with crystal detailing',array['Gold','Rose Gold']::text[],true,false,'Bestseller'),
('ARU-002','floral-diamond-necklace','Floral Diamond Necklace','necklaces','A statement floral necklace with luminous detailing and a beautifully balanced silhouette. An occasion-ready favourite.',1249,1899,'Premium alloy','Silver tone with crystal detailing',array['Silver','Gold']::text[],true,false,'Bestseller'),
('ARU-003','butterfly-stud-earrings','Butterfly Stud Earrings','earrings','Delicate butterfly-inspired studs with sparkling accents. An easy-to-style pair for brunches, gifting and festive dressing.',499,699,'Premium alloy','Silver tone',array['Silver']::text[],true,true,'New Arrival'),
('ARU-004','floral-statement-ring','Floral Statement Ring','rings','A floral centrepiece with a bright, polished finish. Add a graceful accent to your special occasion look.',399,599,'Premium alloy','Silver tone with purple crystal accents',array['Silver']::text[],true,true,'New Arrival'),
('ARU-005','classic-tennis-bracelet','Classic Tennis Bracelet','bracelets','A timeless bracelet with a delicate line of shimmer. Wear it solo or layer it with your favourite pieces.',699,999,'Premium alloy','Gold tone',array['Gold','Silver']::text[],true,false,null::text),
('ARU-006','celestial-pendant','Celestial Pendant','pendants','A delicate pendant inspired by the beauty of the night sky. A thoughtful choice for gifting or daily styling.',599,899,'Premium alloy','Silver tone',array['Silver']::text[],true,false,null::text),
('ARU-007','royal-bangle-pair','Royal Bangle Pair','bangles','A polished pair of bangles designed to complement festive and traditional outfits with a soft golden glow.',899,1299,'Premium alloy','Gold tone',array['Gold']::text[],false,true,null::text),
('ARU-008','celebration-jewellery-combo','Celebration Jewellery Combo','combos','A thoughtfully paired jewellery set for celebrations. A coordinated look, beautifully wrapped and ready to gift.',1599,2299,'Premium alloy','Gold tone with crystal detailing',array['Gold']::text[],true,false,'Great Value'),
('ARU-009','pearl-charm-hoops','Pearl Charm Hoops','earrings','Modern hoops with a soft pearl-inspired accent for an effortless, polished look.',649,899,'Premium alloy','Gold tone',array['Gold']::text[],false,true,null::text),
('ARU-010','everyday-layered-chain','Everyday Layered Chain','necklaces','A versatile layered chain that adds a subtle statement to both casual and dressy outfits.',799,1099,'Premium alloy','Gold tone',array['Gold']::text[],false,false,null::text),
('ARU-011','gift-of-sparkle-box','Gift of Sparkle Box','gifts','A considered jewellery gift, presented in a keepsake box. A lovely way to celebrate someone special.',1199,1599,'Curated jewellery set','Gift-ready packaging',array['Gold']::text[],false,false,null::text),
('ARU-012','petite-crystal-ring','Petite Crystal Ring','rings','A petite ring with a clean silhouette and fine detailing. A sweet addition to your everyday collection.',349,499,'Premium alloy','Silver tone',array['Silver']::text[],false,false,null::text)
) as v(sku,slug,name,cat_slug,description,price,compare,material,finish,colors,featured,is_new,badge)
join public.categories c on c.slug = v.cat_slug
on conflict (slug) do nothing;

insert into public.product_images(product_id, storage_path, alt_text, sort_order, is_primary)
select p.id, v.path, p.name || ' image ' || (v.pos+1), v.pos, v.pos = 0
from (values
('floral-drop-earrings','https://images.unsplash.com/photo-1535632066927-ab7c9ab60908?auto=format&fit=crop&w=900&q=85',0),
('floral-drop-earrings','https://images.unsplash.com/photo-1617038220319-276d3cfab638?auto=format&fit=crop&w=900&q=85',1),
('floral-drop-earrings','https://images.unsplash.com/photo-1611652022419-a9419f74343d?auto=format&fit=crop&w=900&q=85',2),
('floral-diamond-necklace','https://images.unsplash.com/photo-1599643478518-a784e5dc4c8f?auto=format&fit=crop&w=900&q=85',0),
('floral-diamond-necklace','https://images.unsplash.com/photo-1611085583191-a3b181a88401?auto=format&fit=crop&w=900&q=85',1),
('floral-diamond-necklace','https://images.unsplash.com/photo-1617038220319-276d3cfab638?auto=format&fit=crop&w=900&q=85',2),
('butterfly-stud-earrings','https://images.unsplash.com/photo-1611652022419-a9419f74343d?auto=format&fit=crop&w=900&q=85',0),
('butterfly-stud-earrings','https://images.unsplash.com/photo-1535632066927-ab7c9ab60908?auto=format&fit=crop&w=900&q=85',1),
('floral-statement-ring','https://images.unsplash.com/photo-1605100804763-247f67b3557e?auto=format&fit=crop&w=900&q=85',0),
('floral-statement-ring','https://images.unsplash.com/photo-1603561591411-07134e71a2a9?auto=format&fit=crop&w=900&q=85',1),
('classic-tennis-bracelet','https://images.unsplash.com/photo-1611591437281-460bfbe1220a?auto=format&fit=crop&w=900&q=85',0),
('classic-tennis-bracelet','https://images.unsplash.com/photo-1611652022419-a9419f74343d?auto=format&fit=crop&w=900&q=85',1),
('celestial-pendant','https://images.unsplash.com/photo-1617038220319-276d3cfab638?auto=format&fit=crop&w=900&q=85',0),
('celestial-pendant','https://images.unsplash.com/photo-1599643478518-a784e5dc4c8f?auto=format&fit=crop&w=900&q=85',1),
('royal-bangle-pair','https://images.unsplash.com/photo-1611652022419-a9419f74343d?auto=format&fit=crop&w=900&q=85',0),
('royal-bangle-pair','https://images.unsplash.com/photo-1611591437281-460bfbe1220a?auto=format&fit=crop&w=900&q=85',1),
('celebration-jewellery-combo','https://images.unsplash.com/photo-1611085583191-a3b181a88401?auto=format&fit=crop&w=900&q=85',0),
('celebration-jewellery-combo','https://images.unsplash.com/photo-1599643478518-a784e5dc4c8f?auto=format&fit=crop&w=900&q=85',1),
('pearl-charm-hoops','https://images.unsplash.com/photo-1603561591411-07134e71a2a9?auto=format&fit=crop&w=900&q=85',0),
('pearl-charm-hoops','https://images.unsplash.com/photo-1535632066927-ab7c9ab60908?auto=format&fit=crop&w=900&q=85',1),
('everyday-layered-chain','https://images.unsplash.com/photo-1611085583191-a3b181a88401?auto=format&fit=crop&w=900&q=85',0),
('everyday-layered-chain','https://images.unsplash.com/photo-1599643478518-a784e5dc4c8f?auto=format&fit=crop&w=900&q=85',1),
('gift-of-sparkle-box','https://images.unsplash.com/photo-1512909006721-3d6018887383?auto=format&fit=crop&w=900&q=85',0),
('gift-of-sparkle-box','https://images.unsplash.com/photo-1535632066927-ab7c9ab60908?auto=format&fit=crop&w=900&q=85',1),
('petite-crystal-ring','https://images.unsplash.com/photo-1605100804763-247f67b3557e?auto=format&fit=crop&w=900&q=85',0),
('petite-crystal-ring','https://images.unsplash.com/photo-1603561591411-07134e71a2a9?auto=format&fit=crop&w=900&q=85',1)
) as v(slug,path,pos)
join public.products p on p.slug = v.slug
on conflict do nothing;

insert into public.banners(title, subtitle, storage_path, target_url, sort_order)
select v.title, v.subtitle, v.path, v.target, v.sort_order
from (values
('Timeless Jewellery','for Every Occasion','https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=1800&q=85','/collections/new-arrivals',0),
('A Little More','Reason to Shine','https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?auto=format&fit=crop&w=1800&q=85','/collections/bestsellers',1),
('Thoughtful Gifts','Lasting Memories','https://images.unsplash.com/photo-1529139574466-a303027c1d8b?auto=format&fit=crop&w=1800&q=85','/collections/gifts',2)
) as v(title,subtitle,path,target,sort_order)
where not exists (select 1 from public.banners b where b.title = v.title);
