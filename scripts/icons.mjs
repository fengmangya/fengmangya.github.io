import { resolve4 } from "node:dns/promises";
import { request } from "node:https";
import { isIP } from "node:net";

function safeUrl(input, base) {
  const url = new URL(input, base);
  if (url.protocol !== "https:" || url.port || url.username || url.password ||
      url.href.length > 4096 || !/^(?:[a-z0-9-]+\.)+[a-z]{2,63}$/.test(url.hostname) ||
      /\.(local|localhost|internal|home|lan|test|invalid|example|onion|arpa)$/.test(url.hostname))
    throw Error("Unsupported URL");
  return url;
}

// Only connect to public A records. Exclude private, loopback, link-local,
// shared, documentation, benchmarking, multicast and reserved blocks.
function isPublic(ip) {
  if (isIP(ip) !== 4) return false;
  const [a, b, c] = ip.split(".").map(Number);
  return !(a === 0 || a === 10 || a === 127 || a >= 224 ||
    a === 100 && b >= 64 && b <= 127 ||
    a === 169 && b === 254 ||
    a === 172 && b >= 16 && b <= 31 ||
    a === 192 && (b === 0 || b === 168 || b === 88 && c === 99) ||
    a === 198 && (b === 18 || b === 19 || b === 51 && c === 100) ||
    a === 203 && b === 0 && c === 113);
}

function download(url, ip, signal, html) {
  return new Promise((resolve, reject) => {
    const limit = html ? 256 * 1024 : 1024 * 1024;
    // Pin the socket to the checked IP, keeping SNI and TLS verification on the
    // official host. No credentials, cookies, proxy, DNS re-lookup or socket reuse.
    const req = request({
      hostname: ip, servername: url.hostname, port: 443, agent: false, signal,
      rejectUnauthorized: true, method: "GET", path: url.pathname + url.search,
      headers: { Host: url.hostname, Accept: html ? "text/html" : "image/*",
        "Accept-Encoding": "identity", "User-Agent": "TRACE-Icon/1.0" },
    }, res => {
      const { statusCode, headers } = res;
      const parts = [];
      let total = 0;
      function finish() { resolve({ statusCode, headers, data: Buffer.concat(parts) }); }
      res.on("error", reject);
      if (statusCode !== 200) {
        finish();
        res.destroy();
        return;
      }
      res.on("data", part => {
        if (total + part.length > limit) {
          if (html) {
            parts.push(part.subarray(0, limit - total));
            finish();
          } else reject(Error("Image too large"));
          res.destroy();
          return;
        }
        parts.push(part);
        total += part.length;
      });
      res.on("end", finish);
    });
    req.on("error", reject);
    req.end();
  });
}

function candidates(data, base) {
  const text = data.toString("utf8").split(/<\/head\b/i)[0]
    .replace(/<!--[\s\S]*?-->|<(script|style|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "");
  const links = new Map();
  for (const [tag] of text.matchAll(/<link\s[^>]{1,4096}>/gi)) {
    const attrs = Object.create(null);
    for (const [, key, a, b, c] of tag.matchAll(/\s([\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g))
      attrs[key.toLowerCase()] = a ?? b ?? c;
    if (!attrs.href || !/(^|\s)(icon|apple-touch-icon(-precomposed)?)(\s|$)/i.test(attrs.rel) ||
        /svg/i.test(attrs.type) || /\.svg([?#]|$)/i.test(attrs.href)) continue;
    try {
      const url = safeUrl(attrs.href.replace(/&amp;/gi, "&"), base);
      const size = parseInt(attrs.sizes, 10) || (/apple/i.test(attrs.rel) ? 180 : 32);
      links.set(url.href, Math.min(size, 256));
    } catch { /* Skip unsupported schemes. */ }
  }
  const ranked = [...links].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([href]) => href);
  return new Set([...ranked, new URL("/favicon.ico", base).href]);
}

function imageType(data) {
  if (data.length < 16) return null;
  const magic = data.subarray(0, 12).toString("hex");
  if (magic.startsWith("89504e470d0a1a0a")) return "image/png";
  if (magic.startsWith("ffd8ff")) return "image/jpeg";
  if (magic.startsWith("474946383761") || magic.startsWith("474946383961")) return "image/gif";
  if (magic.startsWith("52494646") && magic.endsWith("57454250")) return "image/webp";
  if (magic.startsWith("00000100") && data.readUInt16LE(4) && data.length >= 22) return "image/x-icon";
  return null;
}

export async function fetchIcon(input, lookup = resolve4, read = download) {
  const start = safeUrl(input);
  const signal = AbortSignal.timeout(7000);
  const aborted = new Promise((_, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  });
  async function get(url, html) {
    for (let hops = 0; hops <= 3; hops++) {
      signal.throwIfAborted();
      const addresses = await Promise.race([Promise.resolve().then(() => lookup(url.hostname)), aborted]);
      if (!addresses.length || !addresses.every(isPublic)) throw Error("Invalid address");
      const { statusCode, headers, data } = await read(url, addresses[0], signal, html);
      if ([301, 302, 303, 307, 308].includes(statusCode) && headers.location) {
        url = safeUrl(headers.location, url);
        continue;
      }
      if (statusCode !== 200) throw Error("Unavailable");
      return { url, data, mime: headers["content-type"] || "" };
    }
    throw Error("Redirect limit");
  }
  const page = await get(start, true).catch(() => null);
  const html = page && /^text\/html\b/i.test(page.mime) ? page.data : Buffer.alloc(0);
  for (const candidate of candidates(html, page?.url ?? start)) {
    signal.throwIfAborted();
    const result = await get(safeUrl(candidate), false).catch(() => null);
    if (!result || /html|svg|javascript|xml/i.test(result.mime)) continue;
    const type = imageType(result.data);
    if (type) return { type, data: result.data };
  }
  throw Error("No supported icon");
}

export function iconPlugin() {
  return {
    name: "trace-official-icons", apply: "serve",
    configureServer(server) {
      server.middlewares.use("/__icon", async (req, res) => {
        const h = req.headers;
        res.setHeader("Cache-Control", "no-store");
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
        if (req.method !== "POST" || h["x-trace"] !== "1" || h["content-type"]?.split(";")[0] !== "application/json" ||
            !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress) ||
            !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(h.host) || h.origin !== "http://" + h.host ||
            h["sec-fetch-site"] === "cross-site") return res.writeHead(403).end();
        try {
          const chunks = [];
          let size = 0;
          for await (const chunk of req) {
            size += chunk.length;
            if (size > 16384) return res.writeHead(413).end();
            chunks.push(chunk);
          }
          const { url } = JSON.parse(Buffer.concat(chunks).toString("utf8"));
          if (typeof url !== "string") return res.writeHead(400).end();
          const icon = await fetchIcon(url);
          res.writeHead(200, { "Content-Type": icon.type }).end(icon.data);
        } catch { res.writeHead(404).end(); }
      });
    },
  };
}
