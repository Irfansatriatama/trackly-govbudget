-- AlterTable: unit asal (home unit) terpisah dari akses tambahan UserUnit
ALTER TABLE "user" ADD COLUMN "primaryUnitId" TEXT;

-- Backfill primary dari UserUnit pertama per user (deterministik)
WITH first_unit AS (
  SELECT DISTINCT ON ("userId") "userId", "unitId"
  FROM "UserUnit"
  ORDER BY "userId", "unitId"
)
UPDATE "user" u
SET "primaryUnitId" = fu."unitId"
FROM first_unit fu
WHERE u."id" = fu."userId";

-- UserUnit hanya menyimpan akses tambahan (bukan unit asal)
DELETE FROM "UserUnit" uu
USING "user" u
WHERE uu."userId" = u."id"
  AND uu."unitId" = u."primaryUnitId"
  AND u."primaryUnitId" IS NOT NULL;

CREATE INDEX "user_primaryUnitId_idx" ON "user"("primaryUnitId");
