import fs from "node:fs";
import path from "node:path";

const ROOT = process.argv[2] || ".";
const propPath = path.join(ROOT, "AI-App/keystore/keystore.properties");

const props = fs.readFileSync(propPath, "utf8");
const secrets = [...props.matchAll(/^[^=\n]*PASS[^=\n]*=(.+)$/gim)]
  .map((m) => m[1].trim())
  .filter((s) => s.length > 4);

console.log(`待查口令条数 = ${secrets.length}（值不打印）`);

const SKIP = new Set([
  "node_modules", ".git", ".gradle", ".kotlin", ".cxx", "build", "intermediates", ".expo", "tmp",
]);

let hits = 0;
let scanned = 0;
let skippedBig = 0;

function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const f = path.join(dir, e.name);
    if (e.isDirectory()) { walk(f); continue; }
    let st;
    try { st = fs.statSync(f); } catch { continue; }
    if (st.size > 25 * 1024 * 1024) { skippedBig++; continue; }
    let buf;
    try { buf = fs.readFileSync(f); } catch { continue; }
    scanned++;
    if (secrets.some((s) => buf.includes(s))) {
      hits++;
      console.log("  ** 含明文口令: " + f);
    }
  }
}

walk(path.resolve(ROOT));
console.log(`--- 扫了 ${scanned} 个文件，命中 ${hits} 处，跳过超大文件 ${skippedBig} 个 ---`);
