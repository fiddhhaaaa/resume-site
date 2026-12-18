BEGIN;

ALTER TABLE public.manual_paid_customers
  ADD COLUMN IF NOT EXISTS anonymized_at timestamptz;

ALTER TABLE public.manual_paid_customers
  ALTER COLUMN phone_number DROP NOT NULL;

ALTER TABLE public.manual_paid_customers
  ADD CONSTRAINT manual_customer_anonymized_check
  CHECK (
    (
      anonymized_at IS NULL
      AND phone_number IS NOT NULL
      AND lower(email) NOT LIKE '%@deleted.invalid'
    )
    OR
    (
      anonymized_at IS NOT NULL
      AND phone_number IS NULL
      AND name = 'Deleted customer'
      AND email = id::text || '@deleted.invalid'
    )
  );

COMMIT;