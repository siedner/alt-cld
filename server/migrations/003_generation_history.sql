CREATE TABLE generation_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL REFERENCES cloud_profiles(id) ON DELETE CASCADE,
  prompt TEXT NOT NULL CHECK (length(trim(prompt)) > 0),
  settings JSONB NOT NULL,
  result JSONB NOT NULL,
  created_date TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX generation_history_profile_created
  ON generation_history (profile_id, created_date DESC);
