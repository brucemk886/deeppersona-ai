-- Existing catalogs only, after schema initialization. Explicit opt-in, never run on reads.
INSERT OR IGNORE INTO quiz_tests
(id,title,kicker,description,cover_atlas_path,results_json,position,active,featured,report_price_cents,presentation_mode,home_json)
SELECT 'love-elimination','10-Card Love Cut','Love','All 10 partner traits enter 4 at a time. Cut 9 until 1 survives, then face 3 counter-attacks.','','{}',101,1,1,999,'text','{"category":"Love","cover":2,"banner":true}'
WHERE NOT EXISTS (SELECT 1 FROM quiz_catalog_migrations WHERE id='tradeoff-quizzes-v1');

INSERT OR IGNORE INTO quiz_tests
(id,title,kicker,description,cover_atlas_path,results_json,position,active,featured,report_price_cents,presentation_mode,home_json)
SELECT 'life-elimination','10-Card Life Cut','Personality','All 10 life upgrades enter 4 at a time. Cut 9 until 1 survives, then face 3 devil''s deals.','','{}',102,1,1,499,'text','{"category":"Personality","cover":7,"banner":true}'
WHERE NOT EXISTS (SELECT 1 FROM quiz_catalog_migrations WHERE id='tradeoff-quizzes-v1');

INSERT OR IGNORE INTO quiz_catalog_migrations (id) VALUES ('tradeoff-quizzes-v1');
