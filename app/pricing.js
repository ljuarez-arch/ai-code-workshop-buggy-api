import { catalog, coupons } from "./data.js";
import { HttpError } from "./http-error.js";

export const TAX_RATE = 0.16;
export const BASE_SHIPPING = 5.0;
export const HEAVY_ITEM_SURCHARGE = 3.0;

function roundMoney(value) {
  return Math.round(value * 100) / 100;
}

function isExpired(expiresOn, today) {
  const expiresAt = new Date(`${expiresOn}T23:59:59.999Z`);
  return today > expiresAt;
}

export function calculateOrderTotal(items, customer, coupon = null, today = new Date()) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new HttpError(400, "Order must contain at least one item");
  }

  let subtotal = 0.0;
  let taxableSubtotal = 0.0;
  let shipping = 0.0;
  let hasShippableItems = false;
  const warnings = [];

  for (const item of items) {
    const sku = item?.sku;
    const qty = item?.quantity ?? 1;
    const product = catalog[sku];

    if (!product) {
      throw new HttpError(400, `Unknown SKU: ${sku}`);
    }

    if (!Number.isSafeInteger(qty) || qty <= 0) {
      throw new HttpError(400, `Invalid quantity for SKU ${sku}`);
    }

    const lineTotal = product.price * qty;
    subtotal += lineTotal;

    if (product.taxable) {
      taxableSubtotal += lineTotal;
    }

    if (product.shippable) {
      hasShippableItems = true;
      if (product.weightKg > 1) {
        shipping += HEAVY_ITEM_SURCHARGE * qty;
      }
    }
  }

  if (hasShippableItems) {
    shipping += BASE_SHIPPING;
  }

  if (customer.tier === "premium" && subtotal >= 100) {
    shipping = 0.0;
  }

  let discount = 0.0;
  let taxableDiscount = 0.0;
  if (coupon) {
    const couponData = coupons[coupon];
    if (!couponData) {
      throw new HttpError(400, `Invalid coupon: ${coupon}`);
    }

    if (isExpired(couponData.expiresOn, today)) {
      throw new HttpError(400, `Expired coupon: ${coupon}`);
    }

    if (subtotal < couponData.minSubtotal) {
      throw new HttpError(400, `Coupon minimum subtotal not met: ${coupon}`);
    }

    const rate = couponData.percent / 100;
    discount = subtotal * rate;
    taxableDiscount = taxableSubtotal * rate;
  }

  const tax = (taxableSubtotal - taxableDiscount) * TAX_RATE;
  const total = subtotal - discount + tax + shipping;

  return {
    subtotal: roundMoney(subtotal),
    tax: roundMoney(tax),
    shipping: roundMoney(shipping),
    discount: roundMoney(discount),
    total: roundMoney(total),
    warnings,
  };
}
