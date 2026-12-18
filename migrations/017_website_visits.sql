BEGIN;

CREATE TABLE IF NOT EXISTS public.website_visits (
    visit_date date PRIMARY KEY,
    visit_count bigint NOT NULL DEFAULT 0,

    CONSTRAINT website_visits_count_check
        CHECK (visit_count >= 0)
);

ALTER TABLE public.website_visits
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.website_visits
    FROM PUBLIC;

COMMIT;