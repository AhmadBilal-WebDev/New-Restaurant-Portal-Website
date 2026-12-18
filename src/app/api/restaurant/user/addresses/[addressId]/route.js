import { NextResponse } from "next/server";

const API_BASE_URL = process.env.API_BASE_URL;

function noBase() {
  return NextResponse.json(
    { message: "API_BASE_URL is not configured in .env file." },
    { status: 503 }
  );
}

function buildTarget(request, addressId) {
  const baseUrl = API_BASE_URL.replace(/\/$/, "");
  const target = new URL(
    `${baseUrl}/api/restaurant/user/addresses/${encodeURIComponent(addressId)}`
  );
  const frontendDomainUrl = request.nextUrl.searchParams.get("frontendDomainUrl");
  if (frontendDomainUrl) {
    target.searchParams.set("frontendDomainUrl", frontendDomainUrl);
  }
  return target;
}

async function parseBackend(response) {
  const text = await response.text();
  try {
    return text ? JSON.parse(text) : { message: "Empty response from backend" };
  } catch {
    return { message: text || "Backend returned non-JSON response." };
  }
}

async function proxyMutation(request, context, method) {
  if (!API_BASE_URL) return noBase();

  const params = await context.params;
  const addressId = String(params?.addressId || "").trim();
  if (!addressId) {
    return NextResponse.json({ message: "Address id is required." }, { status: 400 });
  }

  const authHeader = request.headers.get("authorization");
  const target = buildTarget(request, addressId);

  let body;
  try {
    body = await request.json();
  } catch {
    body = undefined;
  }

  if ((method === "PUT" || method === "PATCH") && body === undefined) {
    return NextResponse.json(
      { message: "Invalid or empty JSON body received." },
      { status: 400 }
    );
  }

  if (method === "DELETE" && body === undefined) {
    const frontendDomainUrl = request.nextUrl.searchParams.get("frontendDomainUrl") || "";
    body = frontendDomainUrl ? { frontendDomainUrl } : {};
  }

  const frontendDomainUrl =
    request.nextUrl.searchParams.get("frontendDomainUrl") ||
    (typeof body?.frontendDomainUrl === "string" ? body.frontendDomainUrl : "");
  if (frontendDomainUrl && !target.searchParams.get("frontendDomainUrl")) {
    target.searchParams.set("frontendDomainUrl", frontendDomainUrl);
  }

  try {
    const response = await fetch(target.toString(), {
      method,
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        ...(authHeader ? { Authorization: authHeader } : {})
      },
      body: JSON.stringify(body || {}),
      cache: "no-store"
    });
    const data = await parseBackend(response);
    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Backend API is not reachable.";
    return NextResponse.json({ message }, { status: 503 });
  }
}

async function PUT(request, context) {
  return proxyMutation(request, context, "PUT");
}

async function PATCH(request, context) {
  return proxyMutation(request, context, "PATCH");
}

async function DELETE(request, context) {
  return proxyMutation(request, context, "DELETE");
}

export { DELETE, PATCH, PUT };
