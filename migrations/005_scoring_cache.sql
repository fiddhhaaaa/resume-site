BEGIN;

-- =========================================
-- POSTING GLOBAL
-- Phase 05: Scoring cache database foundation
-- =========================================

CREATE TABLE public.scoring_cache (
    cache_key TEXT PRIMARY KEY,

    cache_kind TEXT NOT NULL,

    payload JSONB NOT NULL,

    created_at TIMESTAMPTZ NOT NULL
        DEFAULT now(),

    expires_at TIMESTAMPTZ NOT NULL,

    CONSTRAINT scoring_cache_kind_check
        CHECK (
            cache_kind IN (
                'quality',
                'relevance'
            )
        ),

    CONSTRAINT scoring_cache_key_check
        CHECK (
            cache_key ~
            '^(quality|relevance):[a-f0-9]{64}$'

            AND split_part(
                cache_key,
                ':',
                1
            ) = cache_kind
        ),

    CONSTRAINT scoring_cache_payload_check
        CHECK (
            jsonb_typeof(payload) = 'object'
        ),

    CONSTRAINT scoring_cache_expiry_check
        CHECK (
            expires_at > created_at

            AND expires_at <=
                created_at + interval '7 days'
        )
);

-- Efficient expired-cache cleanup.

CREATE INDEX scoring_cache_expires_idx
ON public.scoring_cache (
    expires_at
);

-- =========================================
-- REPORT-TO-CACHE ASSOCIATIONS
-- =========================================

CREATE TABLE public.scoring_cache_reports (
    report_id UUID NOT NULL,

    cache_key TEXT NOT NULL,

    created_at TIMESTAMPTZ NOT NULL
        DEFAULT now(),

    CONSTRAINT scoring_cache_reports_pkey
        PRIMARY KEY (
            report_id,
            cache_key
        ),

    CONSTRAINT scoring_cache_reports_report_fkey
        FOREIGN KEY (report_id)

        REFERENCES public.reports(id)

        ON DELETE CASCADE,

    CONSTRAINT scoring_cache_reports_cache_fkey
        FOREIGN KEY (cache_key)

        REFERENCES public.scoring_cache(cache_key)

        ON DELETE CASCADE
);

CREATE INDEX scoring_cache_reports_key_idx
ON public.scoring_cache_reports (
    cache_key
);

-- =========================================
-- DATABASE SECURITY
-- =========================================

ALTER TABLE public.scoring_cache
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.scoring_cache_reports
ENABLE ROW LEVEL SECURITY;

REVOKE ALL
ON TABLE public.scoring_cache
FROM PUBLIC;

REVOKE ALL
ON TABLE public.scoring_cache_reports
FROM PUBLIC;

-- =========================================
-- PRIVACY INVALIDATION
-- =========================================

-- Conservatively invalidate associated
-- cached calculations when a report is
-- deleted or transferred away from an
-- existing lead.
--
-- Existing independent customer reports
-- are not deleted by cache invalidation.

CREATE FUNCTION public.invalidate_report_cache()
RETURNS TRIGGER

LANGUAGE plpgsql

SET search_path = pg_catalog, public

AS $$
BEGIN
    DELETE FROM public.scoring_cache
    WHERE cache_key IN (
        SELECT association.cache_key

        FROM public.scoring_cache_reports
            AS association

        WHERE association.report_id = OLD.id
    );

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER reports_invalidate_cache_delete

BEFORE DELETE
ON public.reports

FOR EACH ROW

EXECUTE FUNCTION
    public.invalidate_report_cache();

CREATE TRIGGER reports_invalidate_cache_transfer

BEFORE UPDATE OF lead_id
ON public.reports

FOR EACH ROW

WHEN (
    OLD.lead_id IS NOT NULL

    AND OLD.lead_id IS DISTINCT FROM NEW.lead_id
)

EXECUTE FUNCTION
    public.invalidate_report_cache();

COMMIT;