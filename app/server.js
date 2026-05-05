import { createServer as createHttpServer } from "node:http";
import { fileURLToPath } from "node:url";
import { getCurrentCustomer, requireAdmin } from "./auth.js";
import { auditLog, orders } from "./data.js";
import { HttpError } from "./http-error.js";
import { calculateOrderTotal } from "./pricing.js";
import { revenueByCustomer } from "./reports.js";

async function readJson(request) {
  let body = "";
  for await (const chunk of request) {
    body += chunk;
  }

  if (!body) {
    return {};
  }

  try {
    return JSON.parse(body);
  } catch {
    throw new HttpError(400, "Invalid JSON body");
  }
}

function sendJson(response, statusCode, body) {
  response.writeHead(statusCode, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
}

function sendDocs(response) {
  response.writeHead(200, { "content-type": "text/html" });
  response.end(`
    <title>AI Workshop Broken Orders API</title>
    <h1>AI Workshop Broken Orders API</h1>
    <p>Available routes: GET /health, POST /orders, GET /orders/:id,
    POST /orders/:id/refund, GET /reports/revenue.</p>
  `);
}

async function handleRequest(request, response) {
  const url = new URL(request.url, "http://localhost");

  if (request.method === "GET" && url.pathname === "/health") {
    return sendJson(response, 200, { status: "ok" });
  }

  if (request.method === "GET" && url.pathname === "/docs") {
    return sendDocs(response);
  }

  const customer = getCurrentCustomer(request.headers);

  if (request.method === "POST" && url.pathname === "/orders") {
    const payload = await readJson(request);
    if (!Array.isArray(payload.items) || payload.items.length === 0) {
      throw new HttpError(400, "Order must contain at least one item");
    }

    const items = payload.items.map((item) => ({
      sku: item?.sku,
      quantity: item?.quantity ?? 1,
    }));
    const pricing = calculateOrderTotal(items, customer, payload.coupon);

    const orderId = `ord_${orders.size + 1}`;
    const order = {
      id: orderId,
      customer_id: customer.id,
      customerId: customer.id,
      items,
      coupon: payload.coupon ?? null,
      pricing,
      status: "created",
      notes: payload.notes ?? null,
    };
    orders.set(orderId, order);
    auditLog.push({ event: "order_created", orderId, customerId: customer.id });
    return sendJson(response, 200, order);
  }

  const orderMatch = url.pathname.match(/^\/orders\/([^/]+)$/);
  if (request.method === "GET" && orderMatch) {
    const order = orders.get(orderMatch[1]);
    if (!order) throw new HttpError(404, "Order not found");

    if (order.customerId !== customer.id && customer.role !== "admin") {
      throw new HttpError(403, "Access denied");
    }

    return sendJson(response, 200, order);
  }

  const refundMatch = url.pathname.match(/^\/orders\/([^/]+)\/refund$/);
  if (request.method === "POST" && refundMatch) {
    const order = orders.get(refundMatch[1]);
    if (!order) throw new HttpError(404, "Order not found");

    requireAdmin(customer);

    const payload = await readJson(request);
    const amount = payload.amount ?? order.pricing.total;
    if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0 || amount > order.pricing.total) {
      throw new HttpError(400, "Invalid refund amount");
    }

    if (order.status === "refunded") {
      throw new HttpError(409, "Order already refunded");
    }
    order.status = "refunded";
    order.refundAmount = amount;
    order.refundReason = payload.reason ?? null;
    auditLog.push({ event: "order_refunded", orderId: order.id, customerId: customer.id, amount });
    return sendJson(response, 200, { order_id: order.id, status: "refunded", amount });
  }

  if (request.method === "GET" && url.pathname === "/reports/revenue") {
    requireAdmin(customer);
    return sendJson(response, 200, revenueByCustomer(orders));
  }

  throw new HttpError(404, "Not found");
}

export function createApp() {
  return createHttpServer(async (request, response) => {
    try {
      await handleRequest(request, response);
    } catch (error) {
      if (error instanceof HttpError) {
        sendJson(response, error.statusCode, { detail: error.message });
      } else {
        sendJson(response, 500, { detail: "Internal Server Error" });
      }
    }
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const port = Number(process.env.PORT ?? 8000);
  createApp().listen(port, () => {
    console.log(`Server running at http://127.0.0.1:${port}`);
  });
}
