BEGIN;
ALTER TABLE public.partner_applications
 ALTER COLUMN user_id DROP NOT NULL,
 ADD COLUMN email varchar(254),
 ADD COLUMN representative varchar(100),
 ADD COLUMN phone varchar(20),
 ADD COLUMN tax_code varchar(32),
 ADD COLUMN registration_number varchar(50),
 ADD COLUMN address varchar(400),
 ADD COLUMN link_hash varchar(64),
 ADD COLUMN expires_at timestamptz,
 ADD COLUMN mail_due timestamptz,
 ADD CONSTRAINT partner_origin CHECK (user_id IS NOT NULL OR email IS NOT NULL);
CREATE UNIQUE INDEX partner_open_email ON public.partner_applications(lower(email))
 WHERE status IN ('PENDING','CHANGES','APPROVED');
CREATE TABLE public.partner_evidence (
 id uuid PRIMARY KEY REFERENCES public.partner_applications(id) ON DELETE CASCADE,
 certificate text NOT NULL, photo text NOT NULL
);
CREATE UNIQUE INDEX partner_link_hash ON public.partner_applications(link_hash) WHERE link_hash IS NOT NULL;
CREATE INDEX partner_mail_due ON public.partner_applications(mail_due) WHERE mail_due IS NOT NULL;
REVOKE ALL ON public.partner_evidence FROM PUBLIC;
DO $$
DECLARE client_role text;
BEGIN
  FOR client_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated') LOOP
    EXECUTE format('REVOKE ALL ON public.partner_evidence, public.partner_applications FROM %I', client_role);
  END LOOP;
END $$;
COMMIT;
