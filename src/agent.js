import { buildToolRegistry } from "./tools.js";

const logEvents = [];
const subscribers = new Set();
let sequence = 0;

function nowIso() {
  return new Date().toISOString();
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function compact(value, depth = 0) {
  if (value === null || value === undefined) return value;
  if (typeof value !== "object") return value;
  if (depth > 2) return "[object]";

  if (Array.isArray(value)) {
    return value.slice(0, 5).map((item) => compact(item, depth + 1));
  }

  if (value.id && value.name && value.orders) {
    return {
      id: value.id,
      name: value.name,
      tier: value.tier,
      riskTier: value.riskTier,
      refundCount90d: value.refundCount90d,
      flags: value.flags,
      orderCount: value.orders.length
    };
  }

  if (value.id && value.item && value.type) {
    return {
      id: value.id,
      item: value.item,
      type: value.type,
      category: value.category,
      amount: value.amount,
      refundStatus: value.refundStatus,
      shippingStatus: value.shippingStatus,
      condition: value.condition,
      accessed: value.accessed ?? undefined,
      finalSale: value.finalSale
    };
  }

  return Object.fromEntries(
    Object.entries(value)
      .slice(0, 12)
      .map(([key, item]) => [key, compact(item, depth + 1)])
  );
}

export function emitLog(event) {
  const enriched = {
    id: `evt-${++sequence}`,
    at: nowIso(),
    ...event
  };
  logEvents.push(enriched);
  if (logEvents.length > 240) {
    logEvents.shift();
  }

  for (const send of subscribers) {
    send(enriched);
  }
  return enriched;
}

export function getRecentEvents() {
  return logEvents.slice(-160).reverse();
}

export function resetLogEvents() {
  logEvents.length = 0;
  sequence = 0;
  emitLog({
    runId: "system",
    kind: "system",
    status: "ready",
    title: "linehold_agent",
    summary: "Demo state reset. CRM data, refund statuses, and reasoning stream are ready."
  });
}

export function subscribeToLogs(send) {
  subscribers.add(send);
  return () => subscribers.delete(send);
}

async function callTool({ runId, registry, trace, name, input }) {
  const tool = registry[name];
  if (!tool) {
    throw new Error(`Unknown tool ${name}`);
  }

  const startedAt = Date.now();
  emitLog({
    runId,
    kind: "tool",
    status: "running",
    title: name,
    summary: tool.description,
    input: compact(input)
  });

  try {
    await sleep(110 + Math.floor(Math.random() * 140));
    const output = await tool.execute(input);
    const durationMs = Date.now() - startedAt;
    const event = emitLog({
      runId,
      kind: "tool",
      status: "ok",
      title: name,
      summary: `Completed in ${durationMs}ms`,
      output: compact(output),
      durationMs
    });
    trace.push({ tool: name, status: "ok", durationMs, eventId: event.id });
    return { ok: true, output };
  } catch (error) {
    const durationMs = Date.now() - startedAt;
    const event = emitLog({
      runId,
      kind: "tool",
      status: "failed",
      title: name,
      summary: error.message,
      durationMs
    });
    trace.push({ tool: name, status: "failed", durationMs, error: error.message, eventId: event.id });
    return { ok: false, error: error.message };
  }
}

function plannerLog(runId, summary, details = {}) {
  emitLog({
    runId,
    kind: "planner",
    status: "thinking",
    title: "planner",
    summary,
    output: compact(details)
  });
}

export async function runRefundAgent({ customerId, message }) {
  const runId = `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const registry = buildToolRegistry();
  const trace = [];

  emitLog({
    runId,
    kind: "run",
    status: "started",
    title: "customer_request",
    summary: `Received refund request from ${customerId}.`,
    input: { customerId, message }
  });

  const factsResult = await callTool({
    runId,
    registry,
    trace,
    name: "normalize_refund_request",
    input: { customerId, message }
  });

  const facts = factsResult.ok
    ? factsResult.output
    : {
        customerId,
        orderId: null,
        reason: "unknown",
        evidence: [],
        conditionClaim: "unknown",
        requestedOutcome: "unknown",
        negativeSignals: [],
        message
      };

  plannerLog(runId, "Request facts extracted; selecting CRM lookup and order verification tools.", {
    reason: facts.reason,
    orderId: facts.orderId ?? "missing"
  });

  const customerResult = await callTool({
    runId,
    registry,
    trace,
    name: "lookup_customer_profile",
    input: { customerId: facts.customerId }
  });
  const customer = customerResult.ok ? customerResult.output : null;

  let order = null;
  const exactOrder = await callTool({
    runId,
    registry,
    trace,
    name: "get_order_by_id",
    input: { customerId: facts.customerId, orderId: facts.orderId }
  });

  if (exactOrder.ok) {
    order = exactOrder.output;
  } else if (customer) {
    plannerLog(runId, "Exact order lookup failed; retrying with candidate search over CRM order history.", {
      failedReason: exactOrder.error,
      recoveryTool: "search_candidate_orders"
    });
    const candidateResult = await callTool({
      runId,
      registry,
      trace,
      name: "search_candidate_orders",
      input: { customer, facts }
    });
    if (candidateResult.ok) {
      order = candidateResult.output.selectedOrder;
      facts.orderId = order.id;
      plannerLog(runId, "Recovered likely order from request facts.", {
        selectedOrder: order.id,
        confidence: candidateResult.output.confidence,
        candidates: candidateResult.output.candidates
      });
    }
  }

  const policyResult = await callTool({
    runId,
    registry,
    trace,
    name: "retrieve_policy_sections",
    input: { facts, order }
  });

  plannerLog(runId, "Policy evidence retrieved; running deterministic policy validator before any action.", {
    policySections: policyResult.ok ? policyResult.output.sections.length : 0
  });

  const evaluationResult = await callTool({
    runId,
    registry,
    trace,
    name: "evaluate_refund_policy",
    input: { customer, order, facts }
  });

  const evaluation = evaluationResult.ok
    ? evaluationResult.output
    : {
        decision: "ESCALATE",
        action: "manual_review",
        refundAmount: 0,
        refundDisplay: "$0.00",
        policyCitations: ["P6.1"],
        rationale: [evaluationResult.error],
        customerFacingReason: "I need manual review because the policy validator could not complete safely.",
        internalRisk: [],
        confidence: 0.5
      };

  plannerLog(runId, "Decision locked; action tool is constrained by the validator output.", {
    decision: evaluation.decision,
    action: evaluation.action,
    citations: evaluation.policyCitations
  });

  const actionResult = await callTool({
    runId,
    registry,
    trace,
    name: "execute_refund_action",
    input: { customer, order, evaluation }
  });

  const replyResult = await callTool({
    runId,
    registry,
    trace,
    name: "compose_customer_reply",
    input: {
      customer,
      order,
      evaluation,
      actionResult: actionResult.ok ? actionResult.output : { summary: "No action was taken.", actionId: "N/A" }
    }
  });

  const reply = replyResult.ok
    ? replyResult.output.text
    : "I reviewed the request, but I need a human teammate to review it before I can safely respond.";

  emitLog({
    runId,
    kind: "run",
    status: "finished",
    title: "agent_result",
    summary: `${evaluation.decision}: ${evaluation.customerFacingReason}`,
    output: {
      decision: evaluation.decision,
      action: evaluation.action,
      citations: evaluation.policyCitations,
      traceLength: trace.length
    }
  });

  return {
    runId,
    reply,
    facts,
    customer: customer
      ? {
          id: customer.id,
          name: customer.name,
          tier: customer.tier,
          riskTier: customer.riskTier,
          refundCount90d: customer.refundCount90d
        }
      : null,
    order: order ? compact(order) : null,
    policySections: policyResult.ok ? policyResult.output.sections : [],
    evaluation,
    action: actionResult.ok ? actionResult.output : null,
    trace
  };
}

resetLogEvents();
