BEGIN;
CREATE TABLE public.room_calendar (
    room_id uuid NOT NULL REFERENCES public.room(id) ON DELETE CASCADE,
    night date NOT NULL,
    state text NOT NULL CHECK (state IN ('BLOCKED','EXTERNAL')),
    changed_by uuid NOT NULL REFERENCES public.users(id),
    changed_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY(room_id,night)
);
REVOKE ALL ON public.room_calendar FROM PUBLIC;
COMMIT;
