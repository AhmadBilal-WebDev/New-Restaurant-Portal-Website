import { proxyOrderPutAction } from "@/app/api/restaurant/_utils/proxyOrderAction";

async function PUT(request, { params }) {
  const { orderId } = await params;
  return proxyOrderPutAction(request, { orderId, actionPath: "confirm" });
}

export { PUT };
