ALTER TABLE predictions
  ADD COLUMN IF NOT EXISTS innings INTEGER NOT NULL DEFAULT 1;

ALTER TABLE predictions
  DROP CONSTRAINT IF EXISTS predictions_match_id_user_id_over_number_key;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'predictions_match_user_innings_over_key'
  ) THEN
    ALTER TABLE predictions
      ADD CONSTRAINT predictions_match_user_innings_over_key
      UNIQUE (match_id, user_id, innings, over_number);
  END IF;
END $$;