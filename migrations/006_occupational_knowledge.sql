BEGIN;

-- =========================================================
-- POSTING GLOBAL
-- Phase 06: Occupational Knowledge Database
-- =========================================================

CREATE SCHEMA IF NOT EXISTS knowledge;

REVOKE ALL ON SCHEMA knowledge FROM PUBLIC;

-- =========================================================
-- 1. DATA SOURCES AND VERSIONS
-- =========================================================

CREATE TABLE IF NOT EXISTS knowledge.sources (
    id TEXT PRIMARY KEY,
    source_name TEXT NOT NULL,
    source_version TEXT NOT NULL,
    source_url TEXT NOT NULL,
    license_name TEXT NOT NULL,
    license_url TEXT,
    attribution TEXT NOT NULL,
    geographic_scope TEXT NOT NULL,
    checksum TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    imported_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CHECK (jsonb_typeof(metadata) = 'object')
);

-- =========================================================
-- 2. OCCUPATIONS
-- =========================================================

CREATE TABLE IF NOT EXISTS knowledge.occupations (
    id TEXT PRIMARY KEY,
    source_id TEXT NOT NULL
        REFERENCES knowledge.sources(id),
    external_id TEXT NOT NULL,
    title TEXT NOT NULL,
    normalized_title TEXT NOT NULL,
    description TEXT,
    classification_code TEXT,
    isco_group TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,

    UNIQUE (source_id, external_id),
    CHECK (LENGTH(TRIM(title)) > 0),
    CHECK (LENGTH(TRIM(normalized_title)) > 0),
    CHECK (jsonb_typeof(metadata) = 'object')
);

-- =========================================================
-- 3. OCCUPATION ALIASES
-- =========================================================

CREATE TABLE IF NOT EXISTS knowledge.occupation_aliases (
    occupation_id TEXT NOT NULL
        REFERENCES knowledge.occupations(id)
        ON DELETE CASCADE,
    alias TEXT NOT NULL,
    normalized_alias TEXT NOT NULL,
    alias_type TEXT NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,

    PRIMARY KEY (
        occupation_id,
        normalized_alias,
        alias_type
    ),

    CHECK (
        alias_type IN (
            'preferred',
            'alternative',
            'short',
            'reported',
            'hidden',
            'regional'
        )
    ),
    CHECK (LENGTH(TRIM(normalized_alias)) > 0),
    CHECK (jsonb_typeof(metadata) = 'object')
);

-- =========================================================
-- 4. SKILLS AND COMPETENCIES
-- =========================================================

CREATE TABLE IF NOT EXISTS knowledge.skills (
    id TEXT PRIMARY KEY,
    source_id TEXT NOT NULL
        REFERENCES knowledge.sources(id),
    external_id TEXT NOT NULL,
    label TEXT NOT NULL,
    normalized_label TEXT NOT NULL,
    skill_type TEXT NOT NULL,
    reuse_level TEXT,
    description TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,

    UNIQUE (source_id, external_id),
    CHECK (LENGTH(TRIM(label)) > 0),
    CHECK (LENGTH(TRIM(normalized_label)) > 0),
    CHECK (jsonb_typeof(metadata) = 'object')
);

-- =========================================================
-- 5. SKILL ALIASES
-- =========================================================

CREATE TABLE IF NOT EXISTS knowledge.skill_aliases (
    skill_id TEXT NOT NULL
        REFERENCES knowledge.skills(id)
        ON DELETE CASCADE,
    alias TEXT NOT NULL,
    normalized_alias TEXT NOT NULL,
    alias_type TEXT NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,

    PRIMARY KEY (
        skill_id,
        normalized_alias,
        alias_type
    ),

    CHECK (
        alias_type IN (
            'preferred',
            'alternative',
            'hidden',
            'abbreviation',
            'regional'
        )
    ),
    CHECK (LENGTH(TRIM(normalized_alias)) > 0),
    CHECK (jsonb_typeof(metadata) = 'object')
);

-- =========================================================
-- 6. CLASSIFICATION GROUPS
-- =========================================================

CREATE TABLE IF NOT EXISTS knowledge.groups (
    id TEXT PRIMARY KEY,
    source_id TEXT NOT NULL
        REFERENCES knowledge.sources(id),
    external_id TEXT NOT NULL,
    group_type TEXT NOT NULL,
    label TEXT NOT NULL,
    code TEXT,
    description TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,

    UNIQUE (source_id, external_id),

    CHECK (
        group_type IN (
            'occupation',
            'skill',
            'technology',
            'competency'
        )
    ),
    CHECK (jsonb_typeof(metadata) = 'object')
);

-- =========================================================
-- 7. OCCUPATION-SKILL RELATIONSHIPS
-- =========================================================

CREATE TABLE IF NOT EXISTS knowledge.occupation_skills (
    occupation_id TEXT NOT NULL
        REFERENCES knowledge.occupations(id)
        ON DELETE CASCADE,
    skill_id TEXT NOT NULL
        REFERENCES knowledge.skills(id)
        ON DELETE CASCADE,
    source_id TEXT NOT NULL
        REFERENCES knowledge.sources(id),
    relation_type TEXT NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,

    PRIMARY KEY (
        occupation_id,
        skill_id,
        source_id,
        relation_type
    ),

    CHECK (
        relation_type IN (
            'essential',
            'optional',
            'software',
            'competency',
            'knowledge',
            'regional'
        )
    ),
    CHECK (jsonb_typeof(metadata) = 'object')
);

-- =========================================================
-- 8. OCCUPATIONAL TASKS
-- =========================================================

CREATE TABLE IF NOT EXISTS knowledge.tasks (
    id TEXT PRIMARY KEY,
    occupation_id TEXT NOT NULL
        REFERENCES knowledge.occupations(id)
        ON DELETE CASCADE,
    source_id TEXT NOT NULL
        REFERENCES knowledge.sources(id),
    external_id TEXT NOT NULL,
    task_text TEXT NOT NULL,
    task_type TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,

    UNIQUE (occupation_id, source_id, external_id),
    CHECK (LENGTH(TRIM(task_text)) > 0),
    CHECK (jsonb_typeof(metadata) = 'object')
);

-- =========================================================
-- 9. OCCUPATIONAL RATINGS
-- =========================================================

CREATE TABLE IF NOT EXISTS knowledge.ratings (
    id TEXT PRIMARY KEY,
    occupation_id TEXT NOT NULL
        REFERENCES knowledge.occupations(id)
        ON DELETE CASCADE,
    source_id TEXT NOT NULL
        REFERENCES knowledge.sources(id),
    skill_id TEXT
        REFERENCES knowledge.skills(id)
        ON DELETE CASCADE,
    domain TEXT NOT NULL,
    element_id TEXT NOT NULL,
    element_name TEXT NOT NULL,
    scale_id TEXT NOT NULL,
    scale_name TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT '',
    data_value NUMERIC,
    scale_min NUMERIC,
    scale_max NUMERIC,
    sample_size INTEGER,
    suppressed BOOLEAN NOT NULL DEFAULT FALSE,
    not_relevant BOOLEAN NOT NULL DEFAULT FALSE,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,

    UNIQUE (
        occupation_id,
        source_id,
        domain,
        element_id,
        scale_id,
        category
    ),

    CHECK (
        scale_min IS NULL
        OR scale_max IS NULL
        OR scale_max >= scale_min
    ),
    CHECK (
        sample_size IS NULL
        OR sample_size >= 0
    ),
    CHECK (jsonb_typeof(metadata) = 'object')
);

-- =========================================================
-- 10. REGIONAL MARKET ADAPTATIONS
-- =========================================================

CREATE TABLE IF NOT EXISTS knowledge.market_overrides (
    id TEXT PRIMARY KEY,
    occupation_id TEXT NOT NULL
        REFERENCES knowledge.occupations(id)
        ON DELETE CASCADE,
    skill_id TEXT
        REFERENCES knowledge.skills(id)
        ON DELETE CASCADE,
    market TEXT NOT NULL,
    career_level TEXT NOT NULL DEFAULT 'all',
    override_type TEXT NOT NULL,
    label TEXT NOT NULL,
    rationale TEXT NOT NULL,
    evidence_url TEXT,
    review_status TEXT NOT NULL DEFAULT 'draft',
    reviewed_at TIMESTAMPTZ,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,

    CHECK (market IN ('IN', 'AE')),
    CHECK (
        career_level IN (
            'all',
            'fresher',
            'experienced'
        )
    ),
    CHECK (
        override_type IN (
            'title',
            'skill',
            'qualification',
            'certification',
            'guidance'
        )
    ),
    CHECK (
        review_status IN (
            'draft',
            'verified',
            'rejected'
        )
    ),
    CHECK (
        review_status <> 'verified'
        OR (
            reviewed_at IS NOT NULL
            AND evidence_url IS NOT NULL
            AND LENGTH(TRIM(evidence_url)) > 0
        )
    ),
    CHECK (jsonb_typeof(metadata) = 'object')
);

-- =========================================================
-- 11. CROSS-SOURCE OCCUPATION MAPPINGS
-- =========================================================

CREATE TABLE IF NOT EXISTS knowledge.occupation_mappings (
    from_occupation_id TEXT NOT NULL
        REFERENCES knowledge.occupations(id)
        ON DELETE CASCADE,
    to_occupation_id TEXT NOT NULL
        REFERENCES knowledge.occupations(id)
        ON DELETE CASCADE,
    mapping_type TEXT NOT NULL,
    confidence NUMERIC(5, 4),
    evidence TEXT,
    review_status TEXT NOT NULL DEFAULT 'draft',
    reviewed_at TIMESTAMPTZ,

    PRIMARY KEY (
        from_occupation_id,
        to_occupation_id
    ),

    CHECK (
        from_occupation_id <> to_occupation_id
    ),
    CHECK (
        mapping_type IN (
            'equivalent',
            'broader',
            'narrower',
            'related'
        )
    ),
    CHECK (
        confidence IS NULL
        OR confidence BETWEEN 0 AND 1
    ),
    CHECK (
        review_status IN (
            'draft',
            'verified',
            'rejected'
        )
    ),
    CHECK (
        review_status <> 'verified'
        OR (
            reviewed_at IS NOT NULL
            AND evidence IS NOT NULL
            AND LENGTH(TRIM(evidence)) > 0
        )
    )
);

-- =========================================================
-- 12. KNOWLEDGE HIERARCHY
-- =========================================================

CREATE TABLE IF NOT EXISTS knowledge.hierarchy (
    source_id TEXT NOT NULL
        REFERENCES knowledge.sources(id),
    child_id TEXT NOT NULL,
    child_type TEXT NOT NULL,
    parent_id TEXT NOT NULL,
    parent_type TEXT NOT NULL,
    relation_type TEXT NOT NULL DEFAULT 'broader',
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,

    PRIMARY KEY (
        source_id,
        child_id,
        child_type,
        parent_id,
        parent_type,
        relation_type
    ),

    CHECK (
        child_type IN (
            'occupation',
            'skill',
            'group'
        )
    ),
    CHECK (
        parent_type IN (
            'occupation',
            'skill',
            'group'
        )
    ),
    CHECK (
        child_id <> parent_id
        OR child_type <> parent_type
    ),
    CHECK (jsonb_typeof(metadata) = 'object')
);

-- =========================================================
-- LOOKUP INDEXES
-- =========================================================

CREATE INDEX IF NOT EXISTS idx_knowledge_occupation_title
    ON knowledge.occupations(normalized_title);

CREATE INDEX IF NOT EXISTS idx_knowledge_occupation_source
    ON knowledge.occupations(source_id);

CREATE INDEX IF NOT EXISTS idx_knowledge_occupation_isco
    ON knowledge.occupations(isco_group);

CREATE INDEX IF NOT EXISTS idx_knowledge_occupation_alias
    ON knowledge.occupation_aliases(normalized_alias);

CREATE INDEX IF NOT EXISTS idx_knowledge_skill_label
    ON knowledge.skills(normalized_label);

CREATE INDEX IF NOT EXISTS idx_knowledge_skill_source
    ON knowledge.skills(source_id);

CREATE INDEX IF NOT EXISTS idx_knowledge_skill_type
    ON knowledge.skills(skill_type);

CREATE INDEX IF NOT EXISTS idx_knowledge_skill_alias
    ON knowledge.skill_aliases(normalized_alias);

CREATE INDEX IF NOT EXISTS idx_knowledge_skill_occupations
    ON knowledge.occupation_skills(skill_id);

CREATE INDEX IF NOT EXISTS idx_knowledge_occupation_relations
    ON knowledge.occupation_skills(
        occupation_id,
        relation_type
    );

CREATE INDEX IF NOT EXISTS idx_knowledge_tasks_occupation
    ON knowledge.tasks(occupation_id);

CREATE INDEX IF NOT EXISTS idx_knowledge_ratings_occupation
    ON knowledge.ratings(occupation_id, domain);

CREATE INDEX IF NOT EXISTS idx_knowledge_market_lookup
    ON knowledge.market_overrides(
        occupation_id,
        market,
        career_level,
        review_status
    );

CREATE INDEX IF NOT EXISTS idx_knowledge_mapping_reverse
    ON knowledge.occupation_mappings(to_occupation_id);

CREATE INDEX IF NOT EXISTS idx_knowledge_hierarchy_child
    ON knowledge.hierarchy(child_type, child_id);

CREATE INDEX IF NOT EXISTS idx_knowledge_hierarchy_parent
    ON knowledge.hierarchy(parent_type, parent_id);

-- =========================================================
-- SECURITY
-- =========================================================

ALTER TABLE knowledge.sources
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE knowledge.occupations
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE knowledge.occupation_aliases
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE knowledge.skills
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE knowledge.skill_aliases
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE knowledge.groups
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE knowledge.occupation_skills
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE knowledge.tasks
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE knowledge.ratings
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE knowledge.market_overrides
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE knowledge.occupation_mappings
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE knowledge.hierarchy
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON ALL TABLES
    IN SCHEMA knowledge FROM PUBLIC;

ALTER DEFAULT PRIVILEGES IN SCHEMA knowledge
    REVOKE ALL ON TABLES FROM PUBLIC;

COMMIT;
