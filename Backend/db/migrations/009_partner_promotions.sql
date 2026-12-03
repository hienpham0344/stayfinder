BEGIN;
CREATE TABLE public.partner_promotions (
 id uuid PRIMARY KEY,
 accommodation_id uuid NOT NULL REFERENCES public.accommodations(id),
 code varchar(40) NOT NULL CHECK (code ~ '^[A-Z0-9_-]{3,40}$'),
 title varchar(160) NOT NULL,
 discount_percent integer NOT NULL CHECK (discount_percent BETWEEN 1 AND 80),
 min_spend numeric(19,0) NOT NULL CHECK (min_spend BETWEEN 0 AND 9223372036854775807),
 usage_limit integer NOT NULL CHECK (usage_limit > 0),
 valid_until date NOT NULL CHECK (isfinite(valid_until)),
 active boolean NOT NULL DEFAULT true,
 version bigint NOT NULL DEFAULT 0,
 created_at timestamptz NOT NULL,
 UNIQUE (accommodation_id, code)
);
CREATE TABLE public.promotion_usage (
 id uuid PRIMARY KEY,
 promotion_id uuid NOT NULL REFERENCES public.partner_promotions(id),
 booking_id uuid NOT NULL UNIQUE REFERENCES public.bookings(id),
 status varchar(12) NOT NULL CHECK (status IN ('RESERVED','USED','RELEASED')),
 reserved_until timestamptz NOT NULL CHECK (isfinite(reserved_until)),
 created_at timestamptz NOT NULL
);
CREATE INDEX idx_promotion_usage_quota ON public.promotion_usage(promotion_id,status,reserved_until);
CREATE INDEX idx_partner_promotions_accommodation ON public.partner_promotions(accommodation_id,created_at,id);
ALTER TABLE public.bookings
 ADD COLUMN promotion_code varchar(40),
 ADD COLUMN promotion_policy varchar(255),
 ADD COLUMN promotion_discount_amount numeric(19,0) NOT NULL DEFAULT 0,
 ADD COLUMN reward_discount_amount numeric(19,0) NOT NULL DEFAULT 0;
UPDATE public.bookings SET reward_discount_amount = discount_amount;
ALTER TABLE public.bookings
 ADD CONSTRAINT ck_booking_discount_components CHECK (
  promotion_discount_amount >= 0 AND reward_discount_amount >= 0
  AND discount_amount = promotion_discount_amount + reward_discount_amount);
COMMIT;
