import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pool } from "./pool.js";
const here = path.dirname(fileURLToPath(import.meta.url));
try {
  await pool.query("CREATE EXTENSION IF NOT EXISTS pgcrypto");
  const migrations = (await fs.readdir(path.join(here, "migrations")))
    .filter((name) => name.endsWith(".sql"))
    .sort();
  for (const migration of migrations) {
    const sql = await fs.readFile(
      path.join(here, "migrations", migration),
      "utf8",
    );
    await pool.query(sql);
  }
  console.log("Database schema is ready.");
} catch (e) {
  console.error("Migration failed:", e.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
