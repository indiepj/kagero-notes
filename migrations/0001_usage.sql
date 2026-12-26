-- Totals for each day (Japan time), and nothing else. See docs/usage_design.md
CREATE TABLE IF NOT EXISTS usage (
  day TEXT NOT NULL,
  name TEXT NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (day, name)
);
