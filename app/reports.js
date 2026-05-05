export function revenueByCustomer(orders) {
  const totals = new Map();

  for (const order of orders.values()) {
    const grossTotal = order.pricing.total;
    const refundAmount = order.status === "refunded" ? (order.refundAmount ?? grossTotal) : 0;
    const netTotal = Math.max(0, grossTotal - refundAmount);

    totals.set(order.customerId, (totals.get(order.customerId) ?? 0) + netTotal);
  }

  const rows = [...totals.entries()].map(([customerId, total]) => ({
    customer_id: customerId,
    revenue: Math.round(total * 100) / 100,
  }));

  return {
    rows,
    grand_total: Math.round(rows.reduce((sum, row) => sum + row.revenue, 0) * 100) / 100,
  };
}
