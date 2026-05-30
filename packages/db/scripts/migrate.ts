import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb, closeDb } from "../src/client.js";

const db = openDb();
migrate(db, { migrationsFolder: "./drizzle" });
console.log("migrations applied");
closeDb();
