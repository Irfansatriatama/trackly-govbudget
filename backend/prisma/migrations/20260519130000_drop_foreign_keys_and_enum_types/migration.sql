-- Drop all foreign keys in public schema (databases that applied older migrations).

DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT c.conname AS name, rel.relname AS tbl
    FROM pg_constraint c
    JOIN pg_class rel ON rel.oid = c.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    WHERE c.contype = 'f' AND nsp.nspname = 'public'
  LOOP
    EXECUTE format('ALTER TABLE %I DROP CONSTRAINT IF EXISTS %I', r.tbl, r.name);
  END LOOP;
END $$;

-- Convert native enum columns to TEXT (drop defaults first — they depend on enum types).

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE t.typname = 'ProjectRole' AND n.nspname = 'public'
  ) THEN
    ALTER TABLE "ProjectMember" ALTER COLUMN "projectRole" DROP DEFAULT;
    ALTER TABLE "ProjectMember" ALTER COLUMN "projectRole" TYPE TEXT USING "projectRole"::TEXT;
    ALTER TABLE "ProjectMember" ALTER COLUMN "projectRole" SET DEFAULT 'DEVELOPER';
    DROP TYPE TEXT;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE t.typname = 'SprintStatus' AND n.nspname = 'public'
  ) THEN
    ALTER TABLE "Sprint" ALTER COLUMN "status" DROP DEFAULT;
    ALTER TABLE "Sprint" ALTER COLUMN "status" TYPE TEXT USING "status"::TEXT;
    ALTER TABLE "Sprint" ALTER COLUMN "status" SET DEFAULT 'PLANNING';
    DROP TYPE TEXT;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE t.typname = 'NotePermission' AND n.nspname = 'public'
  ) THEN
    ALTER TABLE "NoteShare" ALTER COLUMN "permission" DROP DEFAULT;
    ALTER TABLE "NoteShare" ALTER COLUMN "permission" TYPE TEXT USING "permission"::TEXT;
    ALTER TABLE "NoteShare" ALTER COLUMN "permission" SET DEFAULT 'VIEW';
    DROP TYPE TEXT;
  END IF;
END $$;
