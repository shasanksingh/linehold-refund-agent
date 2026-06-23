import http from "node:http";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getRecentEvents, resetLogEvents, runRefundAgent, subscribeToLogs } from "./src/agent.js";
import { listCustomers, loadPolicy, resetDatabase } from "./src/store.js";

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(rootDir, "public");
const portArgIndex = process.argv.indexOf("--port");
const cliPort = portArgIndex >= 0 ? process.argv[portArgIndex + 1] : null;
const port = Number(process.env.PORT ?? cliPort ?? 3000);

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon"
};

function sendJson(res, statusCode, data) {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body)
  });
  res.end(body);
}

function notFound(res) {
  sendJson(res, 404, { error: "Not found" });
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 64 * 1024) {
      const error = new Error("Request body is too large");
      error.statusCode = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw) return {};

  try {
    return JSON.parse(raw);
  } catch {
    const error = new Error("Request body must be valid JSON");
    error.statusCode = 400;
    throw error;
  }
}

async function serveStatic(req, res, pathname) {
  const requested = pathname === "/" ? "/index.html" : pathname;
  const filePath = path.normalize(path.join(publicDir, requested));
  const relative = path.relative(publicDir, filePath);

  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    sendJson(res, 403, { error: "Forbidden" });
    return;
  }

  try {
    const fileStat = await stat(filePath);
    if (!fileStat.isFile()) {
      notFound(res);
      return;
    }
    const ext = path.extname(filePath);
    res.writeHead(200, {
      "content-type": mimeTypes[ext] ?? "application/octet-stream",
      "cache-control": "no-store"
    });
    createReadStream(filePath).pipe(res);
  } catch {
    notFound(res);
  }
}

function streamLogs(req, res) {
  res.writeHead(200, {
    "content-type": "text/event-stream; charset=utf-8",
    "cache-control": "no-cache, no-transform",
    connection: "keep-alive"
  });

  res.write(`event: snapshot\ndata: ${JSON.stringify(getRecentEvents().reverse())}\n\n`);

  const unsubscribe = subscribeToLogs((event) => {
    res.write(`event: log\ndata: ${JSON.stringify(event)}\n\n`);
  });

  req.on("close", unsubscribe);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const { pathname } = url;

  try {
    if (req.method === "GET" && pathname === "/api/customers") {
      sendJson(res, 200, { customers: await listCustomers() });
      return;
    }

    if (req.method === "GET" && pathname === "/api/policy") {
      sendJson(res, 200, { policy: await loadPolicy() });
      return;
    }

    if (req.method === "GET" && pathname === "/api/logs") {
      sendJson(res, 200, { events: getRecentEvents() });
      return;
    }

    if (req.method === "GET" && pathname === "/api/logs/stream") {
      streamLogs(req, res);
      return;
    }

    if (req.method === "POST" && pathname === "/api/chat") {
      const body = await readJson(req);
      const customerId = String(body.customerId ?? "").trim();
      const message = String(body.message ?? "").trim();
      if (!customerId || !message) {
        sendJson(res, 400, { error: "customerId and message are required" });
        return;
      }
      const result = await runRefundAgent({
        customerId,
        message
      });
      sendJson(res, 200, result);
      return;
    }

    if (req.method === "POST" && pathname === "/api/reset") {
      await resetDatabase();
      resetLogEvents();
      sendJson(res, 200, { ok: true, customers: await listCustomers(), events: getRecentEvents() });
      return;
    }

    if (req.method === "GET" || req.method === "HEAD") {
      await serveStatic(req, res, decodeURIComponent(pathname));
      return;
    }

    notFound(res);
  } catch (error) {
    sendJson(res, error.statusCode ?? 500, { error: error.message });
  }
});

server.listen(port, () => {
  console.log(`LineHold Refund Agent running at http://localhost:${port}`);
});
