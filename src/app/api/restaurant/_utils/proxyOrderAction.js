import { NextResponse } from "next/server";

const API_BASE_URL = process.env.API_BASE_URL;

/**
 * Proxy a PUT order action to the backend API.
 * @param {Request} request
 * @param {{ orderId: string, actionPath: string }} opts
 */
async function proxyOrderPutAction(request, { orderId, actionPath }) {
  if (!API_BASE_URL) {
    return NextResponse.json(
      { message: "API_BASE_URL is not configured in .env file." },
      { status: 503 }
    );
  }

  const id = String(orderId || "").trim();
  if (!id) {
    return NextResponse.json({ message: "Order id is required." }, { status: 400 });
  }

  const path = String(actionPath || "").replace(/^\/+/, "");
  if (!path) {
    return NextResponse.json({ message: "Action path is required." }, { status: 400 });
  }

  const baseUrl = API_BASE_URL.replace(/\/$/, "");
  const target = new URL(`${baseUrl}/api/restaurant/orders/${encodeURIComponent(id)}/${path}`);
  const frontendDomainUrl = request.nextUrl.searchParams.get("frontendDomainUrl");
  if (frontendDomainUrl) target.searchParams.set("frontendDomainUrl", frontendDomainUrl);

  const authHeader = request.headers.get("authorization");
  let body = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  try {
    const response = await fetch(target.toString(), {
      method: "PUT",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        ...(authHeader ? { Authorization: authHeader } : {})
      },
      body: JSON.stringify(body || {}),
      cache: "no-store"
    });

    const text = await response.text();
    let data;
    try {
      data = text ? JSON.parse(text) : { message: "Empty response from backend" };
    } catch {
      data = { message: text || "Backend returned non-JSON response." };
    }
    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Backend API is not reachable.";
    return NextResponse.json({ message }, { status: 503 });
  }
}

export { proxyOrderPutAction };
