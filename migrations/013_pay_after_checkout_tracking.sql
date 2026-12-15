
BEGIN;

-- ==================================================
-- 013: PAY-AFTER CHECKOUT TRACKING
-- ==================================================

-- Track gateway checkout creation independently
-- from the service request and payment status.
--
-- A checkout attempt never confirms payment.

ALTER TABLE public.service_requests

ADD COLUMN IF NOT EXISTS checkout_creation_status
text NOT NULL DEFAULT 'not_started',

ADD COLUMN IF NOT EXISTS checkout_attempt_id
uuid,

ADD COLUMN IF NOT EXISTS checkout_started_at
timestamptz,

ADD COLUMN IF NOT EXISTS checkout_completed_at
timestamptz;


-- ==================================================
-- CHECKOUT CREATION STATUS
-- ==================================================

-- not_started:
-- No gateway checkout creation has been initiated.
--
-- creating:
-- An exclusive checkout creation attempt is active.
--
-- created:
-- A gateway identifier has been associated
-- with the linked local payment order.
--
-- review_required:
-- Checkout creation failed or its outcome
-- could not be safely determined.
--
-- Never automatically retry an ambiguous
-- gateway creation attempt.

ALTER TABLE public.service_requests

ADD CONSTRAINT service_requests_checkout_creation_status_check

CHECK (
    checkout_creation_status IN (
        'not_started',
        'creating',
        'created',
        'review_required'
    )
);


-- ==================================================
-- CHECKOUT TRACKING CONSISTENCY
-- ==================================================

ALTER TABLE public.service_requests

ADD CONSTRAINT service_requests_checkout_tracking_check

CHECK (

    (
        checkout_creation_status = 'not_started'

        AND checkout_attempt_id IS NULL

        AND checkout_started_at IS NULL

        AND checkout_completed_at IS NULL
    )

    OR

    (
        checkout_creation_status IN (
            'creating',
            'review_required'
        )

        AND checkout_attempt_id IS NOT NULL

        AND checkout_started_at IS NOT NULL

        AND checkout_completed_at IS NULL

        AND order_id IS NOT NULL
    )

    OR

    (
        checkout_creation_status = 'created'

        AND checkout_attempt_id IS NOT NULL

        AND checkout_started_at IS NOT NULL

        AND checkout_completed_at IS NOT NULL

        AND checkout_completed_at >= checkout_started_at

        AND order_id IS NOT NULL
    )

);


-- ==================================================
-- UNIQUE CHECKOUT ATTEMPT IDENTIFIER
-- ==================================================

CREATE UNIQUE INDEX IF NOT EXISTS
service_requests_checkout_attempt_idx

ON public.service_requests (
    checkout_attempt_id
)

WHERE checkout_attempt_id IS NOT NULL;


-- ==================================================
-- ADMIN CHECKOUT REVIEW INDEX
-- ==================================================

CREATE INDEX IF NOT EXISTS
service_requests_checkout_review_idx

ON public.service_requests (
    checkout_creation_status,
    checkout_started_at
)

WHERE checkout_creation_status IN (
    'creating',
    'review_required'
);


COMMIT;
