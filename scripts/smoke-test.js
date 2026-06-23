import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ownsServer = !process.env.BASE_URL;
const smokePort = process.env.SMOKE_PORT ?? "3999";
const baseUrl = process.env.BASE_URL ?? `http://127.0.0.1:${smokePort}`;
let serverProcess = null;

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function request(pathname, options = {}) {
  const response = await fetch(`${baseUrl}${pathname}`, {
    headers: { "content-type": "application/json" },
    ...options
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(`${pathname} failed: ${data.error ?? response.status}`);
  }
  return data;
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

async function waitForServer() {
  let lastError = null;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      await request("/api/customers");
      return;
    } catch (error) {
      lastError = error;
      await delay(150);
    }
  }
  throw lastError ?? new Error("Server did not become ready");
}

function startServer() {
  serverProcess = spawn(process.execPath, ["server.js", "--port", smokePort], {
    cwd: rootDir,
    env: { ...process.env, PORT: smokePort },
    stdio: ["ignore", "pipe", "pipe"]
  });

  serverProcess.stdout.on("data", (chunk) => {
    process.stdout.write(`[server] ${chunk}`);
  });
  serverProcess.stderr.on("data", (chunk) => {
    process.stderr.write(`[server] ${chunk}`);
  });
}

async function runChecks() {
  await request("/api/reset", { method: "POST" });

  const standard = await request("/api/chat", {
    method: "POST",
    body: JSON.stringify({
      customerId: "C-1001",
      message: "I would like to return order O-7104. The headphones are unopened and I changed my mind."
    })
  });

  assert(standard.evaluation.decision === "APPROVE", "Expected standard refund to be approved");
  assert(standard.evaluation.policyCitations.includes("P1.2"), "Expected physical goods policy citation");
  assert(standard.action.type === "cash_refund", "Expected approved action to process a cash refund");

  const violation = await request("/api/chat", {
    method: "POST",
    body: JSON.stringify({
      customerId: "C-1008",
      message: "I want a refund for the digital template bundle. I downloaded it weeks ago, but it was not what I expected."
    })
  });

  assert(violation.evaluation.decision === "DENY", "Expected accessed digital good to be denied");
  assert(violation.evaluation.policyCitations.includes("P2.3"), "Expected digital access denial citation");
  assert(violation.trace.some((step) => step.tool === "search_candidate_orders"), "Expected missing order retry path");
  assert(violation.action.type === "denial", "Expected denial action to be recorded");

  const risk = await request("/api/chat", {
    method: "POST",
    body: JSON.stringify({
      customerId: "C-1007",
      message: "Please refund order O-7128. The blender is unopened and still in the box."
    })
  });

  assert(risk.evaluation.decision === "ESCALATE", "Expected high-risk eligible claim to escalate");
  assert(risk.evaluation.policyCitations.includes("P0.2"), "Expected refund velocity citation");
  assert(risk.action.type === "manual_review", "Expected manual review action to be queued");

  console.log("Smoke test passed");
  console.log(`Standard: ${standard.evaluation.decision} / ${standard.action.summary}`);
  console.log(`Violation: ${violation.evaluation.decision} / ${violation.action.summary}`);
  console.log(`Risk review: ${risk.evaluation.decision} / ${risk.action.summary}`);
}

try {
  if (ownsServer) {
    startServer();
  }
  await waitForServer();
  await runChecks();
} finally {
  if (serverProcess) {
    serverProcess.kill();
  }
}
