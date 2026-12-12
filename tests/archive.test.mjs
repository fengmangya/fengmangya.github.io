import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { archivePlugin } from "../scripts/archive.mjs";

const item = {
  id: "trace-01", kind: "contest", name: "测试", date: "2026-10-15", awarded: false,
  result: "", description: "项目记录", url: "https://example.org/contest", icon: "",
};

async function fixture(t) {
  const base = resolve(tmpdir());
  const root = await mkdtemp(join(base, "trace-archive-"));
  const http = createServer();
  archivePlugin().configureServer({
    config: { root },
    middlewares: { use(path, fn) {
      assert.equal(path, "/__archive");
      http.on("request", fn);
    } },
  });
  await new Promise(resolve => http.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    await new Promise(resolve => http.close(resolve));
    assert.equal(dirname(resolve(root)), base);
    await rm(root, { recursive: true, force: true });
  });
  const origin = "http://127.0.0.1:" + http.address().port;
  const endpoint = origin + "/__archive";
  const get = async () => (await fetch(endpoint)).json();
  const post = (data, headers) => fetch(endpoint, {
    method: "POST",
    headers: { origin, "content-type": "application/json", "x-trace": "1", ...headers },
    body: JSON.stringify({ sync: false, ...data }),
  });
  return { root, endpoint, get, post };
}

test("private working copies stay separate from public data and can share an ID", async t => {
  const { root, get, post } = await fixture(t);
  const initial = await get();
  assert.deepEqual(initial.published, []);
  assert.equal(initial.pending, false);
  const draft = { ...item, name: "本机修改稿", url: "", date: "" };
  const state = await (await post({ ...initial, drafts: [draft], published: [item] })).json();
  assert.notEqual(state.revision, initial.revision);
  assert.deepEqual(state, await get());
  for (const [file, expected] of [["docs/records.json", [item]], [".local/drafts.json", [draft]]]) {
    assert.deepEqual(JSON.parse(await readFile(join(root, file), "utf8")), expected);
  }
  const next = await (await post({ ...state, published: [], drafts: [] })).json();
  assert.deepEqual(next, initial);
});

test("two tabs cannot overwrite each other", async t => {
  const { get, post } = await fixture(t);
  const state = await get();
  const responses = await Promise.all([post({ ...state, drafts: [item] }), post({ ...state, published: [item] })]);
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 409]);
  assert.deepEqual(await responses.find(r => r.ok).json(), await get());
});

test("legacy projects and new categories retain optional status and end dates", async t => {
  const { get, post } = await fixture(t);
  const published = [
    item,
    { ...item, id: "old", kind: "event" },
    { ...item, id: "paper", kind: "paper", status: "已录用", endDate: "2028-02-29" },
    { ...item, id: "project", kind: "project", status: "进".repeat(80) },
    { ...item, id: "pull", kind: "pr", endDate: "2026-11-07" },
    { ...item, id: "empty", status: "", endDate: "" },
  ];
  const drafts = [{ ...item, kind: "paper", date: "", endDate: "", status: "校对中" }];
  const response = await post({ ...await get(), published, drafts });
  assert.equal(response.status, 200);
  const state = await get();
  assert.deepEqual(state.published, published);
  assert.deepEqual(state.drafts, drafts);
});

test("manual community icons survive saving records and independent drafts with or without links", async t => {
  const { get, post } = await fixture(t);
  const pr = { ...item, kind: "pr", url: "https://github.com/vllm-project/vllm-ascend/pull/42" };
  const uploaded = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
  const published = [
    { ...pr, icon: "brand:ascend" },
    { ...item, id: "offline", url: "", icon: "brand:sglang" },
    { ...item, id: "custom", icon: uploaded },
  ];
  const drafts = [
    { ...pr, icon: "brand:vllm" },
    { ...item, id: "offline", url: "", icon: "brand:ascend" },
  ];
  assert.equal((await post({ ...await get(), published, drafts })).status, 200);
  const state = await get();
  assert.deepEqual(state.published, published);
  assert.deepEqual(state.drafts, drafts);
  for (const icon of ["brand:unknown", "brand:../ascend", "./brands/ascend.png"]) {
    for (const group of ["published", "drafts"]) {
      assert.equal((await post({ ...state, [group]: [{ ...pr, icon }] })).status, 400);
    }
  }
  assert.deepEqual(await get(), state);
});

test("rejects foreign reads and unauthorised writes", async t => {
  const { endpoint, get, post } = await fixture(t);
  const state = await get();
  const headers = { origin: "https://example.org" };
  assert.equal((await fetch(endpoint, { headers })).status, 403);
  for (const invalid of [headers, { origin: "" }, { "x-trace": "" }, { "content-type": "text/plain" }]) {
    assert.equal((await post(state, invalid)).status, 403);
  }
});

test("malformed data, unsafe links, oversized icons and duplicate IDs are rejected", async t => {
  const { get, post } = await fixture(t);
  const state = await get();
  const invalid = [
    { url: "javascript:alert(1)" }, { url: null }, { url: "https://example@example.org" },
    { date: "2026-02-29" }, { icon: "data:image/svg+xml;base64,ZXZpbA==" }, { name: " " },
    { icon: "data:image/png;base64," + Buffer.alloc(205000).toString("base64") },
    { kind: "other" }, { id: "../demo" }, { awarded: "false" }, { privateNotes: "secret" },
    { status: null }, { status: 3 }, { status: "字".repeat(81) },
    { endDate: null }, { endDate: "2026-02-29" }, { endDate: "2028-2-29" },
    { result: undefined, status: "无" }, { status: "已提交", privateNotes: "secret" },
    { status: "", endDate: "", extra: "x" },
  ];
  for (const patch of invalid) {
    assert.equal((await post({ ...state, published: [{ ...item, ...patch }] })).status, 400);
  }
  assert.equal((await post({ ...state, drafts: [item, item] })).status, 400);
  assert.deepEqual(await get(), state);
});

test("failed sync without an isolated Git repository preserves all data for retry", async t => {
  const { get, post } = await fixture(t);
  const response = await post({ ...await get(), published: [item], sync: true });
  assert.equal(response.status, 200);
  const { syncError, ...state } = await response.json();
  assert.match(syncError, /GitHub/);
  assert.deepEqual(state.published, [item]);
  assert.equal(state.pending, true);
  assert.deepEqual(await get(), state);
  const cleared = await (await post({ ...state, published: [], sync: true })).json();
  assert.match(cleared.syncError, /GitHub/);
  assert.deepEqual(cleared.published, []);
  assert.equal((await get()).pending, true);
});

test("an interrupted publish is recovered before the next read", async t => {
  const { root, get } = await fixture(t);
  await mkdir(join(root, ".local"));
  await writeFile(join(root, ".local/drafts.json"), JSON.stringify([item]));
  const updates = { published: [item], drafts: [] };
  await writeFile(join(root, ".local/transaction.json"), JSON.stringify(updates));
  const state = await get();
  assert.deepEqual(state.published, [item]);
  assert.deepEqual(state.drafts, []);
  assert.deepEqual(await get(), state);
});
