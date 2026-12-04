ALTER TABLE authors DROP CONSTRAINT IF EXISTS authors_category_check;

ALTER TABLE authors
  ADD CONSTRAINT authors_category_check
  CHECK (category IN (
    'fiction', 'manga', 'philosophy', 'science', 'literature', 'history',
    'art', 'entertainment', 'music', 'leadership', 'sports', 'activism',
    'religion', 'psychology', 'technology', 'business', 'education',
    'journalism', 'exploration', 'culinary', 'architecture', 'comics',
    'mythology'
  ));
