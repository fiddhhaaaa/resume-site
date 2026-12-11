BEGIN;

-- Delivery email tracking.

ALTER TABLE public.orders

ADD COLUMN IF NOT EXISTS
    delivery_email_status text
    NOT NULL DEFAULT 'pending',

ADD COLUMN IF NOT EXISTS
    delivery_email_attempts integer
    NOT NULL DEFAULT 0,

ADD COLUMN IF NOT EXISTS
    delivery_email_last_attempt_at timestamptz,

ADD COLUMN IF NOT EXISTS
    delivery_email_sent_at timestamptz,

ADD COLUMN IF NOT EXISTS
    delivery_email_claim_token text,

ADD COLUMN IF NOT EXISTS
    delivery_email_provider_id text;


-- Validate delivery email status.

DO $$
BEGIN

    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname =
            'orders_delivery_email_status_check'
        AND conrelid =
            'public.orders'::regclass
    ) THEN

        ALTER TABLE public.orders

        ADD CONSTRAINT
            orders_delivery_email_status_check

        CHECK (
            delivery_email_status IN (
                'pending',
                'sending',
                'sent',
                'failed'
            )
        );

    END IF;

END $$;


-- Prevent invalid attempt counts.

DO $$
BEGIN

    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname =
            'orders_delivery_email_attempts_check'
        AND conrelid =
            'public.orders'::regclass
    ) THEN

        ALTER TABLE public.orders

        ADD CONSTRAINT
            orders_delivery_email_attempts_check

        CHECK (
            delivery_email_attempts >= 0
        );

    END IF;

END $$;


-- Index eligible delivery notifications.

CREATE INDEX IF NOT EXISTS
    orders_delivery_email_pending_idx

ON public.orders (
    delivery_email_status,
    delivery_email_last_attempt_at
)

WHERE status = 'delivered'

AND delivery_email_status IN (
    'pending',
    'sending',
    'failed'
);


COMMIT;