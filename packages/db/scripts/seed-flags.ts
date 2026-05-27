import { openDb, closeDb } from "../src/client.js";
import { setFlag, getFlag } from "../src/runtime_flags.js";

openDb();
const existing = await getFlag("rubric_version_in_use");
if (!existing) await setFlag("rubric_version_in_use", "v0.1.0");
console.log("flags seeded");
closeDb();
