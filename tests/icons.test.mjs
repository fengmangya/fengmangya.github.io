import { test } from "node:test";
import assert from "node:assert/strict";
import { fetchIcon } from "../scripts/icons.mjs";

const site = "https://contest.org/2026/details";
const publicIP = "93.184.216.34";
const lookup = async () => [publicIP];
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=", "base64");
const response = (data, type = "text/html") => ({
  statusCode: 200, headers: { "content-type": type }, data: Buffer.from(data),
});

test("fetches a declared touch icon, resolving relative paths against the final URL", async () => {
  const seen = [];
  const result = await fetchIcon(site, lookup, async (url, ip) => {
    seen.push([url.pathname, ip]);
    if (url.pathname === "/2026/details") return { statusCode: 301, headers: { location: "/final/" } };
    if (url.pathname === "/final/") return response(`
      <script>let str='<link rel=icon href="/bad.png" sizes="256x256">'</script>
      <link rel="shortcut icon" href="/small.ico">
      <link href='logo.png' rel='apple-touch-icon'>`);
    return response(png, "image/png");
  });
  assert.equal(result.type, "image/png");
  assert.deepEqual(result.data, png);
  assert.deepEqual(seen, ["/2026/details", "/final/", "/final/logo.png"].map(path => [path, publicIP]));
});

test("falls back to favicon.ico and rejects HTML, SVG, and spoofed media types", async () => {
  const paths = [];
  const result = await fetchIcon(site, lookup, async url => {
    paths.push(url.pathname);
    if (url.pathname === "/2026/details") return response('<link rel=icon href="/bad.png">');
    if (url.pathname === "/bad.png") return response("<svg onload='foo()'/>", "image/png");
    return response(png, "application/octet-stream");
  });
  assert.equal(result.type, "image/png");
  assert.deepEqual(paths, ["/2026/details", "/bad.png", "/favicon.ico"]);
  await assert.rejects(fetchIcon(site, lookup, async () => response(png, "text/html")));
});

test("rejects non-HTTPS, IP literals, nonstandard ports, credentials, and private networks", async () => {
  let connections = 0;
  const read = async () => { connections++; return response(png, "image/png"); };
  for (const url of ["http://contest.org", "https://127.1", "https://[::1]", "https://localhost",
    "https://contest.org:8080", "https://user@contest.org", "https://0x7f000001"]) {
    await assert.rejects(fetchIcon(url, lookup, read));
  }
  for (const address of ["10.0.0.1", "127.0.0.1", "169.254.169.254", "100.64.2.4", "172.16.0.1",
    "192.168.0.1", "0.0.0.0", "224.1.1.1", "::ffff:127.0.0.1"]) {
    await assert.rejects(fetchIcon(site, async () => [publicIP, address], read));
  }
  assert.equal(connections, 0);
});

test("redirects and rebinds cannot open an internal socket", async () => {
  let queries = 0;
  let connections = 0;
  await assert.rejects(fetchIcon(site, async () => [queries++ ? "192.168.0.1" : publicIP], async () => {
    connections++;
    return { statusCode: 302, headers: { location: "/private" } };
  }));
  assert.equal(connections, 1);
});
