ALTER TABLE themes
  ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT 'general';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'themes_category_check'
      AND conrelid = 'themes'::regclass
  ) THEN
    ALTER TABLE themes
      ADD CONSTRAINT themes_category_check CHECK (
        category IN (
          'emotions',
          'relationships',
          'personal-growth',
          'life-and-death',
          'philosophy-and-ethics',
          'society-and-culture',
          'politics-and-leadership',
          'arts-and-literature',
          'science-and-learning',
          'nature-and-environment',
          'spirituality-and-faith',
          'work-and-economics',
          'health-and-wellbeing',
          'everyday-life',
          'technology-and-future',
          'history-and-memory',
          'general'
        )
      );
  END IF;
END $$;

UPDATE themes
SET category = CASE slug
  WHEN 'love' THEN 'relationships'
  WHEN 'life' THEN 'life-and-death'
  WHEN 'wisdom' THEN 'philosophy-and-ethics'
  WHEN 'friendship' THEN 'relationships'
  WHEN 'happiness' THEN 'emotions'
  WHEN 'courage' THEN 'personal-growth'
  WHEN 'hope' THEN 'emotions'
  WHEN 'success' THEN 'personal-growth'
  WHEN 'time' THEN 'life-and-death'
  WHEN 'knowledge' THEN 'science-and-learning'
  WHEN 'change' THEN 'life-and-death'
  WHEN 'gratitude' THEN 'emotions'
  WHEN 'mind' THEN 'philosophy-and-ethics'
  WHEN 'ethics' THEN 'philosophy-and-ethics'
  WHEN 'freedom' THEN 'philosophy-and-ethics'
  WHEN 'work' THEN 'work-and-economics'
  WHEN 'family' THEN 'relationships'
  WHEN 'peace' THEN 'politics-and-leadership'
  WHEN 'nature' THEN 'nature-and-environment'
  WHEN 'resilience' THEN 'personal-growth'
  ELSE category
END
WHERE slug IN (
  'love', 'life', 'wisdom', 'friendship', 'happiness', 'courage', 'hope', 'success', 'time', 'knowledge',
  'change', 'gratitude', 'mind', 'ethics', 'freedom', 'work', 'family', 'peace', 'nature', 'resilience'
);
