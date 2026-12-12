import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { lstat, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";

const exec = promisify(execFile);
const publishedPath = "docs/records.json";
const draftsPath = ".local/drafts.json";
const journal = ".local/transaction.json";
const pendingPath = ".local/pending.json";
const maxBytes = 24 * 1024 * 1024;
const encode = data => JSON.stringify(data, null, 2) + "\n";
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };

function validIcon(icon) {
  if (icon === "") return true;
  if (typeof icon !== "string" || icon.length > 274000) return false;
  const match = /^data:image\/(png|jpeg|webp);base64,([a-zA-Z0-9+/]+=*)$/.exec(icon);
  if (!match) return false;
  const data = Buffer.from(match[2], "base64");
  if (data.length > 200 * 1024 || data.toString("base64") !== match[2]) return false;
  if (match[1] === "png") return data.subarray(0, 8).toString("hex") === "89504e470d0a1a0a";
  if (match[1] === "jpeg") return data[0] === 255 && data[1] === 216 && data[2] === 255;
  return data.toString("ascii", 0, 4) === "RIFF" && data.toString("ascii", 8, 12) === "WEBP";
}

function validate(records, drafts = false) {
  if (!Array.isArray(records)) fail(400, "记录列表格式有误");
  const ids = new Set();
  for (const item of records) {
    if (!item || typeof item !== "object" || Object.keys(item).length !== 9) fail(400, "记录字段有误");
    const { id, kind, date, name, result, awarded, description, url, icon } = item;
    if (typeof id !== "string" || !/^[\w-]{1,100}$/.test(id) || ids.has(id)) fail(400, "记录编号有误或重复");
    ids.add(id);
    if (!["contest", "event"].includes(kind) || typeof awarded !== "boolean" ||
        typeof name !== "string" || name.length > 150 || (!drafts && !name.trim()) ||
        typeof result !== "string" || result.length > 100 ||
        typeof description !== "string" || description.length > 10000) fail(400, "请检查记录类型、名称、成绩和项目说明");
    if (!(drafts && date === "") && (typeof date !== "string" || !/^\d{4}-\d\d-\d\d$/.test(date) ||
        !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date)) fail(400, "请输入有效日期");
    if (!(drafts && url === "") && (typeof url !== "string" || url.length > 4096 ||
        !/^https?:\/\//i.test(url) || !URL.canParse(url) || new URL(url).username || new URL(url).password)) fail(400, "请填写有效的 HTTP 或 HTTPS 官网链接");
    if (!validIcon(icon)) fail(400, "图标需要是 200 KB 以内的 PNG、JPEG 或 WebP 文件");
  }
}

async function read(path, fallback) {
  try {
    return JSON.parse((await readFile(path, "utf8")).replace(/^\uFEFF/, ""));
  } catch (error) {
    if (error.code === "ENOENT") return fallback;
    throw error;
  }
}

async function atomic(path, data) {
  const tmp = path + "." + randomUUID() + ".tmp";
  try {
    await writeFile(tmp, encode(data), { flag: "wx", mode: 0o600, flush: true });
    await rename(tmp, path);
  } finally {
    await rm(tmp, { force: true });
  }
}

// The journal makes a publish + draft removal recoverable even across a power loss.
async function finish(root, transaction) {
  if (transaction.published) {
    validate(transaction.published);
    await mkdir(join(root, "docs"), { recursive: true });
    await atomic(join(root, publishedPath), transaction.published);
  }
  if (transaction.drafts) {
    validate(transaction.drafts, true);
    await atomic(join(root, draftsPath), transaction.drafts);
  }
  await rm(join(root, journal));
}

async function snapshot(root) {
  const interrupted = await read(join(root, journal), null);
  if (interrupted) await finish(root, interrupted);
  const published = await read(join(root, publishedPath), []);
  const drafts = await read(join(root, draftsPath), []);
  validate(published);
  validate(drafts, true);
  const revision = createHash("sha256").update(JSON.stringify([published, drafts])).digest("hex");
  return { published, drafts, revision };
}

// Explicit paths prevent Git from discovering an unrelated parent repository.
async function repository(root) {
  const dir = join(root, ".git");
  if (!(await lstat(dir)).isDirectory()) throw new Error("No isolated repository");
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)));
  Object.assign(env, { GIT_DIR: dir, GIT_WORK_TREE: root, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never" });
  return async (args, index) => {
    const { stdout } = await exec("git", ["-c", "core.hooksPath=/dev/null", ...args], {
      cwd: root, windowsHide: true, timeout: 45000, maxBuffer: maxBytes * 2,
      env: index ? { ...env, GIT_INDEX_FILE: index } : env,
    });
    return stdout.trim();
  };
}

async function isPending(root, records) {
  try {
    const git = await repository(root);
    const committed = await git(["show", "refs/remotes/origin/main:" + publishedPath]);
    return JSON.stringify(JSON.parse(committed)) !== JSON.stringify(records);
  } catch {
    // A request to clear the last record must also survive an unavailable Git client.
    return records.length > 0 || await read(join(root, pendingPath), false);
  }
}

async function sync(root, records) {
  const git = await repository(root);
  const remote = await git(["remote", "get-url", "--push", "--all", "origin"]);
  if (!/^(https:\/\/github\.com\/|git@github\.com:)[\w-]+\/[\w.-]+$/.test(remote)) throw new Error("Invalid GitHub remote");
  const branch = "refs/heads/main";
  const head = await git(["rev-parse", "HEAD"]);
  if (await git(["symbolic-ref", "HEAD"]) !== branch ||
      await git(["rev-parse", "refs/remotes/origin/main"]) !== head ||
      await git(["diff", "--cached", "--name-only", "--", publishedPath]) ||
      (await git(["ls-remote", "--refs", remote, branch])).split(/\s/)[0] !== head) {
    fail(409, "请先检查 main 分支、暂存区及远端更新，然后重试");
  }

  // Stage just the public JSON against the verified remote tip. A failed push
  // leaves the user's index and local branch untouched, ready for a retry.
  const index = join(root, ".git", "trace-index-" + randomUUID());
  try {
    await git(["read-tree", head], index);
    await git(["add", "--", publishedPath], index);
    const tree = await git(["write-tree"], index);
    const staged = await git(["show", tree + ":" + publishedPath]);
    if (staged !== encode(records).trim()) fail(409, "文件在同步过程中发生变化，请刷新后重试");
    if (tree === await git(["rev-parse", head + "^{tree}"])) return;
    const commit = await git(["commit-tree", tree, "-p", head, "-m", "Update TRACE archive"], index);
    await git(["push", "--no-follow-tags", "--no-verify", "--recurse-submodules=no", "origin", commit + ":" + branch]);
    if (await git(["diff", "--cached", "--name-only", "--", publishedPath]))
      fail(409, "同步期间暂存区有变化，请检查 Git 分支状态");
    await git(["update-ref", branch, commit, head]);
    await git(["reset", "--quiet", commit, "--", publishedPath]);
  } finally {
    await rm(index, { force: true });
  }
}

async function handle(root, body) {
  let state = await snapshot(root);
  if (body) {
    if (body.revision !== state.revision) fail(409, "记录已在其他窗口更新，请刷新后重试");
    const { published, drafts } = body;
    validate(published);
    validate(drafts, true);
    const changes = {};
    if (JSON.stringify(published) !== JSON.stringify(state.published)) changes.published = published;
    if (JSON.stringify(drafts) !== JSON.stringify(state.drafts)) changes.drafts = drafts;
    if (changes.published || changes.drafts) {
      await mkdir(join(root, ".local"), { recursive: true });
      if (changes.published && body.sync) await atomic(join(root, pendingPath), true);
      await atomic(join(root, journal), changes);
      await finish(root, changes);
      state = await snapshot(root);
    }
  }
  let pending = await isPending(root, state.published);
  if (body?.sync === true && pending) {
    try {
      await sync(root, state.published);
      pending = await isPending(root, state.published);
      if (pending) state.syncError = "无法确认远端更新，请检查 Git 仓库后重试";
    } catch (error) {
      state.syncError = error.status === 409 ? error.message : "已保存在本机，GitHub 同步失败，请检查网络、仓库和 Git 登录状态后重试";
    }
  }
  if (body?.sync && !pending) await rm(join(root, pendingPath), { force: true });
  return { ...state, pending };
}

async function parseRequest(req) {
  const host = req.headers.host || "";
  const origin = req.headers.origin;
  if (!["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress) ||
      !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host) ||
      ((origin || req.method === "POST") && origin !== "http://" + host) ||
      req.headers["sec-fetch-site"] === "cross-site") fail(403, "仅限本机管理");
  if (req.method === "GET") return null;
  if (req.method !== "POST") fail(405, "不支持的请求方式");
  if (req.headers["x-trace"] !== "1" || req.headers["content-type"]?.split(";")[0] !== "application/json")
    fail(403, "请求来源有误");
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > maxBytes) fail(413, "记录总量超过 24 MB，请缩小图标");
    chunks.push(chunk);
  }
  let body;
  try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { fail(400, "请求格式有误"); }
  if (typeof body?.sync !== "boolean") fail(400, "缺少同步选项");
  return body;
}

export function archivePlugin() {
  let queue = Promise.resolve();
  return {
    name: "trace-local-archive",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/__archive", async (req, res) => {
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.setHeader("Cache-Control", "no-store");
        try {
          const body = await parseRequest(req);
          const task = queue.then(() => handle(server.config.root, body));
          queue = task.catch(() => {});
          res.end(JSON.stringify(await task));
        } catch (error) {
          res.statusCode = error.status || 500;
          res.end(JSON.stringify({ error: error.status ? error.message : "无法读写本机档案，请检查文件及目录权限" }));
        }
      });
    },
  };
}
