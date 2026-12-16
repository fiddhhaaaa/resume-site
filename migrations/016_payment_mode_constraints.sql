BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

ALTER TABLE public.orders
ALTER COLUMN payment_mode SET NOT NULL;

ALTER TABLE public.orders
ADD CONSTRAINT orders_provider_payment_mode_check
CHECK (
    (
        provider = 'razorpay'
        AND payment_mode IN ('test', 'live')
        AND country = 'IN'
        AND currency = 'INR'
    )
    OR
    (
        provider = 'stripe'
        AND payment_mode IN ('test', 'live')
        AND country = 'AE'
        AND currency = 'AED'
    )
    OR
    (
        provider = 'dev'
        AND payment_mode = 'dev'
        AND country = 'IN'
        AND currency = 'INR'
    )
);

ALTER TABLE public.orders
ADD CONSTRAINT orders_stripe_session_mode_check
CHECK (
    provider <> 'stripe'
    OR provider_order_id IS NULL
    OR (
        payment_mode = 'test'
        AND provider_order_id ~
            '^cs_test_[A-Za-z0-9][A-Za-z0-9]{0,255}$'
    )
    OR (
        payment_mode = 'live'
        AND provider_order_id ~
            '^cs_live_[A-Za-z0-9][A-Za-z0-9]{0,255}$'
    )
);

COMMIT;