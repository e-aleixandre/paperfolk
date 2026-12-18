// Synthetic read-only state reader for the fixture: prints estado/<tag>.json.
import { readFileSync } from "node:fs";

const tag = process.argv[2];
process.stdout.write(readFileSync(new URL(`./estado/${tag}.json`, import.meta.url), "utf8"));
