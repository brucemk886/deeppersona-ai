-- Existing catalogs only, after schema initialization. Explicit opt-in, never run on reads.
INSERT OR IGNORE INTO quiz_tests
(id,title,kicker,description,cover_atlas_path,results_json,position,active,featured,report_price_cents,presentation_mode,home_json)
SELECT 'astro-reading','Are they into you?','Zodiac','Explore love and zodiac compatibility.','','{}',100,1,0,499,'text','{"category":"Zodiac","cover":16,"banner":true}'
WHERE NOT EXISTS (SELECT 1 FROM quiz_catalog_migrations WHERE id='astro-hall-v1');
INSERT OR IGNORE INTO quiz_catalog_migrations (id) VALUES ('astro-hall-v1');
