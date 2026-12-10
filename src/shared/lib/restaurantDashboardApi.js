import { getFrontendDomainUrl } from "./catalogApi";
import { expireOwnerSession, getOwnerSession } from "./ownerSession";

function asRecord(value) {
  if (value && typeof value === "object" && !Array.isArray(value)) return value;
  return null;
}

function textValue(row, keys) {
  for (const key of keys) {
    const value = row?.[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }
  return "";
}

function numberValue(row, keys, fallback = 0) {
  for (const key of keys) {
    const value = row?.[key];
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && value.trim() && !Number.isNaN(Number(value))) {
      return Number(value);
    }
  }
  return fallback;
}

function apiMessage(data, fallback) {
  const record = asRecord(data);
  if (!record) return fallback;
  return textValue(record, ["message", "error", "msg"]) || fallback;
}

function authHeaders() {
  const session = getOwnerSession();
  const token =
    session?.token ||
    (typeof window !== "undefined" ? localStorage.getItem("owner_token") : null);
  const domain = getFrontendDomainUrl();
  return {
    Accept: "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(domain ? { "x-frontend-domain-url": domain } : {})
  };
}

function emptyCounts() {
  return {
    totalOrders: 0,
    pending: 0,
    accepted: 0,
    rejected: 0,
    cancelled: 0,
    delivered: 0,
    completed: 0,
    inKitchen: 0,
    outForDelivery: 0,
    byStatus: {}
  };
}

function emptyIncome(currency = "PKR") {
  return { currency, orderCount: 0, revenue: 0 };
}

function mapCounts(raw) {
  const row = asRecord(raw) || {};
  const byStatus = asRecord(row.byStatus) || {};
  return {
    totalOrders: numberValue(row, ["totalOrders"], 0),
    pending: numberValue(row, ["pending"], 0),
    accepted: numberValue(row, ["accepted"], 0),
    rejected: numberValue(row, ["rejected"], 0),
    cancelled: numberValue(row, ["cancelled"], 0),
    delivered: numberValue(row, ["delivered"], 0),
    completed: numberValue(row, ["completed"], 0),
    inKitchen: numberValue(row, ["inKitchen"], 0),
    outForDelivery: numberValue(row, ["outForDelivery"], 0),
    byStatus
  };
}

function mapIncome(raw, currency = "PKR") {
  const row = asRecord(raw) || {};
  return {
    currency: textValue(row, ["currency"]) || currency,
    orderCount: numberValue(row, ["orderCount"], 0),
    revenue: numberValue(row, ["revenue"], 0)
  };
}

function mapTiming(raw) {
  const row = asRecord(raw) || {};
  const samples = asRecord(row.samples) || {};
  return {
    avgAcceptMinutes: numberValue(row, ["avgAcceptMinutes"], null) ?? null,
    avgKitchenAcceptMinutes:
      numberValue(row, ["avgKitchenAcceptMinutes"], null) ?? null,
    avgPrepareMinutes: numberValue(row, ["avgPrepareMinutes"], null) ?? null,
    avgDeliveryMinutes: numberValue(row, ["avgDeliveryMinutes"], null) ?? null,
    avgTotalFulfillMinutes:
      numberValue(row, ["avgTotalFulfillMinutes"], null) ?? null,
    samples: {
      accept: numberValue(samples, ["accept"], 0),
      delivery: numberValue(samples, ["delivery"], 0),
      totalFulfill: numberValue(samples, ["totalFulfill"], 0)
    },
    note: textValue(row, ["note"]) || ""
  };
}

function mapStaffRow(raw) {
  const row = asRecord(raw);
  if (!row) return null;
  const today = asRecord(row.today) || {};
  const week = asRecord(row.week) || {};
  const month = asRecord(row.month) || {};
  return {
    id: textValue(row, ["id", "_id"]) || "",
    name: textValue(row, ["name"]) || "Staff",
    firstName: textValue(row, ["firstName"]),
    lastName: textValue(row, ["lastName"]),
    roleName: textValue(row, ["roleName"]),
    profilePitcher: textValue(row, ["profilePitcher", "image", "photo"]),
    isBusy: row.isBusy === true,
    availability: textValue(row, ["availability"]) || (row.isBusy ? "busy" : "available"),
    activeOrdersCount: numberValue(row, ["activeOrdersCount"], 0),
    today: {
      ordersAssigned: numberValue(today, ["ordersAssigned"], numberValue(row, ["ordersAssigned"], 0)),
      delivered: numberValue(today, ["delivered"], numberValue(row, ["delivered"], 0)),
      rejected: numberValue(today, ["rejected"], numberValue(row, ["rejected"], 0)),
      revenue: numberValue(today, ["revenue"], numberValue(row, ["revenue"], 0))
    },
    week: {
      ordersAssigned: numberValue(week, ["ordersAssigned"], 0),
      delivered: numberValue(week, ["delivered"], 0),
      rejected: numberValue(week, ["rejected"], 0),
      revenue: numberValue(week, ["revenue"], 0)
    },
    month: {
      ordersAssigned: numberValue(month, ["ordersAssigned"], 0),
      delivered: numberValue(month, ["delivered"], 0),
      rejected: numberValue(month, ["rejected"], 0),
      revenue: numberValue(month, ["revenue"], 0)
    }
  };
}

function mapLeaderboard(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((row) => {
      const item = asRecord(row);
      if (!item) return null;
      return {
        id: textValue(item, ["id", "_id"]) || "",
        name: textValue(item, ["name"]) || "Staff",
        ordersAssigned: numberValue(item, ["ordersAssigned"], 0),
        delivered: numberValue(item, ["delivered"], 0),
        rejected: numberValue(item, ["rejected"], 0),
        revenue: numberValue(item, ["revenue"], 0)
      };
    })
    .filter(Boolean);
}

function normalizeOverview(payload) {
  const root = asRecord(payload) || {};
  const overview = asRecord(root.overview) || asRecord(root.data) || root;
  const permissions = asRecord(overview.permissions) || {};
  const ranges = asRecord(overview.ranges) || {};
  const orders = asRecord(overview.orders);
  const income = asRecord(overview.income);
  const timing = asRecord(overview.timing);
  const kitchen = asRecord(overview.kitchen);
  const delivery = asRecord(overview.delivery);
  const activity = asRecord(overview.activityToday);
  const branch = asRecord(root.branch);

  const currency = textValue(income, ["currency"]) || "PKR";

  return {
    branch: branch
      ? {
          id: textValue(branch, ["id", "_id"]),
          name: textValue(branch, ["name"])
        }
      : null,
    ranges: {
      timeZone: textValue(ranges, ["timeZone"]) || "Asia/Karachi",
      now: textValue(ranges, ["now"]),
      today: asRecord(ranges.today) || null,
      week: asRecord(ranges.week) || null,
      month: asRecord(ranges.month) || null
    },
    permissions: {
      canViewOverview: permissions.canViewOverview !== false,
      canViewOrders: permissions.canViewOrders !== false,
      canViewIncome: permissions.canViewIncome !== false,
      canViewKitchen: permissions.canViewKitchen === true || Boolean(kitchen),
      canViewDelivery: permissions.canViewDelivery === true || Boolean(delivery)
    },
    orders: orders
      ? {
          today: mapCounts(orders.today),
          week: mapCounts(orders.week),
          month: mapCounts(orders.month)
        }
      : null,
    income: income
      ? {
          currency,
          today: mapIncome(income.today, currency),
          week: mapIncome(income.week, currency),
          month: mapIncome(income.month, currency),
          note: textValue(income, ["note"])
        }
      : null,
    timing: timing
      ? {
          today: mapTiming(timing.today)
        }
      : null,
    kitchen: kitchen
      ? {
          totalChefs: numberValue(kitchen, ["totalChefs"], 0),
          availableCount: numberValue(kitchen, ["availableCount"], 0),
          busyCount: numberValue(kitchen, ["busyCount"], 0),
          chefs: (Array.isArray(kitchen.chefs) ? kitchen.chefs : [])
            .map(mapStaffRow)
            .filter(Boolean),
          leaderboard: {
            today: mapLeaderboard(kitchen.leaderboard?.today),
            week: mapLeaderboard(kitchen.leaderboard?.week),
            month: mapLeaderboard(kitchen.leaderboard?.month)
          }
        }
      : null,
    delivery: delivery
      ? {
          totalRiders: numberValue(delivery, ["totalRiders"], 0),
          availableCount: numberValue(delivery, ["availableCount"], 0),
          busyCount: numberValue(delivery, ["busyCount"], 0),
          riders: (Array.isArray(delivery.riders) ? delivery.riders : [])
            .map(mapStaffRow)
            .filter(Boolean),
          leaderboard: {
            today: mapLeaderboard(delivery.leaderboard?.today),
            week: mapLeaderboard(delivery.leaderboard?.week),
            month: mapLeaderboard(delivery.leaderboard?.month)
          }
        }
      : null,
    activityToday: activity
      ? {
          chefs: mapLeaderboard(activity.chefs),
          riders: mapLeaderboard(activity.riders)
        }
      : null,
    raw: overview
  };
}

async function getRestaurantDashboardOverview({
  frontendDomainUrl = getFrontendDomainUrl(),
  branchName = "",
  branchId = "",
  timeZone = "Asia/Karachi"
} = {}) {
  const query = new URLSearchParams();
  if (frontendDomainUrl) query.set("frontendDomainUrl", frontendDomainUrl);
  if (branchName) query.set("branchName", branchName);
  if (branchId) query.set("branchId", branchId);
  if (timeZone) query.set("timeZone", timeZone);

  try {
    const response = await fetch(
      `/api/restaurant/dashboard/overview${query.toString() ? `?${query}` : ""}`,
      {
        method: "GET",
        headers: authHeaders(),
        cache: "no-store"
      }
    );

    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }

    if (response.status === 401) expireOwnerSession();

    const record = asRecord(data) || {};
    const ok = response.ok && record.success !== false;

    return {
      ok,
      status: response.status,
      message: apiMessage(
        data,
        response.ok ? "Overview fetched successfully" : "Failed to load overview."
      ),
      overview: ok ? normalizeOverview(data) : null,
      data
    };
  } catch (error) {
    return {
      ok: false,
      status: 503,
      message: error instanceof Error ? error.message : "Network error",
      overview: null,
      data: null
    };
  }
}

export {
  emptyCounts,
  emptyIncome,
  getRestaurantDashboardOverview,
  normalizeOverview
};
