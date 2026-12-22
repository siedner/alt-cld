CREATE TABLE cloud_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  label TEXT NOT NULL CHECK (length(trim(label)) > 0),
  cloud_name TEXT NOT NULL UNIQUE CHECK (length(trim(cloud_name)) > 0),
  api_key TEXT NOT NULL CHECK (length(trim(api_key)) > 0),
  api_secret TEXT NOT NULL CHECK (length(trim(api_secret)) > 0),
  is_default BOOLEAN NOT NULL DEFAULT false,
  sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
  logo_bg JSONB,
  logo_fg JSONB,
  created_date TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_date TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX cloud_profiles_one_default
  ON cloud_profiles ((is_default))
  WHERE is_default;

CREATE OR REPLACE FUNCTION set_updated_date()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_date = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER cloud_profiles_set_updated_date
  BEFORE UPDATE ON cloud_profiles
  FOR EACH ROW EXECUTE FUNCTION set_updated_date();
