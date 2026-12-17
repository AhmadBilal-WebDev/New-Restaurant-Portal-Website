import { NextResponse } from "next/server";

const API_BASE_URL = process.env.API_BASE_URL;

function noBase() {
  return NextResponse.json(
    { message: "API_BASE_URL is not configured in .env file." },
    { status: 503 }
  );
}

async function resolveFrontendDomainUrl(request) {
  const fromQuery = request.nextUrl.searchParams.get("frontendDomainUrl");
  if (fromQuery && String(fromQuery).trim()) return String(fromQuery).trim();

  // Postman / some clients send { frontendDomainUrl } even on GET.
  try {
    const contentType = request.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      const body = await request.clone().json();
      const value = body?.frontendDomainUrl;
      if (typeof value === "string" && value.trim()) return value.trim();
    }
  } catch {
    // no body / invalid JSON — ignore
  }
  return "";
}

async function buildTarget(request) {
  const baseUrl = API_BASE_URL.replace(/\/$/, "");
  const target = new URL(`${baseUrl}/api/restaurant/user/cart`);
  const frontendDomainUrl = await resolveFrontendDomainUrl(request);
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

async function GET(request) {
  if (!API_BASE_URL) return noBase();

  const authHeader = request.headers.get("authorization");
  const target = await buildTarget(request);

  try {
    const response = await fetch(target.toString(), {
      method: "GET",
      headers: {
        Accept: "application/json",
        ...(authHeader ? { Authorization: authHeader } : {})
      },
      cache: "no-store"
    });
    const data = await parseBackend(response);
    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Backend API is not reachable.";
    return NextResponse.json({ message }, { status: 503 });
  }
}

async function DELETE(request) {
  if (!API_BASE_URL) return noBase();

  const authHeader = request.headers.get("authorization");
  const target = await buildTarget(request);

  try {
    const response = await fetch(target.toString(), {
      method: "DELETE",
      headers: {
        Accept: "application/json",
        ...(authHeader ? { Authorization: authHeader } : {})
      },
      cache: "no-store"
    });
    const data = await parseBackend(response);
    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Backend API is not reachable.";
    return NextResponse.json({ message }, { status: 503 });
  }
}

export { DELETE, GET };
