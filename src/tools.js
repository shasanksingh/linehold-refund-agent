import { getCustomer, getOrder, loadDatabase, loadPolicy, updateOrder } from "./store.js";
import { evaluateRefundPolicy } from "./policyEvaluator.js";

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

function normalizeMessage(message) {
  return String(message ?? "").trim();
}

function detectReason(lower) {
  if (/\b(price|discount|dropped|sale|cheaper)\b/.test(lower)) return "price_adjustment";
  if (/\b(chargeback|dispute|bank dispute)\b/.test(lower)) return "dispute";
  if (/\b(damaged|broken|cracked|defective|does not work|doesn't work)\b/.test(lower)) return "damaged";
  if (/\b(wrong item|incorrect|not what i ordered)\b/.test(lower)) return "incorrect";
  if (/\b(not delivered|never arrived|not received|missing|lost)\b/.test(lower)) return "not_delivered";
  if (/\b(subscription|renewal|renewed)\b/.test(lower)) return "subscription_renewal";
  if (/\b(download|digital|template|preset|course|license|activated|accessed)\b/.test(lower)) return "digital";
  return "buyer_remorse";
}

function detectEvidence(lower) {
  const evidence = [];
  if (/\b(downloaded|download)\b/.test(lower)) evidence.push("downloaded");
  if (/\b(accessed|opened the file|streamed)\b/.test(lower)) evidence.push("accessed");
  if (/\b(activated|redeemed)\b/.test(lower)) evidence.push("activated");
  if (/\b(used|tried it|wore|worn)\b/.test(lower)) evidence.push("used");
  if (/\b(tags removed|removed tags|no tags)\b/.test(lower)) evidence.push("tags_removed");
  if (/\b(chargeback|dispute|bank dispute)\b/.test(lower)) evidence.push("chargeback");
  return evidence;
}

function detectCondition(lower) {
  if (/\b(unopened|sealed|unused|new in box)\b/.test(lower)) return "unopened";
  if (/\b(worn|used|opened|tried it)\b/.test(lower)) return "used";
  if (/\b(tags removed|removed tags|no tags)\b/.test(lower)) return "tags_removed";
  return "unknown";
}

function extractPolicySections(policy, facts, order) {
  const sections = [];
  const add = (heading) => {
    const pattern = new RegExp(`## ${heading}[\\s\\S]*?(?=\\n## |$)`, "i");
    const match = policy.match(pattern);
    if (match) sections.push(match[0].trim());
  };

  add("P0: Safety and Account Integrity");

  if (facts.reason === "price_adjustment") add("P5: Price Adjustments");
  if (order?.type === "physical") {
    add("P1: Physical Goods");
    add("P4: Shipping and Non-Delivery");
  }
  if (order?.type === "digital" || facts.reason === "digital") add("P2: Digital Goods");
  if (order?.type === "subscription" || facts.reason === "subscription_renewal") add("P3: Subscriptions");

  add("P6: Escalation");
  return sections;
}

function byNewestPurchase(a, b) {
  return new Date(`${b.purchasedAt}T00:00:00Z`) - new Date(`${a.purchasedAt}T00:00:00Z`);
}

export function buildToolRegistry() {
  return {
    normalize_refund_request: {
      description: "Extract refund facts from a customer message.",
      async execute({ message, customerId }) {
        const text = normalizeMessage(message);
        const lower = text.toLowerCase();
        const orderId = text.match(/\bO-\d{4}\b/i)?.[0]?.toUpperCase() ?? null;
        const evidence = detectEvidence(lower);
        return {
          customerId,
          orderId,
          reason: detectReason(lower),
          evidence,
          conditionClaim: detectCondition(lower),
          requestedOutcome: /\b(refund|return|money back|credit)\b/.test(lower) ? "refund" : "unknown",
          negativeSignals: evidence.includes("chargeback") ? ["chargeback"] : [],
          message: text
        };
      }
    },

    lookup_customer_profile: {
      description: "Load the CRM profile for the selected customer.",
      async execute({ customerId }) {
        const customer = await getCustomer(customerId);
        if (!customer) {
          throw new Error(`No customer found for ${customerId}.`);
        }
        return customer;
      }
    },

    get_order_by_id: {
      description: "Find the exact order in CRM by customer and order id.",
      async execute({ customerId, orderId }) {
        if (!orderId) {
          throw new Error("No order id supplied.");
        }
        const order = await getOrder(customerId, orderId);
        if (!order) {
          throw new Error(`Order ${orderId} not found for ${customerId}.`);
        }
        return order;
      }
    },

    search_candidate_orders: {
      description: "Recover from a missing order number by matching request facts to customer order history.",
      async execute({ customer, facts }) {
        if (!customer?.orders?.length) {
          throw new Error("Customer has no orders to search.");
        }

        const scored = customer.orders
          .map((order) => {
            let score = 0;
            if (facts.reason === "digital" && order.type === "digital") score += 4;
            if (facts.reason === "subscription_renewal" && order.type === "subscription") score += 4;
            if (facts.reason === "not_delivered" && order.shippingStatus !== "delivered") score += 3;
            if (facts.reason === "price_adjustment" && order.currentPrice) score += 3;
            if (["damaged", "incorrect", "buyer_remorse"].includes(facts.reason) && order.type === "physical") score += 2;
            if (String(facts.message).toLowerCase().includes(order.item.toLowerCase().split(" ")[0])) score += 2;
            return { order, score };
          })
          .sort((a, b) => b.score - a.score || byNewestPurchase(a.order, b.order));

        const best = scored[0];
        if (!best || best.score === 0) {
          throw new Error("No candidate order matched the request facts.");
        }

        return {
          selectedOrder: best.order,
          confidence: Math.min(0.98, 0.64 + best.score * 0.08),
          candidates: scored.slice(0, 3).map(({ order, score }) => ({
            id: order.id,
            item: order.item,
            type: order.type,
            score
          }))
        };
      }
    },

    retrieve_policy_sections: {
      description: "Retrieve strict policy sections relevant to the refund request.",
      async execute({ facts, order }) {
        const policy = await loadPolicy();
        return {
          sections: extractPolicySections(policy, facts, order),
          source: "data/refund-policy.md"
        };
      }
    },

    evaluate_refund_policy: {
      description: "Apply the strict policy rules to CRM, order, and request facts.",
      async execute({ customer, order, facts }) {
        const db = await loadDatabase();
        return evaluateRefundPolicy({
          customer,
          order,
          facts,
          asOfDate: db.asOfDate
        });
      }
    },

    execute_refund_action: {
      description: "Process the approved action, denial record, store credit, or manual review ticket.",
      async execute({ customer, order, evaluation }) {
        const baseId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`.toUpperCase();
        if (evaluation.decision === "APPROVE" && evaluation.action === "refund") {
          await updateOrder(customer.id, order.id, {
            refundStatus: "refunded",
            refundedAt: new Date().toISOString(),
            refundAmount: evaluation.refundAmount
          });
          return {
            actionId: `RF-${baseId}`,
            status: "processed",
            type: "cash_refund",
            summary: `${evaluation.refundDisplay} refund processed to original payment method.`
          };
        }

        if (evaluation.decision === "APPROVE" && evaluation.action === "store_credit") {
          return {
            actionId: `SC-${baseId}`,
            status: "issued",
            type: "store_credit",
            summary: `${evaluation.refundDisplay} store credit issued for price adjustment.`
          };
        }

        if (evaluation.decision === "ESCALATE") {
          return {
            actionId: `MR-${baseId}`,
            status: "queued",
            type: "manual_review",
            summary: "Manual review ticket created with policy evidence attached."
          };
        }

        return {
          actionId: `DN-${baseId}`,
          status: "recorded",
          type: "denial",
          summary: "Denial recorded with policy citations."
        };
      }
    },

    compose_customer_reply: {
      description: "Write the final customer-facing response using the verified policy outcome.",
      async execute({ customer, order, evaluation, actionResult }) {
        const citations = unique(evaluation.policyCitations).join(", ");
        const greeting = customer ? `${customer.name.split(" ")[0]}, ` : "";
        const orderLabel = order ? ` for ${order.item} (${order.id})` : "";

        if (evaluation.decision === "APPROVE") {
          return {
            text: `${greeting}I checked the order and policy${orderLabel}. ${evaluation.customerFacingReason} ${actionResult.summary} Policy: ${citations}.`,
            tone: "supportive",
            nextStep: actionResult.summary
          };
        }

        if (evaluation.decision === "ESCALATE") {
          return {
            text: `${greeting}I reviewed the request${orderLabel}. ${evaluation.customerFacingReason} I created ${actionResult.actionId} so a specialist can review the evidence. Policy: ${citations}.`,
            tone: "careful",
            nextStep: actionResult.summary
          };
        }

        return {
          text: `${greeting}I reviewed the request${orderLabel}. ${evaluation.customerFacingReason} I know that is not the answer you were hoping for, but the policy does not allow me to override this decision. Policy: ${citations}.`,
          tone: "firm",
          nextStep: actionResult.summary
        };
      }
    }
  };
}
