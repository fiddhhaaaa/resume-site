BEGIN;

-- Prevent duplicate customer records using
-- normalized international WhatsApp numbers.
--
-- Customers without phone numbers are allowed.

CREATE UNIQUE INDEX IF NOT EXISTS
    leads_phone_number_unique_idx
ON public.leads (phone_number)
WHERE phone_number IS NOT NULL;

-- Remove the redundant non-unique index.

DROP INDEX IF EXISTS
    public.leads_phone_number_idx;

COMMIT;