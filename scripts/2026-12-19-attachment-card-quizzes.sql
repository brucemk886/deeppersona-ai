-- Existing catalogs only, after schema initialization. Explicit opt-in, never run on reads.
INSERT OR IGNORE INTO quiz_tests
(id,title,kicker,description,cover_atlas_path,results_json,position,active,featured,report_price_cents,presentation_mode,home_json)
SELECT 'attachment-trigger','Attachment Trigger Cut','Love','Cross out the relationship moments you can handle until only the ONE trigger that exposes your attachment style survives.','','{}',103,1,1,999,'text','{"category":"Love","cover":3,"banner":true}'
WHERE NOT EXISTS (SELECT 1 FROM quiz_catalog_migrations WHERE id='attachment-card-quizzes-v1');

INSERT OR IGNORE INTO quiz_tests
(id,title,kicker,description,cover_atlas_path,results_json,position,active,featured,report_price_cents,presentation_mode,home_json)
SELECT 'avoidant-scenes','Avoidant or Anxious? 6-Scene Quiz','Love','Six real relationship scenes. Tap your gut reaction photo — reveal if you lean Avoidant, Anxious, Fearful-Avoidant, or Secure.','','{}',104,1,1,999,'text','{"category":"Love","cover":4,"banner":true}'
WHERE NOT EXISTS (SELECT 1 FROM quiz_catalog_migrations WHERE id='attachment-card-quizzes-v1');

INSERT OR IGNORE INTO quiz_catalog_migrations (id) VALUES ('attachment-card-quizzes-v1');
