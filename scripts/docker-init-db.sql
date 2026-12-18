-- Automatically executed by postgres:16-alpine on initial volume creation.
-- Creates the disposable integration/migration test role and database alongside stayfinder_demo.
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'stayfinder_test') THEN
        CREATE ROLE stayfinder_test WITH LOGIN PASSWORD 'stayfinder_test' CREATEDB;
    END IF;
END
$$;

SELECT 'CREATE DATABASE stayfinder_demo'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'stayfinder_demo')\gexec

SELECT 'CREATE DATABASE stayfinder_test OWNER stayfinder_test'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'stayfinder_test')\gexec
