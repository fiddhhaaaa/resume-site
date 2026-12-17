import postgres from "postgres";

type DatabaseConnection = ReturnType<typeof postgres>;

const g = globalThis as unknown as {
  __sql?: DatabaseConnection;
  __knowledgeSql?: DatabaseConnection;
};

/**
 * Application database:
 * Reports, customers, orders, payments,
 * service requests and scoring cache.
 */
export function db(): DatabaseConnection {
  if (!g.__sql) {
    const url = process.env.DATABASE_URL;

    if (!url) {
      throw new Error("DATABASE_URL is not set");
    }

    g.__sql = postgres(url, {
      ssl: "require",
      prepare: false,
      max: 1,
      idle_timeout: 20,
    });
  }

  return g.__sql;
}

/**
 * Dedicated occupational knowledge database:
 * O*NET, ESCO, occupations, skills,
 * aliases, ratings and hierarchies.
 */
export function knowledgeDb(): DatabaseConnection {
  if (!g.__knowledgeSql) {
    const url = process.env.KNOWLEDGE_DATABASE_URL;

    if (!url) {
      throw new Error(
        "KNOWLEDGE_DATABASE_URL is not set"
      );
    }

    g.__knowledgeSql = postgres(url, {
      ssl: "require",
      prepare: false,
      max: 1,
      idle_timeout: 20,
      connect_timeout: 15,
    });
  }

  return g.__knowledgeSql;
}