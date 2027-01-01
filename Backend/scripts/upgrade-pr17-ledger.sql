-- One-time, opt-in repair for development databases from PR #17 before the main merge.
-- Only the original, unmodified 011..013 prefix is eligible. No application data is changed.
BEGIN;
SELECT pg_advisory_xact_lock(7368279453);
LOCK TABLE stayfinder_meta.schema_migrations IN EXCLUSIVE MODE;
DO $$
DECLARE
  item record;
  last_version text;
BEGIN
  SELECT max(version) INTO last_version FROM stayfinder_meta.schema_migrations;
  IF last_version IS NULL OR last_version NOT IN ('011','012','013')
     OR to_regclass('public.booking_partner_owners') IS NOT NULL THEN
    RAISE EXCEPTION 'Expected a pre-merge PR 17 database only';
  END IF;
  -- Descending order keeps each destination free under the version primary key.
  FOR item IN SELECT * FROM (VALUES
    ('011', '011_partner_intake.sql', '38426146230e3ffe0243e56bf56ed8d02daa51f344a55b19d53c95506d1c2f02', 'partner_evidence'),
    ('012', '012_password_reset.sql', '1dc16939a0bbfb3e36b012841e994f9ec8820c1fc884f1727d4a15479956566b', 'password_resets'),
    ('013', '013_email_verification.sql', '4df117244f5340d6148cb703cb815d145b1972ddeb5e420c6182f066b02fe7bc', 'pending_signups')
  ) AS legacy(ver, fname, digest, relation_name)
    WHERE ver <= last_version ORDER BY ver DESC
  LOOP
    IF to_regclass('public.' || item.relation_name) IS NULL THEN
      RAISE EXCEPTION 'Missing legacy table for %', item.fname;
    END IF;
    UPDATE stayfinder_meta.schema_migrations
       SET version = lpad((item.ver::int + 1)::text, 3, '0'),
           filename = lpad((item.ver::int + 1)::text, 3, '0') || substr(item.fname, 4)
     WHERE version = item.ver AND filename = item.fname AND sha256 = item.digest;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Unexpected migration history at %', item.ver;
    END IF;
  END LOOP;
END $$;
COMMIT;
