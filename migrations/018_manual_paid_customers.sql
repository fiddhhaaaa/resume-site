BEGIN;

CREATE TABLE public.manual_paid_customers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

    name text NOT NULL
        CHECK (char_length(trim(name)) BETWEEN 1 AND 100),

    email text NOT NULL
        CHECK (char_length(email) BETWEEN 3 AND 254),

    phone_number text NOT NULL
        CHECK (phone_number ~ '^\+[1-9][0-9]{7,14}$'),

    country text NOT NULL,

    currency text NOT NULL,

    amount integer NOT NULL,

    provider text NOT NULL,

    provider_ref text NOT NULL,

    paid_at timestamptz NOT NULL,

    verified_at timestamptz NOT NULL DEFAULT now(),

    delivered_at timestamptz,

    created_at timestamptz NOT NULL DEFAULT now(),

    updated_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT manual_paid_customer_market_check
        CHECK (
            (
                country = 'IN'
                AND currency = 'INR'
                AND amount = 70000
                AND provider = 'razorpay'
                AND provider_ref ~ '^pay_[A-Za-z0-9]{1,64}$'
            )
            OR
            (
                country = 'AE'
                AND currency = 'AED'
                AND amount = 3000
                AND provider = 'stripe'
                AND provider_ref ~ '^pi_[A-Za-z0-9][A-Za-z0-9]{0,255}$'
            )
        ),

    CONSTRAINT manual_paid_customer_reference_unique
        UNIQUE (provider, provider_ref)
);

CREATE INDEX manual_paid_customers_paid_at_idx
ON public.manual_paid_customers (paid_at DESC);

ALTER TABLE public.manual_paid_customers
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.manual_paid_customers FROM PUBLIC;

COMMIT;