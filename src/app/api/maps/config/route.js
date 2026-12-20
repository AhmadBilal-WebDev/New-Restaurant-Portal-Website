import { NextResponse } from "next/server";

function readMapsKey() {
  return String(
    process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ||
      process.env.GOOGLE_MAPS_API_KEY ||
      process.env.NEXT_PUBLIC_GOOGLE_MAP_KEY ||
      ""
  ).trim();
}

async function GET() {
  const apiKey = readMapsKey();
  if (!apiKey) {
    return NextResponse.json(
      {
        success: false,
        apiKey: "",
        message:
          "Google Maps API key is not configured. Set NEXT_PUBLIC_GOOGLE_MAPS_API_KEY in .env.local."
      },
      { status: 503 }
    );
  }

  return NextResponse.json({
    success: true,
    apiKey,
    mapId: String(process.env.NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID || "").trim()
  });
}

export { GET };
