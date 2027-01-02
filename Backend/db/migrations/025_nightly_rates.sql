BEGIN;
CREATE TABLE public.room_nightly_rates (
    room_id uuid NOT NULL REFERENCES public.room(id) ON DELETE CASCADE,
    night date NOT NULL,
    price numeric NOT NULL CHECK (price BETWEEN 1 AND 1000000000 AND price=trunc(price)),
    changed_by uuid NOT NULL REFERENCES public.users(id),
    changed_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY(room_id,night)
);
REVOKE ALL ON public.room_nightly_rates FROM PUBLIC;

-- The checkout date is exclusive. Only overridden nights need an index scan.
CREATE FUNCTION public.stay_total(p_room uuid, arrival date, departure date, base_rate numeric)
RETURNS numeric LANGUAGE sql STABLE STRICT AS $$
    SELECT (departure-arrival)*base_rate + coalesce(sum(price-base_rate),0)
    FROM public.room_nightly_rates
    WHERE room_id=p_room AND night>=arrival AND night<departure
$$;
COMMIT;
