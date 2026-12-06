export const KNOWLEDGE_CONFIG = {
  version: "1.0.0",

  sources: {
    esco: "esco-1.2.1",
    onet: "onet-31.0",
  },

  supportedMarkets: ["IN", "AE"],

  lookup: {
    defaultLimit: 20,
    maximumLimit: 100,
    maximumQueryLength: 200,
    maximumBatchTerms: 100,
    maximumProfileRecords: 1000,
  },

  attribution: {
    esco:
      "This service uses the ESCO classification of the European Commission.",

    onet:
      "Adapted from the O*NET 31.0 Database, U.S. Department of Labor, Employment and Training Administration.",

    adaptation:
      "Occupational information has been normalized and adapted by Posting Global. Source classifications do not represent mandatory hiring requirements in India or the UAE.",
  },
} as const;

export type KnowledgeMarket =
  (typeof KNOWLEDGE_CONFIG.supportedMarkets)[number];

export type KnowledgeSource =
  (typeof KNOWLEDGE_CONFIG.sources)[keyof
    typeof KNOWLEDGE_CONFIG.sources];
