BEGIN;
CREATE TABLE public.inbox (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 recipient uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
 event_key text NOT NULL,
 title text NOT NULL,
 body text NOT NULL,
 booking_id uuid,
 case_id uuid,
 created_at timestamptz NOT NULL DEFAULT now(),
 delivery_status text NOT NULL DEFAULT 'DELIVERED' CHECK (delivery_status='DELIVERED'),
 read_at timestamptz,
 UNIQUE(recipient,event_key)
);
CREATE INDEX inbox_recent ON public.inbox(recipient,created_at DESC,id DESC);
REVOKE ALL ON public.inbox FROM PUBLIC;
COMMIT;
