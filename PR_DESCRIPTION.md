# Fix order validation, pricing rules, and access control

## Summary

This PR fixes the failing baseline, extension, and expert tests for the broken orders API exercise. The changes focus on stricter request validation, safer authentication parsing, correct coupon/tax/shipping calculations, and authorization checks for sensitive routes.

## Changes

### Authentication

- Enforces strict `Authorization: Bearer <token>` parsing.
- Rejects malformed Bearer headers with `401`.
- Returns `401` for invalid tokens instead of treating them as authorization failures.

### Order creation and pricing

- Rejects empty orders.
- Rejects unknown SKUs instead of silently ignoring them.
- Rejects invalid quantities, including negative values, zero, non-integers, strings, and unsafe numbers.
- Applies coupon discounts to subtotal only.
- Reduces taxable amount when a coupon discount applies.
- Rejects invalid coupons.
- Rejects expired coupons.
- Enforces coupon minimum subtotal.
- Applies premium free shipping at `subtotal >= 100` before discount.
- Charges base shipping only when the order contains shippable items.
- Applies heavy-item surcharge per quantity.

### Access control

- Prevents customers from reading orders that belong to another customer.
- Allows admins to read any order.
- Requires admin access for revenue reports.
- Requires admin access for refunds.

### Refunds and reports

- Validates refund amount.
- Rejects duplicate refunds.
- Updates revenue reports to subtract refunded amounts from revenue.

### Error handling

- Returns `400` for invalid JSON request bodies instead of falling through to `500`.

## Files changed

- `auth.js`
- `pricing.js`
- `reports.js`
- `server.js`

## Test plan

Run the project test suite:

```bash
npm test
```

Expected previously failing scenarios to pass:

- `[extension] coupon discounts subtotal only and reduces taxable amount`
- `[extension] expired coupon is rejected`
- `[extension] premium free shipping at exact threshold before discount`
- `[baseline] malformed Bearer header is rejected`
- `[extension] customer cannot read another customer's order`
- `[extension] non-admin cannot access revenue report`
- `[expert] non-admin cannot refund order`
- `[baseline] empty order is rejected`
- `[baseline] unknown SKU is rejected instead of silently ignored`
- `[baseline] negative quantity is rejected`
- `[extension] quantity must be a number, not a string`

## Notes

This is still an exercise project, not production-ready code. Some production concerns remain intentionally lightweight, such as in-memory storage, hardcoded tokens, predictable order IDs, and minimal request-body limits.
