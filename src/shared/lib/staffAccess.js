import { getOwnerSession } from "./ownerSession";
import { readAccountKind } from "./ownerProfile";
function asRecord(value) {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value;
  }
  return null;
}
function text(value) {
  return typeof value === "string" ? value.trim() : "";
}
function stringList(value) {
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item || "").trim()).filter(Boolean);
}
function extractStaffAccess(data) {
  const root = asRecord(data);
  if (!root) return null;
  const accountType = text(root.accountType || root.accountKind).toLowerCase();
  const staff = asRecord(root.staff) || asRecord(root.user) || asRecord(root.data);
  const looksStaff = accountType === "staff" || accountType === "employee" || Boolean(staff && (staff.staffType || staff.roleName || staff.allowedSidebar || staff.branchIds));
  if (!looksStaff) return null;
  const source = staff || root;
  const branchIds = stringList(source.branchIds || source.branches);
  const branchNames = stringList(source.branchNames || source.branchName);
  const accessAllBranches = source.accessAllBranches === true || source.access_all_branches === true || branchIds.length === 0 && branchNames.length === 0;
  const sidebarRaw = Array.isArray(root.sidebar) && root.sidebar.length > 0 && root.sidebar || Array.isArray(source.sidebar) && source.sidebar.length > 0 && source.sidebar || Array.isArray(source.allowedSidebar) && source.allowedSidebar || null;
  const id =
    text(source.id || source._id || source.staffId || source.userId) ||
    text(root.id || root._id || root.staffId);
  return {
    id,
    accessAllBranches,
    branchIds,
    branchNames,
    roleName: text(source.roleName || source.role || source.staffType),
    firstName: text(source.firstName || source.ownerFirstName),
    lastName: text(source.lastName || source.ownerLastName),
    email: text(source.email),
    sidebar: sidebarRaw
  };
}
function getStaffAccess() {
  const session = getOwnerSession();
  if (!session?.staffAccess) return null;
  return session.staffAccess;
}
function isStaffSession() {
  return readAccountKind() === "staff" || Boolean(getStaffAccess());
}
function isChefStaff(access = getStaffAccess()) {
  if (!access) return false;
  const role = text(access.roleName).toLowerCase();
  return role === "chef" || role.includes("chef") || role.includes("kitchen");
}
function isDeliveryStaff(access = getStaffAccess()) {
  if (!access) return false;
  const role = text(access.roleName).toLowerCase();
  return (
    role === "delivery" ||
    role === "delivery boy" ||
    role === "delivery_boy" ||
    role === "rider" ||
    role.includes("delivery") ||
    role.includes("rider")
  );
}
function getCurrentStaffId() {
  const access = getStaffAccess();
  if (access?.id) return access.id;
  const session = getOwnerSession();
  const owner = session?.owner;
  const fromOwner =
    text(owner?.id || owner?._id || owner?.staffId || owner?.userId);
  if (fromOwner) return fromOwner;
  try {
    const token = session?.token;
    if (!token) return "";
    const part = token.split(".")[1];
    if (!part) return "";
    let padded = part.replace(/-/g, "+").replace(/_/g, "/");
    padded += "=".repeat((4 - padded.length % 4) % 4);
    const json = JSON.parse(
      decodeURIComponent(
        atob(padded)
          .split("")
          .map((char) => `%${char.charCodeAt(0).toString(16).padStart(2, "0")}`)
          .join("")
      )
    );
    const row = asRecord(json) || {};
    const nested = asRecord(row.user) || asRecord(row.staff) || asRecord(row.data) || {};
    return text(
      row.staffId ||
        row.userId ||
        row.id ||
        row._id ||
        nested.id ||
        nested._id ||
        nested.staffId
    );
  } catch {
    return "";
  }
}
function filterBranchesForStaff(branches, access) {
  if (!access) return branches;
  const ids = new Set(access.branchIds);
  const names = new Set(access.branchNames.map((n) => n.toLowerCase()));
  if (ids.size === 0 && names.size === 0) {
    return access.accessAllBranches ? branches : [];
  }
  return branches.filter((branch) => {
    if (ids.has(branch.id)) return true;
    const name = (branch.name || "").toLowerCase();
    const shortName = (branch.shortName || "").toLowerCase();
    return name && names.has(name) || shortName && names.has(shortName);
  });
}
function staffLiveBranches(branches, access) {
  return filterBranchesForStaff(branches, access).filter((b) => b.isActive !== false);
}
export {
  extractStaffAccess,
  filterBranchesForStaff,
  getCurrentStaffId,
  getStaffAccess,
  isChefStaff,
  isDeliveryStaff,
  isStaffSession,
  staffLiveBranches
};
