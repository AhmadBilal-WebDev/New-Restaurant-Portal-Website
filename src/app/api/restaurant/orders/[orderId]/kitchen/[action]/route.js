import { proxyOrderPutAction } from "@/app/api/restaurant/_utils/proxyOrderAction";

const ALLOWED = new Set(["accept", "preparing", "packing", "ready", "release", "reject"]);

async function PUT(request, { params }) {
  const { orderId, action } = await params;
  const key = String(action || "").trim().toLowerCase();
  if (!ALLOWED.has(key)) {
    return Response.json(
      { message: `Unsupported kitchen action: ${action}` },
      { status: 400 }
    );
  }
  return proxyOrderPutAction(request, {
    orderId,
    actionPath: `kitchen/${key}`
  });
}

export { PUT };
