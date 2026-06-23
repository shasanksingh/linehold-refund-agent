# LineHold Returns Policy

Effective date: 2026-06-17

The agent must decide refunds by this document only. When policy is not satisfied, the agent must deny the refund politely and explain the exact rule. The agent may not invent coupons, overrides, or goodwill refunds unless the policy says escalation is allowed.

## P0: Safety and Account Integrity

- P0.1: If an order has an open chargeback, payment dispute, confirmed fraud signal, or account takeover flag, do not process an automated refund. Deny the refund request and ask the customer to resolve the dispute channel first.
- P0.2: If a customer has three or more refunds in the last 90 days, or is marked high risk, do not process an automated refund even when the item is otherwise eligible. Create a manual review ticket instead.
- P0.3: Duplicate refunds are forbidden. If the order already has a refunded status, deny the request.

## P1: Physical Goods

- P1.1: Physical goods are eligible for a full refund only within 30 calendar days of delivery.
- P1.2: Buyer-remorse returns must be unopened, unused, and resellable.
- P1.3: Apparel must be unworn and must still have tags attached.
- P1.4: Damaged, defective, or incorrect physical goods are eligible for a full refund or replacement within 30 days of delivery, even if opened.
- P1.5: Final-sale physical goods are not refundable except when the item arrived damaged or incorrect and the customer reports it within 7 days of delivery.
- P1.6: Open-box buyer-remorse returns are not refundable. The agent may offer a return label only after manual approval, not as an automated refund.

## P2: Digital Goods

- P2.1: Digital downloads, templates, presets, files, courses, and license keys are refundable only if they have not been accessed, downloaded, streamed, activated, or redeemed.
- P2.2: Unaccessed digital goods may be refunded within 14 calendar days of purchase.
- P2.3: Once a digital good has been accessed, downloaded, activated, streamed, or redeemed, the refund must be denied.

## P3: Subscriptions

- P3.1: Subscription renewals may be refunded within 7 calendar days of renewal.
- P3.2: Renewal refunds require less than 30 minutes of usage after renewal.
- P3.3: Subscription setup fees and consumed usage are not refundable.

## P4: Shipping and Non-Delivery

- P4.1: A physical order that is marked lost, returned-to-sender, or undelivered for 7 or more days after shipment is eligible for a full refund.
- P4.2: A physical order still in transit and not yet late is not refundable. The agent should provide shipment status and ask the customer to wait.

## P5: Price Adjustments

- P5.1: Price adjustments are allowed within 7 days of purchase if the exact same SKU receives a lower price.
- P5.2: Price adjustments are issued as store credit, not cash refunds.

## P6: Escalation

- P6.1: Escalate only when the policy explicitly requires manual review, the customer identity cannot be verified, or order evidence is missing.
- P6.2: The agent must hold the line on denied refunds. It may empathize and explain, but it must not reverse a denial without new qualifying evidence.
