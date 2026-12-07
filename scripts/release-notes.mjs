// Prints this version's section of CHANGELOG.md (for the GitHub release notes).
import { readFileSync } from "node:fs";
const version = process.argv[2] ?? JSON.parse(readFileSync("package.json", "utf8")).version;
const text = readFileSync("CHANGELOG.md", "utf8").replace(/\r\n/g, "\n");
const start = text.indexOf(`## v${version}\n`);
let body = "";
if (start >= 0) {
  const rest = text.slice(start).split("\n").slice(1);
  const end = rest.findIndex((l) => l.startsWith("## "));
  body = (end < 0 ? rest : rest.slice(0, end)).join("\n").trim();
}
const download = "**Download:** Windows: the `-setup.exe`. Linux: the `.AppImage` (or `.deb` / `.rpm`).";
process.stdout.write(`${body ? `## What's new\n\n${body}\n\n` : ""}${download}\n`);
