\set ON_ERROR_STOP on
BEGIN;
DO $$ BEGIN
  IF current_database() <> 'stayfinder_demo' THEN
    RAISE EXCEPTION 'Local sample data requires stayfinder_demo';
  END IF;
END $$;

-- Stable IDs make repeated starts preserve accounts, edits and reservations.
INSERT INTO public.users (id, full_name, email, role, enabled, created_at)
VALUES ('de000000-0000-4000-8000-000000000001', 'StayFinder Local Demo',
        'property-owner@stayfinder.example', 'partner', false, now())
ON CONFLICT (id) DO NOTHING;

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

INSERT INTO public.accommodations
  (id, partner_id, type_id, name, address, latitude, longitude, description, base_price, status, created_at)
VALUES
  ('de000000-0000-4000-8000-000000000101', 'de000000-0000-4000-8000-000000000001',
   'de000000-0000-4000-8000-000000000011', 'River Hotel · Demo', 'Hoàn Kiếm, Hà Nội',
   21.0285, 105.8542, 'Khách sạn mẫu để thử tìm phòng, so sánh giá và đặt phòng trên máy.', 1000000, 'active', now()),
  ('de000000-0000-4000-8000-000000000102', 'de000000-0000-4000-8000-000000000001',
   'de000000-0000-4000-8000-000000000012', 'Azure Villa · Demo', 'Sơn Trà, Đà Nẵng',
   16.0678, 108.2208, 'Biệt thự mẫu với phòng Deluxe và Suite cho các nhóm khách khác nhau.', 1200000, 'active', now())
ON CONFLICT (id) DO NOTHING;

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
COMMIT;
