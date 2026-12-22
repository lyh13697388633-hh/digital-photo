import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const KS = path.join(ROOT, "AI-App", "keystore");
const MAGIC = Buffer.from("FYPK");
const SALT = 16;
const IV = 12;
const TAG = 16;
const SK = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

const SOURCES = [
  ["fanyi-release.jks", path.join(KS, "fanyi-release.jks"), true],
  ["keystore.properties", path.join(KS, "keystore.properties"), true],
  ["build.gradle", path.join(ROOT, "AI-App", "android", "app", "build.gradle"), false],
];

const sha256 = (b) => crypto.createHash("sha256").update(b).digest("hex");

function encrypt(buf, pass) {
  const salt = crypto.randomBytes(SALT);
  const iv = crypto.randomBytes(IV);
  const key = crypto.scryptSync(pass, salt, 32, SK);
  const c = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ct = Buffer.concat([c.update(buf), c.final()]);
  return Buffer.concat([MAGIC, Buffer.from([1]), salt, iv, c.getAuthTag(), ct]);
}

function decrypt(blob, pass) {
  if (blob.length < MAGIC.length + 1 + SALT + IV + TAG) throw new Error("文件太短，不是有效的加密包");
  if (!blob.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error("魔数不符，这不是本脚本产出的文件");
  let o = MAGIC.length + 1;
  const salt = blob.subarray(o, o + SALT); o += SALT;
  const iv = blob.subarray(o, o + IV); o += IV;
  const tag = blob.subarray(o, o + TAG); o += TAG;
  const key = crypto.scryptSync(pass, salt, 32, SK);
  const d = crypto.createDecipheriv("aes-256-gcm", key, iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(blob.subarray(o)), d.final()]);
}

function serialize(files) {
  return Buffer.from(
    JSON.stringify({
      v: 1,
      files: files.map((f) => ({
        name: f.name,
        size: f.data.length,
        sha256: sha256(f.data),
        data: f.data.toString("base64"),
      })),
    }),
    "utf8",
  );
}

function parse(buf) {
  const j = JSON.parse(buf.toString("utf8"));
  if (j.v !== 1) throw new Error("不支持的版本 " + j.v);
  return j.files.map((f) => ({
    name: f.name,
    size: f.size,
    sha256: f.sha256,
    data: Buffer.from(f.data, "base64"),
  }));
}

export { ROOT, KS, SOURCES, sha256, encrypt, decrypt, serialize, parse };
