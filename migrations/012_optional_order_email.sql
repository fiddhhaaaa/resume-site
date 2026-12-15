-- Migration 012
-- Allow WhatsApp-based orders without an email address.
--
-- Existing email addresses are preserved.
-- Existing orders and payment references are preserved.
-- No customer records are deleted.

BEGIN;

ALTER TABLE public.orders
    ALTER COLUMN email DROP NOT NULL;

COMMIT;