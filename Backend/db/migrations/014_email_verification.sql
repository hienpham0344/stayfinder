BEGIN;
CREATE TABLE public.pending_signups (
    email varchar(254) PRIMARY KEY,
    full_name varchar(100) NOT NULL,
    password_hash varchar(255) NOT NULL,
    requested_at timestamptz NOT NULL,
    mail_due timestamptz,
    token_hash varchar(64) UNIQUE,
    expires_at timestamptz
);
CREATE INDEX pending_signup_due ON public.pending_signups(mail_due) WHERE mail_due IS NOT NULL;
REVOKE ALL ON public.pending_signups FROM PUBLIC;
DO $$
DECLARE client_role text;
BEGIN
  FOR client_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated') LOOP
    EXECUTE format('REVOKE ALL ON public.pending_signups FROM %I', client_role);
  END LOOP;
END $$;
COMMIT;
