import { NextResponse } from "next/server";

const API_BASE_URL = process.env.API_BASE_URL;

async function POST(request) {
  if (!API_BASE_URL) {
    return NextResponse.json(
      { message: "API_BASE_URL is not configured in .env file." },
      { status: 503 }
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { message: "Invalid or empty JSON body received." },
      { status: 400 }
    );
  }

  // Backend only accepts: cod | card | wallet | other
  const rawPay = String(body?.paymentMethod || "cod")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  let paymentMethod = "cod";
  if (
    rawPay === "cod" ||
    rawPay === "cash" ||
    rawPay === "cash_on_delivery" ||
    rawPay === "cashondelivery"
  ) {
    paymentMethod = "cod";
  } else if (rawPay === "card" || rawPay === "card_on_delivery" || rawPay === "pos") {
    paymentMethod = "card";
  } else if (
    rawPay === "wallet" ||
    rawPay === "apple_pay" ||
    rawPay === "online_wallet" ||
    rawPay === "jazzcash" ||
    rawPay === "easypaisa" ||
    rawPay === "jazz_cash" ||
    rawPay === "easy_paisa"
  ) {
    paymentMethod = "wallet";
  } else if (rawPay === "other") {
    paymentMethod = "other";
  }

  const normalizedBody = {
    ...(body || {}),
    paymentMethod
  };

  const baseUrl = API_BASE_URL.replace(/\/$/, "");
  const target = new URL(`${baseUrl}/api/restaurant/user/checkout`);
  const frontendDomainUrl =
    request.nextUrl.searchParams.get("frontendDomainUrl") ||
    (typeof normalizedBody?.frontendDomainUrl === "string"
      ? normalizedBody.frontendDomainUrl
      : "");
  if (frontendDomainUrl) {
    target.searchParams.set("frontendDomainUrl", frontendDomainUrl);
  }

  const authHeader = request.headers.get("authorization");

  try {
    const response = await fetch(target.toString(), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        ...(authHeader ? { Authorization: authHeader } : {})
      },
      body: JSON.stringify(normalizedBody),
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

export { POST };
