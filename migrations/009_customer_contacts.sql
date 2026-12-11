BEGIN;

-- ============================================
-- 1. EXTEND FREE ATS LEADS
-- ============================================

ALTER TABLE public.leads
ADD COLUMN IF NOT EXISTS name text,
ADD COLUMN IF NOT EXISTS phone_number text,
ADD COLUMN IF NOT EXISTS phone_verified_at timestamptz,
ADD COLUMN IF NOT EXISTS whatsapp_marketing_consent boolean NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS whatsapp_consent_at timestamptz,
ADD COLUMN IF NOT EXISTS lead_status text NOT NULL DEFAULT 'new',
ADD COLUMN IF NOT EXISTS last_contacted_at timestamptz,
ADD COLUMN IF NOT EXISTS follow_up_notes text,
ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();


-- ============================================
-- 2. EXTEND CUSTOMER ORDERS
-- ============================================

ALTER TABLE public.orders
ADD COLUMN IF NOT EXISTS lead_id uuid
REFERENCES public.leads(id) ON DELETE SET NULL,
ADD COLUMN IF NOT EXISTS phone_number text,
ADD COLUMN IF NOT EXISTS phone_verified_at timestamptz,
ADD COLUMN IF NOT EXISTS payment_option text NOT NULL DEFAULT 'prepaid',
ADD COLUMN IF NOT EXISTS whatsapp_contacted_at timestamptz,
ADD COLUMN IF NOT EXISTS whatsapp_delivered_at timestamptz;


-- ============================================
-- 3. PHONE NUMBER VALIDATION
-- ============================================

DO $$
BEGIN

    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'leads_phone_number_check'
        AND conrelid = 'public.leads'::regclass
    ) THEN

        ALTER TABLE public.leads
        ADD CONSTRAINT leads_phone_number_check
        CHECK (
            phone_number IS NULL
            OR phone_number ~ '^\+[1-9][0-9]{7,14}$'
        );

    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'orders_phone_number_check'
        AND conrelid = 'public.orders'::regclass
    ) THEN

        ALTER TABLE public.orders
        ADD CONSTRAINT orders_phone_number_check
        CHECK (
            phone_number IS NULL
            OR phone_number ~ '^\+[1-9][0-9]{7,14}$'
        );

    END IF;

END $$;


-- ============================================
-- 4. LEAD STATUS VALIDATION
-- ============================================

DO $$
BEGIN

    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'leads_status_check'
        AND conrelid = 'public.leads'::regclass
    ) THEN

        ALTER TABLE public.leads
        ADD CONSTRAINT leads_status_check
        CHECK (
            lead_status IN (
                'new',
                'contacted',
                'interested',
                'not_interested',
                'converted',
                'do_not_contact'
            )
        );

    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'orders_payment_option_check'
        AND conrelid = 'public.orders'::regclass
    ) THEN

        ALTER TABLE public.orders
        ADD CONSTRAINT orders_payment_option_check
        CHECK (
            payment_option IN (
                'prepaid',
                'pay_after'
            )
        );

    END IF;

END $$;


-- ============================================
-- 5. PAY-AFTER-RESUME REQUESTS
-- ============================================

CREATE TABLE IF NOT EXISTS public.service_requests (

    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    lead_id uuid
        REFERENCES public.leads(id)
        ON DELETE SET NULL,

    report_id uuid
        REFERENCES public.reports(id)
        ON DELETE SET NULL,

    order_id uuid UNIQUE
        REFERENCES public.orders(id)
        ON DELETE SET NULL,

    name text NOT NULL,

    email text NOT NULL,

    phone_number text NOT NULL
        CHECK (
            phone_number ~ '^\+[1-9][0-9]{7,14}$'
        ),

    phone_verified_at timestamptz NOT NULL,

    country text NOT NULL
        CHECK (country IN ('IN', 'AE')),

    currency text NOT NULL
        CHECK (currency IN ('INR', 'AED')),

    amount integer NOT NULL
        CHECK (amount > 0),

    payment_option text NOT NULL DEFAULT 'pay_after'
        CHECK (payment_option = 'pay_after'),

    status text NOT NULL DEFAULT 'requested'
        CHECK (
            status IN (
                'requested',
                'contacted',
                'in_progress',
                'resume_ready',
                'awaiting_payment',
                'converted',
                'cancelled'
            )
        ),

    terms_accepted_at timestamptz,

    whatsapp_redirected_at timestamptz,

    contacted_at timestamptz,

    notes text,

    created_at timestamptz NOT NULL DEFAULT now(),

    updated_at timestamptz NOT NULL DEFAULT now(),

    CHECK (
        (country = 'IN' AND currency = 'INR')
        OR
        (country = 'AE' AND currency = 'AED')
    )

);


-- ============================================
-- 6. SEARCH AND ADMIN DASHBOARD INDEXES
-- ============================================

CREATE INDEX IF NOT EXISTS leads_phone_number_idx
ON public.leads (phone_number)
WHERE phone_number IS NOT NULL;

CREATE INDEX IF NOT EXISTS leads_country_created_idx
ON public.leads (country, created_at DESC);

CREATE INDEX IF NOT EXISTS leads_status_created_idx
ON public.leads (lead_status, created_at DESC);

CREATE INDEX IF NOT EXISTS orders_lead_id_idx
ON public.orders (lead_id)
WHERE lead_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS orders_phone_number_idx
ON public.orders (phone_number)
WHERE phone_number IS NOT NULL;

CREATE INDEX IF NOT EXISTS orders_country_paid_idx
ON public.orders (country, paid_at DESC)
WHERE paid_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS service_requests_lead_idx
ON public.service_requests (lead_id);

CREATE INDEX IF NOT EXISTS service_requests_status_idx
ON public.service_requests (status, created_at DESC);

CREATE INDEX IF NOT EXISTS service_requests_country_idx
ON public.service_requests (country, created_at DESC);


COMMIT;