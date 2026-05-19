/**
 * Strip FOREIGN KEY constraints and PostgreSQL ENUM types from prisma migration SQL.
 */
import { readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const migrationsDir = join(dirname(fileURLToPath(import.meta.url)), "..", "prisma", "migrations");

function cleanMigration(content) {
  const lines = content.split("\n").filter((line) => {
    const t = line.trim();
    if (/^CREATE TYPE\s+"?\w+"?\s+AS\s+ENUM/i.test(t)) return false;
    if (/^--\s*CreateEnum/i.test(t)) return false;
    if (/^--\s*AddForeignKey/i.test(t)) return false;
    if (/^--\s*DropForeignKey/i.test(t)) return false;
    if (/ADD CONSTRAINT\s+.*\s+FOREIGN KEY/i.test(t)) return false;
    if (/DROP CONSTRAINT\s+.*_fkey/i.test(t)) return false;
    return true;
  });

  let result = lines.join("\n");
  result = result.replace(/"ProjectRole"/g, "TEXT");
  result = result.replace(/"SprintStatus"/g, "TEXT");
  result = result.replace(/"NotePermission"/g, "TEXT");
  result = result.replace(/\n{3,}/g, "\n\n");
  return result.trimEnd() + "\n";
}

for (const name of readdirSync(migrationsDir)) {
  const dir = join(migrationsDir, name);
  if (!statSync(dir).isDirectory()) continue;
  const file = join(dir, "migration.sql");
  try {
    const before = readFileSync(file, "utf8");
    const after = cleanMigration(before);
    if (after !== before) {
      writeFileSync(file, after);
      console.log("updated:", name);
    }
  } catch {
    // no migration.sql
  }
}
