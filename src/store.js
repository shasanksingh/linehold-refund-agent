import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const crmPath = path.join(rootDir, "data", "crm.json");
const policyPath = path.join(rootDir, "data", "refund-policy.md");

let database;
let policyText;

export async function loadDatabase() {
  if (!database) {
    const raw = await readFile(crmPath, "utf8");
    database = JSON.parse(raw);
  }
  return database;
}

export async function resetDatabase() {
  const raw = await readFile(crmPath, "utf8");
  database = JSON.parse(raw);
  return database;
}

export async function loadPolicy() {
  if (!policyText) {
    policyText = await readFile(policyPath, "utf8");
  }
  return policyText;
}

export async function listCustomers() {
  const db = await loadDatabase();
  return db.customers.map((customer) => ({
    id: customer.id,
    name: customer.name,
    email: customer.email,
    tier: customer.tier,
    riskTier: customer.riskTier,
    refundCount90d: customer.refundCount90d,
    lifetimeValue: customer.lifetimeValue,
    flags: customer.flags,
    notes: customer.notes,
    orders: customer.orders.map((order) => ({
      id: order.id,
      item: order.item,
      type: order.type,
      category: order.category,
      amount: order.amount,
      currency: order.currency,
      purchasedAt: order.purchasedAt,
      deliveredAt: order.deliveredAt ?? null,
      shippingStatus: order.shippingStatus ?? null,
      refundStatus: order.refundStatus,
      finalSale: Boolean(order.finalSale),
      condition: order.condition ?? null,
      accessed: Boolean(order.accessed),
      usageSinceRenewalMinutes: order.usageSinceRenewalMinutes ?? null,
      currentPrice: order.currentPrice ?? null
    }))
  }));
}

export async function getCustomer(customerId) {
  const db = await loadDatabase();
  return db.customers.find((customer) => customer.id === customerId) ?? null;
}

export async function getOrder(customerId, orderId) {
  if (!orderId) {
    return null;
  }
  const customer = await getCustomer(customerId);
  if (!customer) {
    return null;
  }
  return customer.orders.find((order) => order.id.toLowerCase() === orderId.toLowerCase()) ?? null;
}

export async function updateOrder(customerId, orderId, patch) {
  const order = await getOrder(customerId, orderId);
  if (!order) {
    return null;
  }
  Object.assign(order, patch);
  return order;
}

export function getAsOfDate(databaseSnapshot) {
  return databaseSnapshot.asOfDate;
}
