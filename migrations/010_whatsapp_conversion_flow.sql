BEGIN;

-- =========================================================
-- MIGRATION 010
-- WhatsApp Conversion Flow
-- Posting Global
-- =========================================================

-- =========================================================
-- 1. PUBLIC REPORT REFERENCES
-- =========================================================

ALTER TABLE public.reports
ADD COLUMN IF NOT EXISTS public_reference text;

-- Generate references for existing reports.

UPDATE public.reports
SET public_reference =
    'PG-RPT-' ||
    UPPER(REPLACE(gen_random_uuid()::text, '-', ''))
WHERE public_reference IS NULL;

-- Automatically generate references for new reports.

ALTER TABLE public.reports
ALTER COLUMN public_reference
SET DEFAULT (
    'PG-RPT-' ||
    UPPER(REPLACE(gen_random_uuid()::text, '-', ''))
);

ALTER TABLE public.reports
ALTER COLUMN public_reference SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS
reports_public_reference_idx
ON public.reports (public_reference);


-- =========================================================
-- 2. UPDATE LEADS
-- =========================================================

-- WhatsApp customers may not provide an email address.

ALTER TABLE public.leads
ALTER COLUMN email DROP NOT NULL;

-- Direct buyers may not have selected a career profile
-- or target job market yet.

ALTER TABLE public.leads
ALTER COLUMN country DROP NOT NULL;

ALTER TABLE public.leads
ALTER COLUMN level DROP NOT NULL;

-- Keep billing country separate from target job market.

ALTER TABLE public.leads
ADD COLUMN IF NOT EXISTS billing_country text;

-- Record where the customer originated.

ALTER TABLE public.leads
ADD COLUMN IF NOT EXISTS source text
NOT NULL DEFAULT 'legacy';

-- Record when an actual WhatsApp conversation is confirmed.
-- This is not SMS or OTP verification.

ALTER TABLE public.leads
ADD COLUMN IF NOT EXISTS whatsapp_confirmed_at
timestamptz;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'leads_billing_country_check'
        AND conrelid = 'public.leads'::regclass
    ) THEN
        ALTER TABLE public.leads
        ADD CONSTRAINT leads_billing_country_check
        CHECK (
            billing_country IS NULL
            OR billing_country IN ('IN', 'AE')
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'leads_source_check'
        AND conrelid = 'public.leads'::regclass
    ) THEN
        ALTER TABLE public.leads
        ADD CONSTRAINT leads_source_check
        CHECK (
            source IN (
                'legacy',
                'free_ats',
                'direct_prepaid',
                'direct_pay_after',
                'manual'
            )
        );
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS
leads_source_created_idx
ON public.leads (source, created_at DESC);

CREATE INDEX IF NOT EXISTS
leads_billing_country_idx
ON public.leads (billing_country)
WHERE billing_country IS NOT NULL;


-- =========================================================
-- 3. FREE REPORT REQUESTS
-- =========================================================

CREATE TABLE IF NOT EXISTS public.report_requests (

    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    report_id uuid NOT NULL UNIQUE
        REFERENCES public.reports(id)
        ON DELETE CASCADE,

    lead_id uuid
        REFERENCES public.leads(id)
        ON DELETE SET NULL,

    billing_country text
        CHECK (
            billing_country IS NULL
            OR billing_country IN ('IN', 'AE')
        ),

    status text NOT NULL DEFAULT 'requested'
        CHECK (
            status IN (
                'requested',
                'contacted',
                'report_sent',
                'converted',
                'closed'
            )
        ),

    redirect_count integer NOT NULL DEFAULT 0
        CHECK (redirect_count >= 0),

    whatsapp_redirected_at timestamptz,

    contacted_at timestamptz,

    report_sent_at timestamptz,

    converted_at timestamptz,

    notes text,

    created_at timestamptz NOT NULL DEFAULT now(),

    updated_at timestamptz NOT NULL DEFAULT now()

);

CREATE INDEX IF NOT EXISTS
report_requests_status_created_idx
ON public.report_requests (status, created_at DESC);

CREATE INDEX IF NOT EXISTS
report_requests_lead_idx
ON public.report_requests (lead_id)
WHERE lead_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS
report_requests_billing_country_idx
ON public.report_requests (billing_country)
WHERE billing_country IS NOT NULL;


-- =========================================================
-- 4. UPDATE PAY-AFTER SERVICE REQUESTS
-- =========================================================

-- Customers can initiate WhatsApp enquiries without
-- entering personal information on the website.

ALTER TABLE public.service_requests
ALTER COLUMN name DROP NOT NULL;

ALTER TABLE public.service_requests
ALTER COLUMN email DROP NOT NULL;

ALTER TABLE public.service_requests
ALTER COLUMN phone_number DROP NOT NULL;

ALTER TABLE public.service_requests
ALTER COLUMN phone_verified_at DROP NOT NULL;

-- Add public service request references.

ALTER TABLE public.service_requests
ADD COLUMN IF NOT EXISTS public_reference text;

UPDATE public.service_requests
SET public_reference =
    'PG-REQ-' ||
    UPPER(REPLACE(gen_random_uuid()::text, '-', ''))
WHERE public_reference IS NULL;

ALTER TABLE public.service_requests
ALTER COLUMN public_reference
SET DEFAULT (
    'PG-REQ-' ||
    UPPER(REPLACE(gen_random_uuid()::text, '-', ''))
);

ALTER TABLE public.service_requests
ALTER COLUMN public_reference SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS
service_requests_public_reference_idx
ON public.service_requests (public_reference);

-- Link a pay-after enquiry to a free report request
-- when the customer originated from the ATS checker.

ALTER TABLE public.service_requests
ADD COLUMN IF NOT EXISTS report_request_id uuid
REFERENCES public.report_requests(id)
ON DELETE SET NULL;

-- Track the origin of each service request.

ALTER TABLE public.service_requests
ADD COLUMN IF NOT EXISTS source text
NOT NULL DEFAULT 'direct';

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'service_requests_source_check'
        AND conrelid = 'public.service_requests'::regclass
    ) THEN
        ALTER TABLE public.service_requests
        ADD CONSTRAINT service_requests_source_check
        CHECK (
            source IN (
                'direct',
                'free_ats',
                'manual'
            )
        );
    END IF;
END $$;

-- Track actual WhatsApp conversations separately
-- from website redirect attempts.

ALTER TABLE public.service_requests
ADD COLUMN IF NOT EXISTS whatsapp_confirmed_at
timestamptz;

CREATE INDEX IF NOT EXISTS
service_requests_report_request_idx
ON public.service_requests (report_request_id)
WHERE report_request_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS
service_requests_report_idx
ON public.service_requests (report_id)
WHERE report_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS
service_requests_source_created_idx
ON public.service_requests (source, created_at DESC);


-- =========================================================
-- 5. UPDATE ORDERS
-- =========================================================

-- Direct prepaid buyers can purchase without a report.
-- Customers originating from the free checker can have
-- their order linked to their original ATS analysis.

ALTER TABLE public.orders
ADD COLUMN IF NOT EXISTS report_id uuid
REFERENCES public.reports(id)
ON DELETE SET NULL;

ALTER TABLE public.orders
ADD COLUMN IF NOT EXISTS report_request_id uuid
REFERENCES public.report_requests(id)
ON DELETE SET NULL;

ALTER TABLE public.orders
ADD COLUMN IF NOT EXISTS source text
NOT NULL DEFAULT 'legacy';

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'orders_source_check'
        AND conrelid = 'public.orders'::regclass
    ) THEN
        ALTER TABLE public.orders
        ADD CONSTRAINT orders_source_check
        CHECK (
            source IN (
                'legacy',
                'direct',
                'free_ats',
                'manual'
            )
        );
    END IF;
END $$;

-- Public order references are separate from
-- private order access tokens.

ALTER TABLE public.orders
ADD COLUMN IF NOT EXISTS public_reference text;

UPDATE public.orders
SET public_reference =
    'PG-ORD-' ||
    UPPER(REPLACE(gen_random_uuid()::text, '-', ''))
WHERE public_reference IS NULL;

ALTER TABLE public.orders
ALTER COLUMN public_reference
SET DEFAULT (
    'PG-ORD-' ||
    UPPER(REPLACE(gen_random_uuid()::text, '-', ''))
);

ALTER TABLE public.orders
ALTER COLUMN public_reference SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS
orders_public_reference_idx
ON public.orders (public_reference);

CREATE INDEX IF NOT EXISTS
orders_report_idx
ON public.orders (report_id)
WHERE report_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS
orders_report_request_idx
ON public.orders (report_request_id)
WHERE report_request_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS
orders_source_created_idx
ON public.orders (source, created_at DESC);


-- =========================================================
-- 6. COMPLETE MIGRATION
-- =========================================================

COMMIT;