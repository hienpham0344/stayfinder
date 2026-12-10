\set ON_ERROR_STOP on
BEGIN;
DO $$ BEGIN
  IF current_database() <> 'stayfinder_demo' THEN
    RAISE EXCEPTION 'Local sample data requires stayfinder_demo';
  END IF;
END $$;

SELECT pg_advisory_xact_lock(hashtext('stayfinder_demo/dev-seed'));

-- Reuse normalized email matches to preserve their foreign keys. On older seeds,
-- the reserved Partner ID belongs to the disabled property owner.
WITH demo (id, full_name, email, role) AS (
  VALUES
    ('de000000-0000-4000-8000-000000000001'::uuid, 'StayFinder Demo Partner', 'partner.demo@stayfinder.local', 'partner'),
    ('de000000-0000-4000-8000-000000000002'::uuid, 'StayFinder Demo Customer', 'customer.demo@stayfinder.local', 'customer'),
    ('de000000-0000-4000-8000-000000000003'::uuid, 'StayFinder Demo Admin', 'admin.demo@stayfinder.local', 'admin')
)
INSERT INTO public.users AS u (id, full_name, email, role, enabled, password_hash, created_at)
SELECT COALESCE(existing.id, demo.id), demo.full_name, demo.email, demo.role, true,
  '$2a$10$16NdvZGFlmx4bkLHH8HUB.6Y62OBbKBis267eCm6aN4QNcx85E/lu', now()
FROM demo
LEFT JOIN public.users existing ON lower(btrim(existing.email)) = demo.email
ON CONFLICT (id) DO UPDATE
SET email = EXCLUDED.email, role = EXCLUDED.role, enabled = EXCLUDED.enabled,
    password_hash = EXCLUDED.password_hash, auth_version = u.auth_version + 1, version = u.version + 1
WHERE (u.email, u.role, u.enabled, u.password_hash)
      IS DISTINCT FROM (EXCLUDED.email, EXCLUDED.role, EXCLUDED.enabled, EXCLUDED.password_hash);

-- Stable catalog IDs preserve edits and reservations on repeated starts.
INSERT INTO public.accommodation_type (id, name) VALUES
  ('de000000-0000-4000-8000-000000000011', 'Hotel'),
  ('de000000-0000-4000-8000-000000000012', 'Villa')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.room_type (id, name) VALUES
  ('de000000-0000-4000-8000-000000000021', 'Deluxe'),
  ('de000000-0000-4000-8000-000000000022', 'Suite')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.features (id, name) VALUES
  ('de000000-0000-4000-8000-000000000031', 'Wi-Fi'),
  ('de000000-0000-4000-8000-000000000032', 'Pool')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.accommodations AS a
  (id, partner_id, type_id, name, address, latitude, longitude, description, base_price, status, created_at)
VALUES
  ('de000000-0000-4000-8000-000000000101', (SELECT id FROM public.users WHERE lower(btrim(email)) = 'partner.demo@stayfinder.local'),
   'de000000-0000-4000-8000-000000000011', 'River Hotel · Demo', 'Hoàn Kiếm, Hà Nội',
   21.0285, 105.8542, 'Khách sạn mẫu để thử tìm phòng, so sánh giá và đặt phòng trên máy.', 1000000, 'active', now()),
  ('de000000-0000-4000-8000-000000000102', (SELECT id FROM public.users WHERE lower(btrim(email)) = 'partner.demo@stayfinder.local'),
   'de000000-0000-4000-8000-000000000012', 'Azure Villa · Demo', 'Sơn Trà, Đà Nẵng',
   16.0678, 108.2208, 'Biệt thự mẫu với phòng Deluxe và Suite cho các nhóm khách khác nhau.', 1200000, 'active', now())
ON CONFLICT (id) DO UPDATE SET partner_id = EXCLUDED.partner_id, version = a.version + 1
WHERE a.partner_id IS DISTINCT FROM EXCLUDED.partner_id;

INSERT INTO public.room
  (id, accommodation_id, room_type_id, name, price, description, status, capacity, created_at)
VALUES
  ('de000000-0000-4000-8000-000000000201', 'de000000-0000-4000-8000-000000000101', 'de000000-0000-4000-8000-000000000021', 'Deluxe River 101', 1000000, 'Phòng mẫu cho 2 khách.', 'available', 2, now()),
  ('de000000-0000-4000-8000-000000000202', 'de000000-0000-4000-8000-000000000101', 'de000000-0000-4000-8000-000000000021', 'Deluxe River 102', 1000000, 'Phòng mẫu cho 2 khách.', 'available', 2, now()),
  ('de000000-0000-4000-8000-000000000203', 'de000000-0000-4000-8000-000000000101', 'de000000-0000-4000-8000-000000000022', 'Family Suite 201', 1500000, 'Phòng mẫu cho 4 khách.', 'available', 4, now()),
  ('de000000-0000-4000-8000-000000000204', 'de000000-0000-4000-8000-000000000102', 'de000000-0000-4000-8000-000000000021', 'Deluxe Ocean 101', 1200000, 'Phòng mẫu cho 3 khách.', 'available', 3, now()),
  ('de000000-0000-4000-8000-000000000205', 'de000000-0000-4000-8000-000000000102', 'de000000-0000-4000-8000-000000000021', 'Deluxe Ocean 102', 1200000, 'Phòng mẫu cho 3 khách.', 'available', 3, now()),
  ('de000000-0000-4000-8000-000000000206', 'de000000-0000-4000-8000-000000000102', 'de000000-0000-4000-8000-000000000022', 'Premium Suite 201', 1800000, 'Phòng mẫu cho 4 khách.', 'available', 4, now())
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.images (id, accommodation_id, url) VALUES
  ('de000000-0000-4000-8000-000000000301', 'de000000-0000-4000-8000-000000000101', 'http://127.0.0.1:49518/assets/room.jpg'),
  ('de000000-0000-4000-8000-000000000302', 'de000000-0000-4000-8000-000000000102', 'http://127.0.0.1:49518/assets/suite.jpg')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.accommodation_features (accommodation_id, features_id) VALUES
  ('de000000-0000-4000-8000-000000000101', 'de000000-0000-4000-8000-000000000031'),
  ('de000000-0000-4000-8000-000000000102', 'de000000-0000-4000-8000-000000000031'),
  ('de000000-0000-4000-8000-000000000102', 'de000000-0000-4000-8000-000000000032')
ON CONFLICT (accommodation_id, features_id) DO NOTHING;

INSERT INTO public.partner_promotions AS p
  (id, accommodation_id, code, title, discount_percent, min_spend, usage_limit, valid_until, active, created_at)
VALUES (
  COALESCE((SELECT id FROM public.partner_promotions
            WHERE accommodation_id = 'de000000-0000-4000-8000-000000000101' AND code = 'RIVER15'),
           'de000000-0000-4000-8000-000000000401'),
  'de000000-0000-4000-8000-000000000101', 'RIVER15', 'Giảm 15% tại River Hotel', 15, 500000, 100,
  CURRENT_DATE + 365, true, now()
)
ON CONFLICT (id) DO UPDATE
SET accommodation_id = EXCLUDED.accommodation_id, code = EXCLUDED.code, active = true,
    title = EXCLUDED.title, discount_percent = EXCLUDED.discount_percent, min_spend = EXCLUDED.min_spend,
    usage_limit = EXCLUDED.usage_limit, version = p.version + 1,
    valid_until = CASE WHEN p.valid_until < CURRENT_DATE THEN EXCLUDED.valid_until ELSE p.valid_until END
WHERE (p.accommodation_id, p.code, p.active, p.title, p.discount_percent, p.min_spend, p.usage_limit)
      IS DISTINCT FROM (EXCLUDED.accommodation_id, EXCLUDED.code, EXCLUDED.active, EXCLUDED.title,
                        EXCLUDED.discount_percent, EXCLUDED.min_spend, EXCLUDED.usage_limit)
   OR p.valid_until < CURRENT_DATE;

INSERT INTO public.accommodation_snapshot (id, accommodation_id, name, address)
SELECT 'de000000-0000-4000-8000-000000000501', id, name, address
FROM public.accommodations WHERE id = 'de000000-0000-4000-8000-000000000101'
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.room_snapshot (id, room_id, name, price, description)
SELECT 'de000000-0000-4000-8000-000000000502', id, name, 1000000, description
FROM public.room WHERE id = 'de000000-0000-4000-8000-000000000201'
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.bookings
  (id, user_id, subtotal, discount_amount, promotion_discount_amount, reward_discount_amount, total_price, status, created_at)
VALUES ('de000000-0000-4000-8000-000000000503', (SELECT id FROM public.users WHERE lower(btrim(email)) = 'customer.demo@stayfinder.local'),
        2000000, 0, 0, 0, 2000000,
        'completed', CURRENT_DATE - 11)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.booking_details
  (id, booking_id, accommodation_snapshot_id, room_snapshot_id, check_in_date, check_out_date, quantity, guests, subtotal)
VALUES ('de000000-0000-4000-8000-000000000504', 'de000000-0000-4000-8000-000000000503',
        'de000000-0000-4000-8000-000000000501', 'de000000-0000-4000-8000-000000000502',
        CURRENT_DATE - 10, CURRENT_DATE - 8, 1, 2, 2000000)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.payments (id, booking_id, amount, status, created_at)
VALUES ('de000000-0000-4000-8000-000000000505', 'de000000-0000-4000-8000-000000000503', 2000000,
        'success', CURRENT_DATE - 11)
ON CONFLICT (id) DO NOTHING;
COMMIT;
