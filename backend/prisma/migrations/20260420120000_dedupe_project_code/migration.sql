-- Perbaiki Project.code duplikat (jika ada) agar memenuhi constraint unique.
-- Baris pertama per code tetap; sisanya mendapat suffix berbasis id.
WITH ranked AS (
  SELECT id,
    ROW_NUMBER() OVER (PARTITION BY code ORDER BY "createdAt" ASC, id ASC) AS rn
  FROM "Project"
)
UPDATE "Project" AS p
SET code = UPPER(LEFT(p.code || '_' || p.id, 40))
FROM ranked r
WHERE p.id = r.id AND r.rn > 1;
