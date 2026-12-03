BEGIN;
ALTER TABLE public.reviews
 ADD COLUMN reply varchar(2000),
 ADD COLUMN replied_at timestamptz,
 ADD CONSTRAINT ck_reviews_reply_pair CHECK ((reply IS NULL) = (replied_at IS NULL)),
 ADD CONSTRAINT ck_reviews_reply_nonblank CHECK (reply IS NULL OR length(btrim(reply)) > 0);
COMMIT;
