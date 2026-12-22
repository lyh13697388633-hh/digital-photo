import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import crypto from "node:crypto";
import { KS, SOURCES, sha256, encrypt, decrypt, serialize, parse } from "./keystore-crypto.mjs";

/** Type blind: keystrokes are consumed but never echoed, so the passphrase stays off-screen. */
function askHidden(prompt) {
  return new Promise((resolve) => {
    const s = process.stdin;
    process.stdout.write(prompt);
    s.setRawMode(true);
    s.resume();
    s.setEncoding("utf8");
    let out = "";
    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n") {
          s.setRawMode(false);
          s.pause();
          s.removeListener("data", onData);
          process.stdout.write("\n");
          return resolve(out);
        }
        if (ch === "\u0003") return process.exit(130);
        if (ch === "\u007f" || ch === "\b") out = out.slice(0, -1);
        else if (ch >= " ") out += ch;
      }
    };
    s.on("data", onData);
  });
}

function askVisible(prompt) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((res) => rl.question(prompt, (a) => (rl.close(), res(a.trim()))));
}

function collect() {
  const files = [];
  for (const [name, p, required] of SOURCES) {
    if (!fs.existsSync(p)) {
      if (required) throw new Error("缺少必需文件：" + p);
      console.log("跳过（不存在）: " + name);
      continue;
    }
    files.push({ name, data: fs.readFileSync(p) });
  }
  return files;
}

function verify(files, plain) {
  let ok = true;
  for (const f of files) {
    const back = parse(plain).find((x) => x.name === f.name);
    const good = back && back.data.equals(f.data) && sha256(back.data) === sha256(f.data);
    if (!good) ok = false;
    console.log(`  ${good ? "OK " : "BAD"} ${f.name}  ${f.data.length}B  sha256 ${sha256(f.data).slice(0, 16)}`);
  }
  return ok;
}

async function pack() {
  const files = collect();
  console.log("口令一旦忘记，这个加密包就再也打不开，且无法找回。");
  const a = await askHidden("输入口令（不回显）: ");
  if (a.length < 10) {
    process.stdout.write("口令少于 10 个字符，已中止。\n");
    return process.exit(1);
  }
  const b = await askHidden("再输入一次    : ");
  if (a !== b) {
    process.stdout.write("两次输入不一致，已中止（没有写出文件）。\n");
    return process.exit(1);
  }
  const blob = encrypt(serialize(files), a);
  const day = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const out = path.join(KS, `fanyi-keystore-${day}.enc`);
  fs.writeFileSync(out, blob);
  console.log(`写出 ${path.relative(process.cwd(), out)}  ${blob.length} bytes`);
  const pass = verify(files, decrypt(fs.readFileSync(out), a));
  console.log(pass ? "VERIFY PASS —— 已用口令重新解开并逐字节比对一致" : "VERIFY FAIL —— 不要使用这个文件");
  if (!pass) process.exit(2);
  console.log("下一步：把这个 .enc 拷到 U 盘或网盘，口令只记在密码管理器里。");
}

async function unlock(target) {
  if (!fs.existsSync(target)) throw new Error("找不到 " + target);
  const pass = await askHidden("输入口令（不回显）: ");
  const files = parse(decrypt(fs.readFileSync(target), pass));
  const dir = path.join(KS, "restored-" + Date.now());
  fs.mkdirSync(dir, { recursive: true });
  for (const f of files) {
    fs.writeFileSync(path.join(dir, f.name), f.data);
    console.log(`  还原 ${f.name}  ${f.data.length}B  sha256 ${sha256(f.data).slice(0, 16)}`);
  }
  console.log("已写入 " + path.relative(process.cwd(), dir) + "（用完记得删）");
}

async function selftest() {
  const files = [{ name: "probe.bin", data: crypto.randomBytes(5000) }];
  const pass = crypto.randomBytes(16).toString("hex");
  const blob = encrypt(serialize(files), pass);
  const back = parse(decrypt(blob, pass));
  const ok = back[0].data.equals(files[0].data);
  console.log("round-trip        :", ok ? "PASS" : "FAIL");
  let tamperDetected = false;
  try {
    const bad = Buffer.from(blob);
    bad[bad.length - 1] ^= 0xff;
    decrypt(bad, pass);
  } catch {
    tamperDetected = true;
  }
  console.log("篡改能被检出      :", tamperDetected ? "PASS" : "FAIL");
  let wrongPass = false;
  try {
    decrypt(blob, pass + "x");
  } catch {
    wrongPass = true;
  }
  console.log("错口令能被拒绝    :", wrongPass ? "PASS" : "FAIL");
  process.exit(ok && tamperDetected && wrongPass ? 0 : 2);
}

const mode = process.argv[2];
if (mode === "selftest") await selftest();
else if (mode === "unlock") await unlock(process.argv[3]);
else if (!mode || mode === "pack") await pack();
else {
  console.log("用法: node tools/keystore-pack.mjs [pack|unlock <文件>|selftest]");
  process.exit(1);
}
