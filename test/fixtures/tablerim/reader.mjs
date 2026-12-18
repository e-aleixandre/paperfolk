// Synthetic read-only state reader for the fixture: prints state/<tag>.json.
import { readFileSync } from "node:fs";

const tag = process.argv[2];
process.stdout.write(readFileSync(new URL(`./state/${tag}.json`, import.meta.url), "utf8"));
