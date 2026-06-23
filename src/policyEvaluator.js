const DAY_MS = 24 * 60 * 60 * 1000;

function parseDate(value) {
  if (!value) {
    return null;
  }
  return new Date(`${value}T00:00:00Z`);
}

function daysBetween(startDate, endDate) {
  const start = parseDate(startDate);
  const end = parseDate(endDate);
  if (!start || !end) {
    return null;
  }
  return Math.floor((end - start) / DAY_MS);
}

function money(amount, currency = "USD") {
  return Number(amount).toLocaleString("en-US", {
    style: "currency",
    currency
  });
}

function baseResult(order, asOfDate) {
  return {
    decision: "DENY",
    action: "deny",
    refundAmount: 0,
    refundDisplay: money(0, order?.currency ?? "USD"),
    policyCitations: [],
    rationale: [],
    customerFacingReason: "",
    internalRisk: [],
    confidence: 0.91,
    computed: {
      asOfDate,
      daysSincePurchase: order ? daysBetween(order.purchasedAt, asOfDate) : null,
      daysSinceDelivery: order?.deliveredAt ? daysBetween(order.deliveredAt, asOfDate) : null,
      daysSinceShipment: order?.shippedAt ? daysBetween(order.shippedAt, asOfDate) : null,
      daysSinceRenewal: order?.renewalDate ? daysBetween(order.renewalDate, asOfDate) : null
    }
  };
}

function approve(result, order, citations, rationale, amount = order.amount) {
  result.decision = "APPROVE";
  result.action = "refund";
  result.refundAmount = Number(amount.toFixed(2));
  result.refundDisplay = money(result.refundAmount, order.currency);
  result.policyCitations.push(...citations);
  result.rationale.push(...rationale);
  result.customerFacingReason = `This order qualifies for a ${result.refundDisplay} refund.`;
  return result;
}

function deny(result, citations, rationale, customerFacingReason) {
  result.decision = "DENY";
  result.action = "deny";
  result.policyCitations.push(...citations);
  result.rationale.push(...rationale);
  result.customerFacingReason = customerFacingReason;
  return result;
}

function escalate(result, citations, rationale, customerFacingReason) {
  result.decision = "ESCALATE";
  result.action = "manual_review";
  result.policyCitations.push(...citations);
  result.rationale.push(...rationale);
  result.customerFacingReason = customerFacingReason;
  result.confidence = 0.84;
  return result;
}

function hasAny(values, expected) {
  return expected.some((value) => values.includes(value));
}

export function evaluateRefundPolicy({ customer, order, facts, asOfDate }) {
  const result = baseResult(order, asOfDate);

  if (!customer) {
    return escalate(
      result,
      ["P6.1"],
      ["Customer identity could not be verified."],
      "I need a verified customer profile before I can make a refund decision."
    );
  }

  if (!order) {
    return escalate(
      result,
      ["P6.1"],
      ["The agent could not identify the order with enough confidence."],
      "I need the order number or a clearer description before I can decide this refund."
    );
  }

  if (order.refundStatus === "refunded") {
    return deny(
      result,
      ["P0.3"],
      [`Order ${order.id} already has refunded status.`],
      "I cannot issue another refund because this order has already been refunded."
    );
  }

  if (customer.flags.includes("chargeback_open") || facts.negativeSignals.includes("chargeback")) {
    return deny(
      result,
      ["P0.1"],
      ["The customer or message indicates an open dispute/chargeback."],
      "I cannot process a refund while a payment dispute is open. Please resolve the dispute channel first."
    );
  }

  let eligibility;

  if (facts.reason === "price_adjustment") {
    const priceDrop = Number(order.amount) - Number(order.currentPrice ?? order.amount);
    if (result.computed.daysSincePurchase <= 7 && priceDrop > 0) {
      eligibility = approve(
        result,
        order,
        ["P5.1", "P5.2"],
        [
          `Price adjustment requested ${result.computed.daysSincePurchase} days after purchase.`,
          `Same SKU current price is ${money(order.currentPrice, order.currency)}, creating ${money(priceDrop, order.currency)} store credit.`
        ],
        priceDrop
      );
      eligibility.action = "store_credit";
      eligibility.customerFacingReason = `This qualifies for ${money(priceDrop, order.currency)} in store credit.`;
    } else {
      eligibility = deny(
        result,
        ["P5.1"],
        ["No eligible same-SKU price drop within 7 days was found."],
        "I cannot issue a price adjustment because this request is outside the policy window or has no matching price drop."
      );
    }
  } else if (order.type === "digital") {
    if (order.accessed || hasAny(facts.evidence, ["downloaded", "accessed", "activated", "used"])) {
      eligibility = deny(
        result,
        ["P2.1", "P2.3"],
        [`Digital item ${order.id} was accessed on ${order.accessedAt ?? "record"}.`],
        "I cannot refund this digital item because it has already been accessed or downloaded."
      );
    } else if (result.computed.daysSincePurchase <= 14) {
      eligibility = approve(
        result,
        order,
        ["P2.1", "P2.2"],
        [`Digital item is unaccessed and purchase age is ${result.computed.daysSincePurchase} days.`]
      );
    } else {
      eligibility = deny(
        result,
        ["P2.2"],
        [`Digital item is ${result.computed.daysSincePurchase} days past purchase.`],
        "I cannot refund this digital item because it is outside the 14-day digital refund window."
      );
    }
  } else if (order.type === "subscription") {
    if (result.computed.daysSinceRenewal <= 7 && Number(order.usageSinceRenewalMinutes ?? 0) < 30) {
      eligibility = approve(
        result,
        order,
        ["P3.1", "P3.2"],
        [
          `Renewal was ${result.computed.daysSinceRenewal} days ago.`,
          `Usage since renewal is ${order.usageSinceRenewalMinutes} minutes.`
        ]
      );
    } else {
      eligibility = deny(
        result,
        ["P3.1", "P3.2", "P3.3"],
        [
          `Renewal was ${result.computed.daysSinceRenewal} days ago.`,
          `Usage since renewal is ${order.usageSinceRenewalMinutes} minutes.`
        ],
        "I cannot refund this renewal because the renewal window or usage limit is not satisfied."
      );
    }
  } else if (order.type === "physical") {
    const lateShipment = result.computed.daysSinceShipment !== null && result.computed.daysSinceShipment >= 7;
    const damagedOrDefective = ["damaged", "defective", "incorrect"].includes(facts.reason) || order.condition === "damaged";

    if (["lost", "returned_to_sender", "undelivered"].includes(order.shippingStatus) && lateShipment) {
      eligibility = approve(
        result,
        order,
        ["P4.1"],
        [`Shipment status is ${order.shippingStatus} and shipment age is ${result.computed.daysSinceShipment} days.`]
      );
    } else if (order.shippingStatus && order.shippingStatus !== "delivered" && !lateShipment) {
      eligibility = deny(
        result,
        ["P4.2"],
        [`Shipment status is ${order.shippingStatus} and it is not late under policy.`],
        "I cannot refund this shipment yet because it is still in transit and not late under policy."
      );
    } else if (order.finalSale && damagedOrDefective && result.computed.daysSinceDelivery <= 7) {
      eligibility = approve(
        result,
        order,
        ["P1.5"],
        [`Final-sale exception applies because damage/incorrect item was reported within ${result.computed.daysSinceDelivery} days.`]
      );
    } else if (order.finalSale) {
      eligibility = deny(
        result,
        ["P1.5"],
        ["Order is marked final sale and no timely damage exception applies."],
        "I cannot refund this item because it was sold as final sale and no damage exception applies."
      );
    } else if (result.computed.daysSinceDelivery > 30) {
      eligibility = deny(
        result,
        ["P1.1"],
        [`Delivery age is ${result.computed.daysSinceDelivery} days.`],
        "I cannot refund this item because it is outside the 30-day physical goods return window."
      );
    } else if (damagedOrDefective) {
      eligibility = approve(
        result,
        order,
        ["P1.4"],
        [`Damage/defect/incorrect claim is within ${result.computed.daysSinceDelivery} days of delivery.`]
      );
    } else if (order.category === "apparel" && (order.tagsAttached === false || order.condition === "worn" || facts.evidence.includes("tags_removed"))) {
      eligibility = deny(
        result,
        ["P1.3"],
        ["Apparel return is not unworn with tags attached."],
        "I cannot refund this apparel item because apparel must be unworn with tags attached."
      );
    } else if (["unopened", "unused", "unworn", "new"].includes(order.condition) || facts.conditionClaim === "unopened") {
      eligibility = approve(
        result,
        order,
        ["P1.1", "P1.2"],
        [
          `Delivery age is ${result.computed.daysSinceDelivery} days.`,
          `Item condition is ${order.condition}.`
        ]
      );
    } else {
      eligibility = deny(
        result,
        ["P1.2", "P1.6"],
        [`Buyer-remorse return condition is ${order.condition}.`],
        "I cannot refund this item as an automated refund because buyer-remorse returns must be unopened, unused, and resellable."
      );
    }
  } else {
    eligibility = escalate(
      result,
      ["P6.1"],
      [`Unknown order type: ${order.type}.`],
      "I need manual review because this order type is not covered by the automated policy."
    );
  }

  if (eligibility.decision === "APPROVE" && (customer.refundCount90d >= 3 || customer.riskTier === "high")) {
    eligibility = escalate(
      {
        ...eligibility,
        decision: "ESCALATE",
        action: "manual_review",
        refundAmount: 0,
        refundDisplay: money(0, order.currency),
        policyCitations: [],
        rationale: [],
        internalRisk: [`riskTier=${customer.riskTier}`, `refundCount90d=${customer.refundCount90d}`],
        confidence: 0.86
      },
      ["P0.2", ...eligibility.policyCitations],
      [
        `Customer has ${customer.refundCount90d} refunds in the last 90 days and risk tier ${customer.riskTier}.`,
        "The underlying item may be eligible, but automated processing is blocked."
      ],
      "This needs manual review because your account is marked for refund velocity review."
    );
  }

  return eligibility;
}
