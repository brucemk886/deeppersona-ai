import { relationshipQuestions } from '@/lib/relationship-content';
import { answerRecords } from '@/lib/admin-answer-records';
import { ASTRO_TEST_ID, astroQuestionPrompt } from '@/lib/astro';
import { ensureTrafficSchema } from './traffic-store';
import { productionSession } from './traffic-stats';
import {
  ATTACHMENT_TEST_ID,
  defaultQuestions,
  defaultTests,
  FULL_REPORT_PRICE_CENTS,
} from "@/lib/quiz-content";
import { catalogOption, catalogQuestion, managedOption } from "@/lib/public-quiz";
import { env } from "cloudflare:workers";
import {
  normalizePresentationMode,
  type QuizOption,
  type AffiliateProduct,
  type QuizQuestion,
  type QuizTest,
  type ResultProfile,
  type TraitKey,
} from "@/lib/quiz";
import {
  adminStatsTimePredicate,
  completeAdminStatsSeries,
  isHourlyAdminStatsRange,
  resolveAdminStatsRange,
} from "@/lib/admin-stats-range";
import { INNER_DIMENSIONS, TEST_DIMENSIONS, type InnerDimensionId, type InnerProfileSummary } from "@/lib/inner-map";
import {
  isRelationshipType,
  type RelationshipNode,
  type RelationshipType,
} from "@/lib/relationship-network";

type RuntimeEnv = {
  CHECKOUT_RATE_LIMIT?: { limit: (input: { key: string }) => Promise<{ success: boolean }> };
  ADMIN_EMAILS?: string;
  ADMIN_PASSWORD?: string;
  ADMIN_SESSION_SECRET?: string;
  ADMIN_USERNAME?: string;
  CONTENT_SYNC_API_KEY?: string;
  DEEPSEEK_API_KEY?: string;
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  PAYMENT_PROVIDER?: string;
  LEMONSQUEEZY_API_KEY?: string;
  LEMONSQUEEZY_WEBHOOK_SECRET?: string;
  LEMONSQUEEZY_STORE_ID?: string;
  LEMONSQUEEZY_VARIANT_ID?: string;
  LEMONSQUEEZY_DEEP_VARIANT_ID?: string;
  LEMONSQUEEZY_TEST_MODE?: string;
  APP_URL?: string;
  RESEND_API_KEY?: string;
  BEEHIIV_API_KEY?: string;
  BEEHIIV_PUBLICATION_ID?: string;
  RESEND_WEBHOOK_SECRET?: string;
  REPORT_EMAIL_FROM?: string;
  DB?: D1Database;
};

type QuestionRow = {
  active: number;
  atlas_path: string;
  id: string;
  kicker: string;
  options_json: string;
  report_config_json?: string | null;
  position: number;
  prompt: string;
  test_id: string;
};

type TestRow = {
  home_json?: string | null;
  accent: string;
  active: number;
  cover_atlas_path: string;
  description: string;
  featured: number;
  report_price_cents: number;
  presentation_mode?: string | null;
  id: string;
  kicker: string;
  position: number;
  question_count?: number;
  results_json: string;
  title: string;
};

type AffiliateProductRow = {
  id: string;
  name: string;
  description: string;
  url: string;
  button_label: string;
  active: number;
  position: number;
};
type RelationshipRow = {
  id: string;
  nickname: string;
  relationship_type: string;
  reflection_count: number;
  dimensions: string | null;
  last_reflection_at: string | null;
};

let schemaReady: Promise<void> | undefined;
let catalogReady: Promise<void> | undefined;

export function getRuntimeEnv(): RuntimeEnv {
  return env as unknown as RuntimeEnv;
}

export function getD1(): D1Database {
  const db = getRuntimeEnv().DB;
  if (!db) throw new Error("D1 binding `DB` is unavailable.");
  return db;
}

async function createSchema(): Promise<void> {
  const db = getD1();
  await db.batch([
    db.prepare("CREATE TABLE IF NOT EXISTS quiz_home_covers (test_id TEXT PRIMARY KEY, image_id TEXT NOT NULL UNIQUE, bytes BLOB NOT NULL)"),
    db.prepare(`CREATE TABLE IF NOT EXISTS quiz_catalog_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      seed_defaults INTEGER NOT NULL DEFAULT 0
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS blog_catalog_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      seed_defaults INTEGER NOT NULL DEFAULT 0
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS blog_posts (
      slug TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      excerpt TEXT NOT NULL,
      body TEXT NOT NULL,
      published_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      read_minutes INTEGER NOT NULL DEFAULT 5,
      primary_test_id TEXT NOT NULL DEFAULT 'attachment-style',
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`),
    db.prepare("CREATE TABLE IF NOT EXISTS admin_deleted_leads (session_id TEXT PRIMARY KEY, deleted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)"),
    db.prepare(`CREATE TABLE IF NOT EXISTS affiliate_products (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      url TEXT NOT NULL,
      button_label TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      position INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`),    db.prepare(`CREATE TABLE IF NOT EXISTS quiz_tests (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      kicker TEXT NOT NULL,
      description TEXT NOT NULL,
      cover_atlas_path TEXT NOT NULL,
      accent TEXT NOT NULL DEFAULT '#214c3c',
      results_json TEXT NOT NULL,
      position INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      featured INTEGER NOT NULL DEFAULT 0,
      report_price_cents INTEGER NOT NULL DEFAULT ${FULL_REPORT_PRICE_CENTS},
      presentation_mode TEXT NOT NULL DEFAULT 'image',
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS quiz_questions (
      id TEXT PRIMARY KEY,
      test_id TEXT NOT NULL DEFAULT 'legacy-instinctive-style',
      kicker TEXT NOT NULL,
      prompt TEXT NOT NULL,
      atlas_path TEXT NOT NULL,
      options_json TEXT NOT NULL,
      report_config_json TEXT,
      position INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS quiz_profiles (
      id TEXT PRIMARY KEY,
      email TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS relationship_nodes (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      nickname TEXT NOT NULL,
      relationship_type TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS relationship_reflections (
      id TEXT PRIMARY KEY,
      relationship_id TEXT NOT NULL,
      session_id TEXT,
      test_id TEXT NOT NULL,
      dimension_id TEXT NOT NULL,
      result_type TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS quiz_sessions (
      id TEXT PRIMARY KEY,
      profile_id TEXT,
      test_id TEXT,
      email TEXT,
      marketing_consent INTEGER NOT NULL DEFAULT 0,
      answers_json TEXT,
      result_type TEXT,
      source TEXT,
      campaign TEXT,
      current_step INTEGER NOT NULL DEFAULT 0,
      started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      completed_at TEXT
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS quiz_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT NOT NULL,
      event_name TEXT NOT NULL,
      step INTEGER NOT NULL DEFAULT 0,
      source TEXT,
      question_id TEXT,
      option_label TEXT,
      test_id TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`),
  ]);

  await db.prepare("ALTER TABLE quiz_questions ADD COLUMN report_config_json TEXT").run().catch((error: unknown) => {
    if (!(error instanceof Error) || !/duplicate column name/i.test(error.message)) throw error;
  });
  await db.prepare(`CREATE TABLE IF NOT EXISTS quiz_report_templates (
    version TEXT PRIMARY KEY, revision INTEGER NOT NULL, content_json TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`).run();
  await db.prepare(`ALTER TABLE quiz_tests ADD COLUMN report_price_cents INTEGER NOT NULL DEFAULT ${FULL_REPORT_PRICE_CENTS}`).run().catch((error: unknown) => {
    if (!(error instanceof Error) || !/duplicate column name/i.test(error.message)) throw error;
  });
  await db.prepare("ALTER TABLE quiz_tests ADD COLUMN presentation_mode TEXT NOT NULL DEFAULT 'image'").run().catch((error: unknown) => {
    if (!(error instanceof Error) || !/duplicate column name/i.test(error.message)) throw error;
  });
  await db.prepare("ALTER TABLE quiz_tests ADD COLUMN home_json TEXT").run().catch((error: unknown) => {
    if (!(error instanceof Error) || !/duplicate column name/i.test(error.message)) throw error;
  });
  await db.prepare("ALTER TABLE quiz_sessions ADD COLUMN profile_id TEXT").run().catch((error: unknown) => {
    if (!(error instanceof Error) || !/duplicate column name/i.test(error.message)) throw error;
  });
  await db.prepare(`CREATE TABLE IF NOT EXISTS quiz_catalog_migrations (
    id TEXT PRIMARY KEY,
    applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`).run();

  await db.batch([
    db.prepare("CREATE INDEX IF NOT EXISTS affiliate_products_active_idx ON affiliate_products(active, position)"),
    db.prepare("CREATE INDEX IF NOT EXISTS blog_posts_published_idx ON blog_posts(active, published_at)"),
    db.prepare("CREATE INDEX IF NOT EXISTS quiz_questions_test_idx ON quiz_questions(test_id)"),
    db.prepare("CREATE INDEX IF NOT EXISTS quiz_events_session_idx ON quiz_events(session_id)"),
    db.prepare("CREATE INDEX IF NOT EXISTS quiz_events_name_idx ON quiz_events(event_name)"),
    db.prepare("CREATE INDEX IF NOT EXISTS quiz_events_question_idx ON quiz_events(question_id)"),
    db.prepare("CREATE INDEX IF NOT EXISTS quiz_events_test_idx ON quiz_events(test_id)"),
    db.prepare("CREATE INDEX IF NOT EXISTS quiz_profiles_email_idx ON quiz_profiles(email)"),
    db.prepare("CREATE INDEX IF NOT EXISTS relationship_nodes_profile_idx ON relationship_nodes(profile_id)"),
    db.prepare("CREATE INDEX IF NOT EXISTS relationship_reflections_relationship_idx ON relationship_reflections(relationship_id)"),
    db.prepare("CREATE INDEX IF NOT EXISTS relationship_reflections_session_idx ON relationship_reflections(session_id)"),
    db.prepare("CREATE INDEX IF NOT EXISTS quiz_sessions_profile_idx ON quiz_sessions(profile_id)"),
    db.prepare("CREATE INDEX IF NOT EXISTS quiz_sessions_email_idx ON quiz_sessions(email)"),
    db.prepare("CREATE INDEX IF NOT EXISTS quiz_sessions_test_idx ON quiz_sessions(test_id)"),
  ]);
}

export async function ensureQuizSchema(): Promise<void> {
  schemaReady ??= createSchema().catch((error) => {
    schemaReady = undefined;
    throw error;
  });
  await schemaReady;
}

function rowToQuestion(row: QuestionRow): QuizQuestion {
  const parsedOptions = JSON.parse(row.options_json) as Partial<QuizOption>[];

  return {
    id: row.id,
    testId: row.test_id,
    kicker: row.kicker,
    prompt: row.prompt,
    atlasPath: row.atlas_path,
    options: parsedOptions.map((option, index) => managedOption(option, index)),
    ...(row.report_config_json ? { reportConfig: JSON.parse(row.report_config_json) } : {}),
    position: row.position,
    active: Boolean(row.active),
  };
}

function rowToTest(row: TestRow): QuizTest {
  return {
    id: row.id,
    title: row.title,
    kicker: row.kicker,
    description: row.description,
    coverAtlasPath: row.cover_atlas_path,
    home: row.home_json ? JSON.parse(row.home_json) : undefined,
    accent: row.accent,
    results: JSON.parse(row.results_json) as Record<TraitKey, ResultProfile>,
    position: row.position,
    active: Boolean(row.active),
    featured: Boolean(row.featured),
    reportPriceCents: Number(row.report_price_cents ?? FULL_REPORT_PRICE_CENTS),
    presentationMode: normalizePresentationMode(row.presentation_mode),
    questionCount: Number(row.question_count ?? 0),
  };
}


function rowToAffiliateProduct(row: AffiliateProductRow): AffiliateProduct {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    url: row.url,
    buttonLabel: row.button_label,
    active: Boolean(row.active),
    position: Number(row.position),
  };
}

export async function listAffiliateProducts(includeInactive = false): Promise<AffiliateProduct[]> {
  await ensureQuizSchema();
  const where = includeInactive ? "" : "WHERE active = 1";
  const result = await getD1().prepare(`SELECT * FROM affiliate_products ${where} ORDER BY position, id`).all<AffiliateProductRow>();
  return result.results.map(rowToAffiliateProduct);
}

export async function saveAffiliateProduct(product: AffiliateProduct): Promise<void> {
  await ensureQuizSchema();
  await getD1().prepare(`INSERT INTO affiliate_products
    (id, name, description, url, button_label, active, position, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      description = excluded.description,
      url = excluded.url,
      button_label = excluded.button_label,
      active = excluded.active,
      position = excluded.position,
      updated_at = CURRENT_TIMESTAMP`)
    .bind(product.id, product.name, product.description, product.url, product.buttonLabel, product.active ? 1 : 0, product.position)
    .run();
}

export async function deleteAffiliateProduct(id: string): Promise<void> {
  await ensureQuizSchema();
  await getD1().prepare("DELETE FROM affiliate_products WHERE id = ?").bind(id).run();
}
// Defaults initialize a new database only. An existing catalog belongs to the admin,
// including missing/deleted rows. Never reconcile it with source code on reads.
async function initializeCatalog(): Promise<void> {
  const db = getD1();
  if (await db.prepare("SELECT id FROM quiz_catalog_state WHERE id = 1").first()) return;

  // D1 batches are atomic. Concurrent first requests cannot seed again after a
  // different isolate has adopted/initialized the catalog, even if it is empty.
  await db.batch([
    db.prepare(`INSERT OR IGNORE INTO quiz_catalog_state (id, seed_defaults)
      SELECT 1, NOT EXISTS (SELECT 1 FROM quiz_tests) AND NOT EXISTS (SELECT 1 FROM quiz_questions)`),
    ...defaultTests.map((test) =>
      db.prepare(`INSERT OR IGNORE INTO quiz_tests
        (id, title, kicker, description, cover_atlas_path, accent, results_json, position, active, featured, report_price_cents, presentation_mode)
        SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
        WHERE (SELECT seed_defaults FROM quiz_catalog_state WHERE id = 1) = 1`)
        .bind(test.id, test.title, test.kicker, test.description, test.coverAtlasPath, test.accent, JSON.stringify(test.results ?? {}), test.position, test.active ? 1 : 0, test.featured ? 1 : 0, test.reportPriceCents, normalizePresentationMode(test.presentationMode)),
    ),
    db.prepare(`INSERT OR IGNORE INTO quiz_tests
      (id,title,kicker,description,cover_atlas_path,results_json,position,active,featured,report_price_cents,presentation_mode,home_json)
      SELECT 'astro-reading','Are they into you?','Zodiac','Explore love and zodiac compatibility.','','{}',100,1,0,499,'text','{"category":"Zodiac","cover":16,"banner":true}'
      WHERE (SELECT seed_defaults FROM quiz_catalog_state WHERE id = 1) = 1`),
    db.prepare(`INSERT OR IGNORE INTO quiz_tests
      (id,title,kicker,description,cover_atlas_path,results_json,position,active,featured,report_price_cents,presentation_mode,home_json)
      SELECT 'love-elimination','10-Card Love Cut','Love','All 10 partner traits enter 4 at a time. Cut 9 until 1 survives, then face 3 counter-attacks.','','{}',101,1,1,999,'text','{"category":"Love","cover":2,"banner":true}'
      WHERE (SELECT seed_defaults FROM quiz_catalog_state WHERE id = 1) = 1`),
    db.prepare(`INSERT OR IGNORE INTO quiz_tests
      (id,title,kicker,description,cover_atlas_path,results_json,position,active,featured,report_price_cents,presentation_mode,home_json)
      SELECT 'life-elimination','10-Card Life Cut','Personality','All 10 life upgrades enter 4 at a time. Cut 9 until 1 survives, then face 3 devil''s deals.','','{}',102,1,1,499,'text','{"category":"Personality","cover":7,"banner":true}'
      WHERE (SELECT seed_defaults FROM quiz_catalog_state WHERE id = 1) = 1`),
    db.prepare(`INSERT OR IGNORE INTO quiz_tests
      (id,title,kicker,description,cover_atlas_path,results_json,position,active,featured,report_price_cents,presentation_mode,home_json)
      SELECT 'attachment-trigger','Attachment Trigger Cut','Love','Cross out the relationship moments you can handle until only the ONE trigger that exposes your attachment style survives.','','{}',103,1,1,999,'text','{"category":"Love","cover":3,"banner":true}'
      WHERE (SELECT seed_defaults FROM quiz_catalog_state WHERE id = 1) = 1`),
    db.prepare(`INSERT OR IGNORE INTO quiz_tests
      (id,title,kicker,description,cover_atlas_path,results_json,position,active,featured,report_price_cents,presentation_mode,home_json)
      SELECT 'avoidant-scenes','Avoidant or Anxious? 6-Scene Quiz','Love','Six real relationship scenes. Tap your gut reaction photo — reveal if you lean Avoidant, Anxious, Fearful-Avoidant, or Secure.','','{}',104,1,1,999,'text','{"category":"Love","cover":4,"banner":true}'
      WHERE (SELECT seed_defaults FROM quiz_catalog_state WHERE id = 1) = 1`),
    ...defaultQuestions.map((question) =>
      db.prepare(`INSERT OR IGNORE INTO quiz_questions
        (id, test_id, kicker, prompt, atlas_path, options_json, position, active)
        SELECT ?, ?, ?, ?, ?, ?, ?, ?
        WHERE (SELECT seed_defaults FROM quiz_catalog_state WHERE id = 1) = 1`)
        .bind(question.id, question.testId, question.kicker, question.prompt, question.atlasPath, JSON.stringify(question.options), question.position, question.active ? 1 : 0),
    ),
    db.prepare("UPDATE quiz_catalog_state SET seed_defaults = 0 WHERE id = 1"),
  ]);
}

const ATTACHMENT_V12_MIGRATION = "attachment-v12-text-2026-09";
const ATTACHMENT_V12_EN_MIGRATION = "attachment-v12-en-2026-09";

async function catalogMigrationApplied(id: string): Promise<boolean> {
  const applied = await getD1().prepare("SELECT id FROM quiz_catalog_migrations WHERE id = ?")
    .bind(id)
    .first();
  return Boolean(applied);
}

const STRIP_CANNED_READINGS = "strip-canned-option-readings-2026-09";

async function applyScopedCatalogMigrations(): Promise<void> {
  await applyAttachmentV12TextMigration();
  await applyAttachmentEnglishBankMigration();
  await applyStripCannedReadingsMigration();
}

async function applyStripCannedReadingsMigration(): Promise<void> {
  if (await catalogMigrationApplied(STRIP_CANNED_READINGS)) return;
  const db = getD1();
  const rows = await db.prepare("SELECT id, options_json FROM quiz_questions").all<{ id: string; options_json: string }>();
  const updates = [];
  for (const row of rows.results) {
    const parsed = JSON.parse(row.options_json) as Partial<QuizOption>[];
    if (!parsed.some((option) => option.microcopy || option.meaning || option.projection)) continue;
    updates.push(
      db.prepare("UPDATE quiz_questions SET options_json = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
        .bind(JSON.stringify(parsed.map((option, index) => catalogOption(option, index))), row.id),
    );
  }
  if (updates.length) await db.batch(updates);
  await db.prepare("INSERT OR IGNORE INTO quiz_catalog_migrations (id) VALUES (?)")
    .bind(STRIP_CANNED_READINGS)
    .run();
}

async function applyAttachmentV12TextMigration(): Promise<void> {
  const db = getD1();
  if (await catalogMigrationApplied(ATTACHMENT_V12_MIGRATION)) return;
  if (await db.prepare("SELECT id FROM quiz_questions WHERE id LIKE 'attachment-style-launch-v1-q%' LIMIT 1").first()) {
    await db.prepare("INSERT OR IGNORE INTO quiz_catalog_migrations (id) VALUES (?)").bind(ATTACHMENT_V12_MIGRATION).run();
    return;
  }

  const existing = await db.prepare("SELECT id FROM quiz_tests WHERE id = ?")
    .bind(ATTACHMENT_TEST_ID)
    .first();
  if (!existing) {
    await db.prepare("INSERT OR IGNORE INTO quiz_catalog_migrations (id) VALUES (?)")
      .bind(ATTACHMENT_V12_MIGRATION)
      .run();
    return;
  }

  // Freeze the historical migration; changing today's seeds must not expand its scope.
  const attachment = { ...defaultTests.find(test => test.id === ATTACHMENT_TEST_ID)!, title: "Attachment Style Quiz: 20 Real First-Reaction Moments", kicker: "Free · 20 first-reaction questions", description: "Think about the relationship that hurt you most. Don't pick the polished, mature answer. Pick the first reaction your body actually has.", presentationMode: "text" as const };
  const questions = relationshipQuestions.map(catalogQuestion);
  if (!attachment || !questions.length) return;

  await db.batch([
    db.prepare(`UPDATE quiz_tests
      SET title = ?, kicker = ?, description = ?, presentation_mode = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?`)
      .bind(attachment.title, attachment.kicker, attachment.description, normalizePresentationMode(attachment.presentationMode), ATTACHMENT_TEST_ID),
    ...questions.map((question) =>
      db.prepare(`INSERT INTO quiz_questions
        (id, test_id, kicker, prompt, atlas_path, options_json, position, active, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
        ON CONFLICT(id) DO UPDATE SET
          test_id = excluded.test_id,
          kicker = excluded.kicker,
          prompt = excluded.prompt,
          atlas_path = excluded.atlas_path,
          options_json = excluded.options_json,
          position = excluded.position,
          active = excluded.active,
          updated_at = CURRENT_TIMESTAMP`)
        .bind(question.id, question.testId, question.kicker, question.prompt, question.atlasPath, JSON.stringify(question.options), question.position, question.active ? 1 : 0),
    ),
    db.prepare(`UPDATE quiz_questions SET active = 0, updated_at = CURRENT_TIMESTAMP
      WHERE test_id = ? AND id NOT IN (${questions.map(() => "?").join(",")})`)
      .bind(ATTACHMENT_TEST_ID, ...questions.map((question) => question.id)),
    db.prepare("INSERT OR IGNORE INTO quiz_catalog_migrations (id) VALUES (?)")
      .bind(ATTACHMENT_V12_MIGRATION),
  ]);
}

async function applyAttachmentEnglishBankMigration(): Promise<void> {
  const db = getD1();
  if (await catalogMigrationApplied(ATTACHMENT_V12_EN_MIGRATION)) return;
  if (await db.prepare("SELECT id FROM quiz_questions WHERE id LIKE 'attachment-style-launch-v1-q%' LIMIT 1").first()) {
    await db.prepare("INSERT OR IGNORE INTO quiz_catalog_migrations (id) VALUES (?)").bind(ATTACHMENT_V12_EN_MIGRATION).run();
    return;
  }

  const existing = await db.prepare("SELECT id FROM quiz_tests WHERE id = ?")
    .bind(ATTACHMENT_TEST_ID)
    .first();
  if (!existing) {
    await db.prepare("INSERT OR IGNORE INTO quiz_catalog_migrations (id) VALUES (?)")
      .bind(ATTACHMENT_V12_EN_MIGRATION)
      .run();
    return;
  }

  // Freeze the historical migration; changing today's seeds must not expand its scope.
  const attachment = { ...defaultTests.find(test => test.id === ATTACHMENT_TEST_ID)!, title: "Attachment Style Quiz: 20 Real First-Reaction Moments", kicker: "Free · 20 first-reaction questions", description: "Think about the relationship that hurt you most. Don't pick the polished, mature answer. Pick the first reaction your body actually has.", presentationMode: "text" as const };
  const questions = relationshipQuestions.map(catalogQuestion);
  if (!attachment || !questions.length) return;

  await db.batch([
    db.prepare(`UPDATE quiz_tests
      SET title = ?, kicker = ?, description = ?, presentation_mode = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?`)
      .bind(attachment.title, attachment.kicker, attachment.description, normalizePresentationMode(attachment.presentationMode), ATTACHMENT_TEST_ID),
    ...questions.map((question) =>
      db.prepare(`INSERT INTO quiz_questions
        (id, test_id, kicker, prompt, atlas_path, options_json, position, active, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
        ON CONFLICT(id) DO UPDATE SET
          test_id = excluded.test_id,
          kicker = excluded.kicker,
          prompt = excluded.prompt,
          atlas_path = excluded.atlas_path,
          options_json = excluded.options_json,
          position = excluded.position,
          active = excluded.active,
          updated_at = CURRENT_TIMESTAMP`)
        .bind(question.id, question.testId, question.kicker, question.prompt, question.atlasPath, JSON.stringify(question.options), question.position, question.active ? 1 : 0),
    ),
    db.prepare("INSERT OR IGNORE INTO quiz_catalog_migrations (id) VALUES (?)")
      .bind(ATTACHMENT_V12_EN_MIGRATION),
  ]);
}

async function ensureCatalog(): Promise<void> {
  await ensureQuizSchema();
  catalogReady ??= initializeCatalog()
    .then(() => applyScopedCatalogMigrations())
    .catch((error) => {
      catalogReady = undefined;
      throw error;
    });
  await catalogReady;
}

export async function listTests(includeInactive = false): Promise<QuizTest[]> {
  await ensureCatalog();
  const where = includeInactive ? "" : "WHERE t.active = 1";
  const result = await getD1().prepare(`SELECT t.*,
      COUNT(CASE WHEN q.active = 1 THEN 1 END) AS question_count
    FROM quiz_tests t
    LEFT JOIN quiz_questions q ON q.test_id = t.id
    ${where}
    GROUP BY t.id
    ORDER BY t.position, t.id`).all<TestRow>();
  return result.results.map(rowToTest);
}

export async function saveTest(test: QuizTest): Promise<void> {
  await ensureCatalog();
  await getD1().prepare(`INSERT INTO quiz_tests
    (id, title, kicker, description, cover_atlas_path, accent, results_json, position, active, featured, report_price_cents, presentation_mode, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(id) DO UPDATE SET
      title = excluded.title,
      kicker = excluded.kicker,
      description = excluded.description,
      cover_atlas_path = excluded.cover_atlas_path,
      accent = excluded.accent,
      results_json = excluded.results_json,
      position = excluded.position,
      active = excluded.active,
      featured = excluded.featured,
      report_price_cents = excluded.report_price_cents,
      presentation_mode = excluded.presentation_mode,
      updated_at = CURRENT_TIMESTAMP`)
    .bind(test.id, test.title, test.kicker, test.description, test.coverAtlasPath, test.accent, JSON.stringify(test.results ?? {}), test.position, test.active ? 1 : 0, test.featured ? 1 : 0, test.reportPriceCents, normalizePresentationMode(test.presentationMode))
    .run();
}

export async function deleteTest(id: string): Promise<void> {
  await ensureCatalog();
  // Catalog deletion is atomic. Completed reports contain their own snapshots;
  // orders, reports, email delivery and answer records are deliberately retained.
  await getD1().batch([
    getD1().prepare("DELETE FROM quiz_home_covers WHERE test_id = ?").bind(id),
    getD1().prepare("DELETE FROM quiz_questions WHERE test_id = ?").bind(id),
    getD1().prepare("DELETE FROM quiz_tests WHERE id = ?").bind(id),
  ]);
}

export async function listQuestions(testId?: string, includeInactive = false): Promise<QuizQuestion[]> {
  await ensureCatalog();
  const filters: string[] = [];
  const values: string[] = [];
  if (!includeInactive) filters.push("q.active = 1", "t.active = 1");
  if (testId) {
    filters.push("q.test_id = ?");
    values.push(testId);
  }
  const where = filters.length ? `WHERE ${filters.join(" AND ")}` : "";
  const result = await getD1().prepare(`SELECT q.* FROM quiz_questions q
    LEFT JOIN quiz_tests t ON t.id = q.test_id
    ${where}
    ORDER BY COALESCE(t.position, 2147483647), q.test_id, q.position, q.id`).bind(...values).all<QuestionRow>();
  return result.results.map(rowToQuestion);
}

export async function saveQuestion(question: QuizQuestion): Promise<void> {
  await ensureCatalog();
  await getD1().prepare(`INSERT INTO quiz_questions
    (id, test_id, kicker, prompt, atlas_path, options_json, report_config_json, position, active, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(id) DO UPDATE SET
      test_id = excluded.test_id,
      kicker = excluded.kicker,
      prompt = excluded.prompt,
      atlas_path = excluded.atlas_path,
      options_json = excluded.options_json,
      report_config_json = excluded.report_config_json,
      position = excluded.position,
      active = excluded.active,
      updated_at = CURRENT_TIMESTAMP`)
    .bind(question.id, question.testId, question.kicker, question.prompt, question.atlasPath, JSON.stringify(question.options.map((option, index) => managedOption(option, index))), question.reportConfig ? JSON.stringify(question.reportConfig) : null, question.position, question.active ? 1 : 0)
    .run();
}

export async function deleteQuestion(id: string): Promise<void> {
  await ensureCatalog();
  await getD1().prepare("DELETE FROM quiz_questions WHERE id = ?").bind(id).run();
}

export async function recordEvent(input: {
  campaign?: string;
  eventName: string;
  optionLabel?: string;
  questionId?: string;
  sessionId: string;
  source?: string;
  step?: number;
  testId?: string;
}): Promise<void> {
  await ensureQuizSchema();
  const db = getD1();
  const step = Math.max(0, Math.floor(input.step ?? 0));
  await db.batch([
    db.prepare(`INSERT INTO quiz_sessions (id, test_id, source, campaign, current_step, started_at)
      VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(id) DO UPDATE SET
        test_id = COALESCE(excluded.test_id, quiz_sessions.test_id),
        source = COALESCE(quiz_sessions.source, excluded.source),
        campaign = COALESCE(quiz_sessions.campaign, excluded.campaign),
        current_step = MAX(quiz_sessions.current_step, excluded.current_step)`)
      .bind(input.sessionId, input.testId ?? null, input.source ?? null, input.campaign ?? null, step),
    db.prepare(`INSERT INTO quiz_events
      (session_id, event_name, step, source, question_id, option_label, test_id, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`)
      .bind(input.sessionId, input.eventName, step, input.source ?? null, input.questionId ?? null, input.optionLabel ?? null, input.testId ?? null),
  ]);
}

function rowToRelationship(row: RelationshipRow): RelationshipNode {
  const validDimensionIds = new Set(INNER_DIMENSIONS.map((dimension) => dimension.id));
  const exploredDimensionIds = (row.dimensions ?? "")
    .split(",")
    .filter((dimension): dimension is InnerDimensionId => validDimensionIds.has(dimension as InnerDimensionId));
  return {
    id: row.id,
    nickname: row.nickname,
    relationshipType: isRelationshipType(row.relationship_type) ? row.relationship_type : "other",
    reflectionCount: Number(row.reflection_count ?? 0),
    exploredDimensionIds,
    ...(row.last_reflection_at ? { lastReflectionAt: row.last_reflection_at } : {}),
  };
}

export async function listRelationships(profileId: string): Promise<RelationshipNode[]> {
  await ensureQuizSchema();
  const result = await getD1().prepare(`SELECT n.id, n.nickname, n.relationship_type,
      COUNT(r.id) AS reflection_count,
      GROUP_CONCAT(DISTINCT r.dimension_id) AS dimensions,
      MAX(r.created_at) AS last_reflection_at
    FROM relationship_nodes n
    LEFT JOIN relationship_reflections r ON r.relationship_id = n.id
    WHERE n.profile_id = ?
    GROUP BY n.id, n.nickname, n.relationship_type
    ORDER BY COALESCE(MAX(r.created_at), n.updated_at) DESC, n.created_at DESC`)
    .bind(profileId)
    .all<RelationshipRow>();
  return result.results.map(rowToRelationship);
}

export async function createRelationship(input: {
  profileId: string;
  nickname: string;
  relationshipType: RelationshipType;
}): Promise<RelationshipNode> {
  await ensureQuizSchema();
  const id = crypto.randomUUID();
  await getD1().prepare(`INSERT INTO relationship_nodes
    (id, profile_id, nickname, relationship_type, created_at, updated_at)
    VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`)
    .bind(id, input.profileId, input.nickname, input.relationshipType)
    .run();
  return {
    id,
    nickname: input.nickname,
    relationshipType: input.relationshipType,
    reflectionCount: 0,
    exploredDimensionIds: [],
  };
}
export async function getProfileSummary(profileId: string): Promise<InnerProfileSummary> {
  await ensureQuizSchema();
  const db = getD1();
  const [profile, completed] = await Promise.all([
    db.prepare("SELECT email FROM quiz_profiles WHERE id = ?").bind(profileId).first<{ email: string | null }>(),
    db.prepare(`SELECT DISTINCT test_id FROM quiz_sessions
      WHERE profile_id = ? AND completed_at IS NOT NULL AND test_id IS NOT NULL
      ORDER BY completed_at`)
      .bind(profileId)
      .all<{ test_id: string }>(),
  ]);
  return {
    completedTestIds: completed.results.map((item) => item.test_id),
    ...(profile?.email ? { email: profile.email } : {}),
  };
}

export async function submitQuiz(input: {
  report?: { id: string; snapshotJson: string; free: boolean };
  answers: Record<string, number>;
  campaign?: string;
  email: string;
  marketingConsent: boolean;
  profileId: string;
  relationshipId?: string;
  resultType: "choices";
  sessionId: string;
  source?: string;
  testId: string;
}): Promise<InnerProfileSummary> {
  await ensureQuizSchema();
  const db = getD1();
  const relationshipDimension = input.relationshipId ? TEST_DIMENSIONS[input.testId] : undefined;
  if (input.relationshipId) {
    const relationship = await db.prepare("SELECT id FROM relationship_nodes WHERE id = ? AND profile_id = ?")
      .bind(input.relationshipId, input.profileId)
      .first<{ id: string }>();
    if (!relationship) throw new Error("That relationship is not available in this profile.");
  }

  const writes = [
    db.prepare(`INSERT INTO quiz_profiles (id, email, created_at, updated_at)
      VALUES (?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
      ON CONFLICT(id) DO UPDATE SET email = excluded.email, updated_at = CURRENT_TIMESTAMP`)
      .bind(input.profileId, input.email),
    db.prepare(`INSERT INTO quiz_sessions
      (id, profile_id, test_id, email, marketing_consent, answers_json, result_type, source, campaign, current_step, completed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(id) DO UPDATE SET
        profile_id = excluded.profile_id,
        test_id = excluded.test_id,
        email = excluded.email,
        marketing_consent = excluded.marketing_consent,
        answers_json = excluded.answers_json,
        result_type = excluded.result_type,
        source = COALESCE(quiz_sessions.source, excluded.source),
        campaign = COALESCE(quiz_sessions.campaign, excluded.campaign),
        current_step = excluded.current_step,
        completed_at = CURRENT_TIMESTAMP`)
      .bind(input.sessionId, input.profileId, input.testId, input.email, input.marketingConsent ? 1 : 0, JSON.stringify(input.answers), input.resultType, input.source ?? null, input.campaign ?? null, Object.keys(input.answers).length + 1),
    db.prepare(`INSERT INTO quiz_events (session_id, event_name, step, source, test_id, created_at)
      VALUES (?, 'email_submitted', ?, ?, ?, CURRENT_TIMESTAMP)`)
      .bind(input.sessionId, Object.keys(input.answers).length + 1, input.source ?? null, input.testId),
  ];
  if (input.relationshipId && relationshipDimension) {
    writes.push(
      db.prepare(`INSERT INTO relationship_reflections
        (id, relationship_id, session_id, test_id, dimension_id, result_type, created_at)
        VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`)
        .bind(crypto.randomUUID(), input.relationshipId, input.sessionId, input.testId, relationshipDimension, input.resultType),
      db.prepare("UPDATE relationship_nodes SET updated_at = CURRENT_TIMESTAMP WHERE id = ?")
        .bind(input.relationshipId),
    );
  }
  if (input.report) {
    writes.push(db.prepare(`INSERT INTO quiz_reports (id, session_id, profile_id, test_id, email, snapshot_json, free)
      VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .bind(input.report.id, input.sessionId, input.profileId, input.testId, input.email, input.report.snapshotJson, input.report.free ? 1 : 0));
  }
  await db.batch(writes);
  return getProfileSummary(input.profileId);
}
export async function getAdminStats(rangeInput?: string | null) {
  await ensureCatalog();
  await ensureTrafficSchema();
  const db = getD1();
  const range = resolveAdminStatsRange(rangeInput);
  const sessionPredicate = adminStatsTimePredicate("s.started_at", range);
  const eventPredicate = adminStatsTimePredicate("e.created_at", range);
  const hourly = isHourlyAdminStatsRange(range);
  const seriesSql = hourly
    ? `SELECT strftime('%Y-%m-%d %H:00', s.started_at,'+8 hours') AS day, COUNT(*) AS sessions, SUM(CASE WHEN email IS NOT NULL AND s.id NOT IN (SELECT session_id FROM admin_deleted_leads) THEN 1 ELSE 0 END) AS leads FROM quiz_sessions s WHERE ${productionSession} AND ${sessionPredicate} GROUP BY day ORDER BY day`
    : `SELECT date(s.started_at,'+8 hours') AS day, COUNT(*) AS sessions, SUM(CASE WHEN email IS NOT NULL AND s.id NOT IN (SELECT session_id FROM admin_deleted_leads) THEN 1 ELSE 0 END) AS leads FROM quiz_sessions s WHERE ${productionSession} AND ${sessionPredicate} GROUP BY date(s.started_at,'+8 hours') ORDER BY day`;
  const paidPredicate = adminStatsTimePredicate("o.paid_at", range);
  const [funnel, sources, emails, answerEvents, totals, period, online, today, seriesRows, popularQuestions, popularTests, checkoutAny, paidUsers] = await Promise.all([
    db.prepare(`SELECT e.event_name, COUNT(DISTINCT e.session_id) AS users FROM quiz_events e JOIN quiz_sessions s ON s.id=e.session_id WHERE ${productionSession} AND ${eventPredicate} GROUP BY e.event_name`).all<{ event_name: string; users: number }>(),
    db.prepare(`SELECT COALESCE(a.source, CASE WHEN s.source IN ('deeppersonaai.com','www.deeppersonaai.com') THEN 'unknown' ELSE s.source END, 'unknown') AS source, COUNT(DISTINCT s.id) AS users FROM quiz_sessions s LEFT JOIN quiz_attribution a ON a.session_id=s.id WHERE ${productionSession} AND ${sessionPredicate} GROUP BY 1 ORDER BY users DESC LIMIT 8`).all<{ source: string; users: number }>(),
    db.prepare(`SELECT EXISTS(SELECT 1 FROM admin_test_sessions WHERE session_id=s.id) AS is_test, (SELECT deleted_at FROM admin_deleted_leads WHERE session_id = s.id) AS deleted_at, s.id AS session_id, s.email, s.marketing_consent, r.snapshot_json, s.source, s.campaign, s.completed_at, s.test_id, COALESCE(t.title, s.test_id) AS test_title
      FROM quiz_sessions s LEFT JOIN quiz_tests t ON t.id = s.test_id LEFT JOIN quiz_reports r ON r.session_id=s.id
      WHERE s.email IS NOT NULL ORDER BY (deleted_at IS NOT NULL), s.completed_at DESC LIMIT 500`).all<{ snapshot_json: string | null; campaign: string | null; completed_at: string; email: string; marketing_consent: number; session_id: string; source: string | null; test_id: string | null; test_title: string | null }>(),
    db.prepare(`SELECT e.session_id, e.question_id, e.option_label
      FROM quiz_events e
      WHERE e.event_name = 'answer_selected'
        AND e.question_id IS NOT NULL
        AND e.session_id IN (SELECT id FROM quiz_sessions WHERE email IS NOT NULL ORDER BY completed_at DESC LIMIT 500)
      ORDER BY e.id DESC`).all<{ option_label: string | null; question_id: string; session_id: string }>(),
    db.prepare(`SELECT COUNT(*) AS sessions, SUM(CASE WHEN email IS NOT NULL AND id NOT IN (SELECT session_id FROM admin_deleted_leads) THEN 1 ELSE 0 END) AS leads, SUM(CASE WHEN marketing_consent = 1 AND id NOT IN (SELECT session_id FROM admin_deleted_leads) THEN 1 ELSE 0 END) AS consented FROM quiz_sessions s WHERE ${productionSession}`).first<{ consented: number; leads: number; sessions: number }>(),
    db.prepare(`SELECT COUNT(*) AS sessions, SUM(CASE WHEN email IS NOT NULL AND id NOT IN (SELECT session_id FROM admin_deleted_leads) THEN 1 ELSE 0 END) AS leads, SUM(CASE WHEN marketing_consent = 1 AND id NOT IN (SELECT session_id FROM admin_deleted_leads) THEN 1 ELSE 0 END) AS consented FROM quiz_sessions s WHERE ${productionSession} AND ${sessionPredicate}`).first<{ consented: number; leads: number; sessions: number }>(),
    db.prepare(`SELECT COUNT(DISTINCT e.session_id) AS users FROM quiz_events e JOIN quiz_sessions s ON s.id=e.session_id WHERE ${productionSession} AND e.created_at >= datetime('now', '-5 minutes')`).first<{ users: number }>(),
    db.prepare(`SELECT COUNT(*) AS sessions, SUM(CASE WHEN email IS NOT NULL AND id NOT IN (SELECT session_id FROM admin_deleted_leads) THEN 1 ELSE 0 END) AS leads FROM quiz_sessions s WHERE ${productionSession} AND date(started_at,'+8 hours') = date('now','+8 hours')`).first<{ leads: number; sessions: number }>(),
    db.prepare(seriesSql).all<{ day: string; leads: number; sessions: number }>(),
    db.prepare(`SELECT e.question_id, COALESCE(q.prompt, e.question_id) AS prompt, COUNT(*) AS answers, COUNT(DISTINCT e.session_id) AS users FROM quiz_events e JOIN quiz_sessions s ON s.id=e.session_id LEFT JOIN quiz_questions q ON q.id = e.question_id WHERE ${productionSession} AND ${eventPredicate} AND e.event_name = 'answer_selected' AND e.question_id IS NOT NULL GROUP BY e.question_id, q.prompt ORDER BY answers DESC LIMIT 10`).all<{ answers: number; prompt: string; question_id: string; users: number }>(),
    db.prepare(`SELECT e.test_id, COALESCE(t.title, e.test_id) AS title, COUNT(DISTINCT e.session_id) AS users FROM quiz_events e JOIN quiz_sessions s ON s.id=e.session_id LEFT JOIN quiz_tests t ON t.id = e.test_id WHERE ${productionSession} AND ${eventPredicate} AND e.event_name = 'quiz_started' AND e.test_id IS NOT NULL GROUP BY e.test_id, t.title ORDER BY users DESC LIMIT 8`).all<{ test_id: string; title: string; users: number }>(),
    // Report page → checkout: astro sends checkout_started, the older flow sends checkout_opened.
    db.prepare(`SELECT COUNT(DISTINCT e.session_id) AS users FROM quiz_events e JOIN quiz_sessions s ON s.id=e.session_id WHERE ${productionSession} AND ${eventPredicate} AND e.event_name IN ('checkout_started','checkout_opened')`).first<{ users: number }>(),
    db.prepare(`SELECT COUNT(DISTINCT r.session_id) AS users FROM payment_orders o JOIN quiz_reports r ON r.id=o.report_id JOIN quiz_sessions s ON s.id=r.session_id WHERE ${productionSession} AND o.livemode=1 AND o.amount_cents>0 AND o.paid_at IS NOT NULL AND o.status IN ('paid','refunded') AND ${paidPredicate}`).first<{ users: number }>(),
  ]);

  const series = completeAdminStatsSeries(range, seriesRows.results);
  const countRow = (row?: { consented?: number | null; leads?: number | null; sessions?: number | null } | null) => ({
    consented: Number(row?.consented ?? 0),
    leads: Number(row?.leads ?? 0),
    sessions: Number(row?.sessions ?? 0),
  });

  return {
    range,
    seriesGranularity: hourly ? "hour" : "day",
    funnel: [...funnel.results, { event_name: "checkout_any", users: Number(checkoutAny?.users ?? 0) }, { event_name: "paid", users: Number(paidUsers?.users ?? 0) }],
    sources: sources.results,
    emails: emails.results.map(({snapshot_json, ...lead}) => ({ ...lead, answers: answerRecords(snapshot_json, answerEvents.results.filter(event => event.session_id === lead.session_id)) })),
    answerEvents: answerEvents.results,
    onlineNow: online?.users ?? 0,
    today: { sessions: Number(today?.sessions ?? 0), leads: Number(today?.leads ?? 0) },
    period: countRow(period),
    series,
    sevenDays: series,
    popularQuestions: popularQuestions.results.map((row) => row.prompt === row.question_id ? { ...row, prompt: astroQuestionPrompt(row.question_id) ?? row.prompt } : row),
    popularTests: popularTests.results.map((row) => row.test_id === ASTRO_TEST_ID && row.title === ASTRO_TEST_ID ? { ...row, title: "星座测试（首页）" } : row),
    totals: countRow(totals),
  };
}
