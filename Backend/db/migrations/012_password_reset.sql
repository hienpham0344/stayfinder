BEGIN;
CREATE TABLE public.password_resets (
    user_id uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
    email varchar(255) NOT NULL,
    auth_version bigint NOT NULL,
    requested_at timestamptz NOT NULL,
    mail_due timestamptz,
    token_hash varchar(64) UNIQUE,
    expires_at timestamptz,
    CHECK ((token_hash IS NULL) = (expires_at IS NULL))
);
CREATE INDEX password_reset_due ON public.password_resets(mail_due) WHERE mail_due IS NOT NULL;
REVOKE ALL ON public.password_resets FROM PUBLIC;
DO $$
DECLARE client_role text;
BEGIN
  FOR client_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated') LOOP
    EXECUTE format('REVOKE ALL ON public.password_resets FROM %I', client_role);
  END LOOP;
END $$;
COMMIT;
