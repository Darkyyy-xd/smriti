/**
 * server/curriculum.ts
 * -------------------------------------------------------------------------
 * Re-exports taxonomy and item bank utilities.
 * The old 9-problem list, hardcoded sample names, and batchCountHint have been
 * replaced by Postgres-backed `misconception_taxonomy` (20 Madhyamik errors)
 * and `item_bank` (320 tagged MCQs per topic = 1,600 total).
 */

export { DEFAULT_BATCH_ID as BATCH_SPACE_ID, INITIAL_TAXONOMY, TAXONOMY_MAP, REVIEW_CONFIDENCE_THRESHOLD } from './taxonomy.js';
export { buildFullItemBank, getItemBankSummary, ITEMS_PER_TOPIC } from './itemBank.js';
export type {
  BilingualText,
  Language,
  MisconceptionDef,
  ProblemDef,
  ProblemOption,
  UserRole,
} from './types.js';
