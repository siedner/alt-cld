ALTER TABLE cloud_profiles
  ADD COLUMN IF NOT EXISTS email TEXT CHECK (email IS NULL OR length(trim(email)) > 0);
