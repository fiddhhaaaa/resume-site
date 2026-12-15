BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

-- Prevent concurrent changes during migration.

LOCK TABLE public.orders,
           public.service_requests
IN SHARE ROW EXCLUSIVE MODE;


-- ============================================
-- 1. CHECK EXISTING DUPLICATE ORDERS
-- ============================================

DO $$
BEGIN
    IF EXISTS (
        SELECT report_request_id
        FROM public.orders
        WHERE report_request_id IS NOT NULL
        GROUP BY report_request_id
        HAVING count(*) > 1
    ) THEN
        RAISE EXCEPTION
            'Duplicate report-linked orders require manual review.';
    END IF;
END $$;


-- ============================================
-- 2. CHECK EXISTING SERVICE REQUESTS
-- ============================================

DO $$
BEGIN
    IF EXISTS (
        SELECT report_request_id
        FROM public.service_requests
        WHERE report_request_id IS NOT NULL
          AND (
              status <> 'cancelled'
              OR order_id IS NOT NULL
              OR checkout_creation_status <> 'not_started'
          )
        GROUP BY report_request_id
        HAVING count(*) > 1
    ) THEN
        RAISE EXCEPTION
            'Duplicate report-linked service requests require manual review.';
    END IF;
END $$;


-- ============================================
-- 3. CHECK CONFLICTING PAYMENT WORKFLOWS
-- ============================================

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM public.service_requests sr
        JOIN public.orders o
          ON o.report_request_id = sr.report_request_id
        WHERE sr.report_request_id IS NOT NULL
          AND (
              sr.status <> 'cancelled'
              OR sr.order_id IS NOT NULL
              OR sr.checkout_creation_status <> 'not_started'
          )
          AND (
              sr.order_id IS DISTINCT FROM o.id
              OR o.payment_option <> 'pay_after'
              OR sr.lead_id IS DISTINCT FROM o.lead_id
              OR sr.report_id IS DISTINCT FROM o.report_id
              OR sr.country IS DISTINCT FROM o.country
              OR sr.currency IS DISTINCT FROM o.currency
              OR sr.amount IS DISTINCT FROM o.amount
          )
    ) THEN
        RAISE EXCEPTION
            'Conflicting report-linked payment workflows require manual review.';
    END IF;
END $$;


-- ============================================
-- 4. UNIQUE REPORT-LINKED PAYMENT ORDER
-- ============================================

CREATE UNIQUE INDEX
orders_unique_report_request_idx

ON public.orders (
    report_request_id
)

WHERE report_request_id IS NOT NULL;


-- ============================================
-- 5. UNIQUE ACTIVE SERVICE REQUEST
-- ============================================

CREATE UNIQUE INDEX
service_requests_unique_active_report_request_idx

ON public.service_requests (
    report_request_id
)

WHERE report_request_id IS NOT NULL
  AND (
      status <> 'cancelled'
      OR order_id IS NOT NULL
      OR checkout_creation_status <> 'not_started'
  );


COMMIT;