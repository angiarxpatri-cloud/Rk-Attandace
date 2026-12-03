import "server-only";
import { randomBytes, randomUUID } from "crypto";
import { FieldValue } from "firebase-admin/firestore";
import QRCode from "qrcode";
import { HR_ROLES, type SessionUser } from "@/types";
import { STANDARD_CATEGORIES, allocationIsOpen, conditionToAssetStatus, csvCell, displayAllocationStatus, maskSecret, nextStock, warrantyBucket } from "@/lib/assets";
import { companyToday } from "@/lib/time";
import { adminDb } from "@/lib/firebase/admin";
import { audit } from "@/lib/server/audit";
import { ApiError } from "@/lib/server/http";
import { iso } from "@/lib/server/mappers";
import { notifyRoles, notifyUser } from "@/lib/server/notify";
import { getSettings } from "@/lib/server/settings";
import { assertDocument, signedReadUrl, uploadPrivate } from "@/lib/server/storage";

const HR = new Set(HR_ROLES);
const BLOCKED_ASSET = new Set(["lost", "retired", "disposed", "damaged"]);

function text(value: unknown) {
  return typeof value === "string" ? value : "";
}
function numberOrNull(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}
function isHr(actor: SessionUser) {
  return HR.has(actor.role);
}
function requireHr(actor: SessionUser) {
  if (!isHr(actor)) throw new ApiError(403, "Only HR can manage asset records.");
}

async function nextCode(counter: string, prefix: string) {
  const ref = adminDb().collection("counters").doc(counter);
  const seq = await adminDb().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const next = Number(snap.data()?.seq ?? 0) + 1;
    tx.set(ref, { seq: next, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    return next;
  });
  return `${prefix}-${String(seq).padStart(4, "0")}`;
}

async function record(actor: SessionUser, action: string, entity: string, entityId: string, summary: string) {
  await adminDb().collection("assetActivities").add({
    summary, action, entity, entityId, actorUid: actor.uid, actorName: actor.displayName, createdAt: FieldValue.serverTimestamp(),
  }).catch(() => undefined);
  await audit(actor, { action, entity, entityId, summary, module: "assets" }).catch(() => undefined);
}

async function today() {
  const settings = await getSettings();
  return companyToday(settings.timezone);
}

async function userIdFor(employeeId: string) {
  if (!employeeId) return "";
  const snap = await adminDb().collection("users").where("employeeId", "==", employeeId).limit(1).get();
  return snap.docs[0]?.id ?? "";
}

function categoryView(id: string, data: FirebaseFirestore.DocumentData) {
  return { id, name: text(data.name), description: text(data.description), status: text(data.status || "active"), createdAt: iso(data.createdAt) };
}

export async function listCategories() {
  const snap = await adminDb().collection("assetCategories").get();
  return { items: snap.docs.map((doc) => categoryView(doc.id, doc.data())).sort((a, b) => a.name.localeCompare(b.name)) };
}

export async function saveCategory(actor: SessionUser, id: string | null, input: { name: string; description: string; status: string }) {
  requireHr(actor);
  const nameLower = input.name.trim().toLowerCase();
  const existing = await adminDb().collection("assetCategories").where("nameLower", "==", nameLower).get();
  if (existing.docs.some((doc) => doc.id !== id)) throw new ApiError(409, "A category with that name already exists.");
  const ref = id ? adminDb().collection("assetCategories").doc(id) : adminDb().collection("assetCategories").doc();
  const current = id ? await ref.get() : null;
  if (id && !current?.exists) throw new ApiError(404, "Category was not found.");
  await ref.set({
    name: input.name.trim(), nameLower, description: input.description.trim(), status: input.status,
    createdAt: current?.data()?.createdAt ?? FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  await record(actor, id ? "asset.category.update" : "asset.category.create", "assetCategories", ref.id, `${id ? "Updated" : "Created"} category ${input.name}.`);
  return categoryView(ref.id, (await ref.get()).data() ?? {});
}

export async function addStandardCategories(actor: SessionUser) {
  requireHr(actor);
  const existing = await adminDb().collection("assetCategories").get();
  const names = new Set(existing.docs.map((doc) => text(doc.data().nameLower)));
  const batch = adminDb().batch();
  let added = 0;
  for (const [name, group] of STANDARD_CATEGORIES) {
    if (names.has(name.toLowerCase())) continue;
    const ref = adminDb().collection("assetCategories").doc();
    batch.set(ref, { name, nameLower: name.toLowerCase(), description: group, status: "active", createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    added += 1;
  }
  if (added) await batch.commit();
  await record(actor, "asset.category.defaults", "assetCategories", "standard", `Added ${added} standard asset categories.`);
  return listCategories();
}

function assetView(id: string, data: FirebaseFirestore.DocumentData, includeCost: boolean) {
  const base = {
    id, code: text(data.code), qrToken: text(data.qrToken), name: text(data.name), categoryId: text(data.categoryId), categoryName: text(data.categoryName),
    assetType: text(data.assetType), brand: text(data.brand), model: text(data.model), serialNumber: text(data.serialNumber), manufacturer: text(data.manufacturer),
    purchaseDate: text(data.purchaseDate), vendorId: text(data.vendorId), vendorName: text(data.vendorName), invoiceNumber: text(data.invoiceNumber),
    warrantyStart: text(data.warrantyStart), warrantyExpiry: text(data.warrantyExpiry), warrantyProvider: text(data.warrantyProvider), warrantyReference: text(data.warrantyReference),
    location: text(data.location), departmentId: text(data.departmentId), departmentName: text(data.departmentName), condition: text(data.condition), status: text(data.status || "available"),
    shared: data.shared === true, notes: text(data.notes), createdBy: text(data.createdBy), createdAt: iso(data.createdAt),
  };
  return { ...base, purchaseCost: includeCost ? numberOrNull(data.purchaseCost) : null };
}

async function assertSerial(serial: string, exceptId: string) {
  const clean = serial.trim();
  if (!clean) return;
  const snap = await adminDb().collection("assets").where("serialLower", "==", clean.toLowerCase()).get();
  if (snap.docs.some((doc) => doc.id !== exceptId)) throw new ApiError(409, "An asset with this serial number already exists.");
}

export async function listAssets(actor: SessionUser, filters: { q?: string; status?: string; categoryId?: string; departmentId?: string; page?: number }) {
  requireHr(actor);
  const snap = await adminDb().collection("assets").get();
  const needle = (filters.q || "").trim().toLowerCase();
  let items = snap.docs.map((doc) => assetView(doc.id, doc.data(), true));
  if (filters.status) items = items.filter((item) => item.status === filters.status);
  if (filters.categoryId) items = items.filter((item) => item.categoryId === filters.categoryId);
  if (filters.departmentId) items = items.filter((item) => item.departmentId === filters.departmentId);
  if (needle) items = items.filter((item) => `${item.code} ${item.name} ${item.serialNumber} ${item.brand} ${item.model}`.toLowerCase().includes(needle));
  items.sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
  const page = Math.max(0, filters.page ?? 0);
  const pageSize = 25;
  return { items: items.slice(page * pageSize, page * pageSize + pageSize), total: items.length, page, pageSize };
}

export async function getAsset(actor: SessionUser, id: string) {
  requireHr(actor);
  const snap = await adminDb().collection("assets").doc(id).get();
  if (!snap.exists) throw new ApiError(404, "Asset was not found.");
  const [allocations, maintenance, files] = await Promise.all([
    adminDb().collection("assetAllocations").where("assetId", "==", id).get(),
    adminDb().collection("assetMaintenance").where("assetId", "==", id).get(),
    adminDb().collection("assetFiles").where("assetId", "==", id).get(),
  ]);
  const day = await today();
  return {
    asset: assetView(id, snap.data() ?? {}, true),
    allocations: allocations.docs.map((doc) => allocationView(doc.id, doc.data(), day)),
    maintenance: maintenance.docs.map((doc) => maintenanceView(doc.id, doc.data())),
    files: files.docs.map((doc) => ({ id: doc.id, name: text(doc.data().name), kind: text(doc.data().kind) })),
  };
}

export async function saveAsset(actor: SessionUser, id: string | null, input: {
  name: string; categoryId: string; assetType: string; brand: string; model: string; serialNumber: string; manufacturer: string;
  purchaseDate: string; purchaseCost: number | null; vendorId: string; invoiceNumber: string; warrantyStart: string; warrantyExpiry: string;
  warrantyProvider: string; warrantyReference: string; location: string; departmentId: string; condition: string; shared: boolean; notes: string;
}) {
  requireHr(actor);
  if (input.warrantyStart && input.warrantyExpiry && input.warrantyStart > input.warrantyExpiry) throw new ApiError(400, "The warranty expires before it starts.");
  const ref = id ? adminDb().collection("assets").doc(id) : adminDb().collection("assets").doc();
  await assertSerial(input.serialNumber, ref.id);
  const current = id ? await ref.get() : null;
  if (id && !current?.exists) throw new ApiError(404, "Asset was not found.");
  if (current && BLOCKED_ASSET.has(text(current.data()?.status))) throw new ApiError(409, "Retired, disposed, lost, or damaged assets are changed through their own workflow.");
  const [category, department, vendor] = await Promise.all([
    input.categoryId ? adminDb().collection("assetCategories").doc(input.categoryId).get() : Promise.resolve(null),
    input.departmentId ? adminDb().collection("departments").doc(input.departmentId).get() : Promise.resolve(null),
    input.vendorId ? adminDb().collection("assetVendors").doc(input.vendorId).get() : Promise.resolve(null),
  ]);
  if (input.categoryId && !category?.exists) throw new ApiError(400, "Choose an asset category.");
  await ref.set({
    ...input,
    serialNumber: input.serialNumber.trim(),
    serialLower: input.serialNumber.trim().toLowerCase(),
    code: text(current?.data()?.code) || await nextCode("asset", "AST"),
    qrToken: text(current?.data()?.qrToken) || randomBytes(16).toString("hex"),
    categoryName: text(category?.data()?.name),
    departmentName: text(department?.data()?.name),
    vendorName: text(vendor?.data()?.name),
    status: text(current?.data()?.status) || "available",
    createdBy: text(current?.data()?.createdBy) || actor.uid,
    createdAt: current?.data()?.createdAt ?? FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  await record(actor, id ? "asset.update" : "asset.create", "assets", ref.id, `${id ? "Updated" : "Registered"} asset ${input.name}.`);
  return assetView(ref.id, (await ref.get()).data() ?? {}, true);
}

export async function addAssetFile(actor: SessionUser, assetId: string, kind: string, file: { buffer: Buffer; contentType: string; name: string }) {
  requireHr(actor);
  const asset = await adminDb().collection("assets").doc(assetId).get();
  if (!asset.exists) throw new ApiError(404, "Asset was not found.");
  const detected = assertDocument(file.buffer, file.contentType);
  const path = `assets/${assetId}/${randomUUID()}-${file.name.replace(/[^A-Za-z0-9._-]/g, "").slice(0, 80) || "file"}`;
  await uploadPrivate(path, file.buffer, detected);
  const ref = adminDb().collection("assetFiles").doc();
  await ref.set({ assetId, kind, path, name: file.name.slice(0, 160), contentType: detected, uploadedBy: actor.uid, createdAt: FieldValue.serverTimestamp() });
  await record(actor, "asset.file", "assetFiles", ref.id, `Uploaded a ${kind || "file"} for ${text(asset.data()?.code)}.`);
  return { id: ref.id, name: file.name };
}

export async function openAssetFile(actor: SessionUser, id: string) {
  requireHr(actor);
  const snap = await adminDb().collection("assetFiles").doc(id).get();
  if (!snap.exists) throw new ApiError(404, "File was not found.");
  return { url: await signedReadUrl(text(snap.data()?.path)) };
}

export async function assetQr(actor: SessionUser, id: string, origin: string) {
  requireHr(actor);
  const snap = await adminDb().collection("assets").doc(id).get();
  if (!snap.exists) throw new ApiError(404, "Asset was not found.");
  const token = text(snap.data()?.qrToken);
  const url = `${origin}/a/${token}`;
  const svg = await QRCode.toString(url, { type: "svg", margin: 1, width: 280 });
  return { svg, url, code: text(snap.data()?.code) };
}

export async function resolveQr(actor: SessionUser, token: string) {
  const snap = await adminDb().collection("assets").where("qrToken", "==", token).limit(1).get();
  if (snap.empty) throw new ApiError(404, "This code does not match an asset.");
  const doc = snap.docs[0];
  if (isHr(actor)) return { href: `/admin/assets/${doc.id}` };
  const allocations = await adminDb().collection("assetAllocations").where("assetId", "==", doc.id).get();
  const own = allocations.docs.some((item) => text(item.data().employeeId) === actor.employeeId && allocationIsOpen(text(item.data().status)));
  if (!own) throw new ApiError(403, "This asset is not allocated to you.");
  return { href: "/employee/assets" };
}

function allocationView(id: string, data: FirebaseFirestore.DocumentData, day: string) {
  const status = text(data.status || "pending");
  return {
    id, code: text(data.code), assetId: text(data.assetId), assetCode: text(data.assetCode), assetName: text(data.assetName),
    employeeId: text(data.employeeId), employeeName: text(data.employeeName), departmentId: text(data.departmentId), departmentName: text(data.departmentName),
    allocationDate: text(data.allocationDate), expectedReturn: text(data.expectedReturn), actualReturn: text(data.actualReturn),
    issuedBy: text(data.issuedBy), issueCondition: text(data.issueCondition), accessories: text(data.accessories), remarks: text(data.remarks),
    status, displayStatus: displayAllocationStatus(status, text(data.expectedReturn), day),
    acknowledgementStatus: text(data.acknowledgementStatus || "pending"), acknowledgedAt: iso(data.acknowledgedAt),
    brand: text(data.brand), model: text(data.model), serialNumber: text(data.serialNumber),
  };
}

export async function listAllocations(actor: SessionUser, employeeId = "") {
  requireHr(actor);
  const snap = await adminDb().collection("assetAllocations").get();
  const day = await today();
  let items = snap.docs.map((doc) => allocationView(doc.id, doc.data(), day));
  if (employeeId) items = items.filter((item) => item.employeeId === employeeId);
  return { items: items.sort((a, b) => b.allocationDate.localeCompare(a.allocationDate)) };
}

export async function allocateAsset(actor: SessionUser, input: {
  assetId: string; employeeId: string; allocationDate: string; expectedReturn: string; issueCondition: string; accessories: string; remarks: string;
}) {
  requireHr(actor);
  const result = await adminDb().runTransaction(async (tx) => {
    const assetRef = adminDb().collection("assets").doc(input.assetId);
    const employeeRef = adminDb().collection("employees").doc(input.employeeId);
    const [asset, employee, open] = await Promise.all([
      tx.get(assetRef), tx.get(employeeRef), tx.get(adminDb().collection("assetAllocations").where("assetId", "==", input.assetId)),
    ]);
    if (!asset.exists) throw new ApiError(404, "Asset was not found.");
    if (!employee.exists) throw new ApiError(404, "Employee was not found.");
    const status = text(asset.data()?.status);
    if (BLOCKED_ASSET.has(status) || status === "under_maintenance") throw new ApiError(409, "This asset cannot be allocated in its current status.");
    const active = open.docs.filter((doc) => allocationIsOpen(text(doc.data().status)));
    if (asset.data()?.shared !== true && (status !== "available" || active.length > 0)) throw new ApiError(409, "This asset already has an active allocation.");
    if (asset.data()?.shared === true && status !== "available" && status !== "allocated") throw new ApiError(409, "This shared asset is not available to assign.");
    const ref = adminDb().collection("assetAllocations").doc();
    const code = `pending-${ref.id.slice(0, 6)}`;
    tx.set(ref, {
      ...input, code, assetCode: text(asset.data()?.code), assetName: text(asset.data()?.name), brand: text(asset.data()?.brand), model: text(asset.data()?.model), serialNumber: text(asset.data()?.serialNumber),
      employeeName: text(employee.data()?.fullName), departmentId: text(employee.data()?.departmentId), departmentName: "",
      status: "pending", acknowledgementStatus: "pending", issuedBy: actor.displayName, issuedByUid: actor.uid,
      actualReturn: "", createdAt: FieldValue.serverTimestamp(),
    });
    tx.update(assetRef, { status: "allocated", updatedAt: FieldValue.serverTimestamp() });
    return { id: ref.id, name: text(employee.data()?.fullName), asset: text(asset.data()?.code) };
  });
  const code = await nextCode("assetAllocation", "ALC");
  await adminDb().collection("assetAllocations").doc(result.id).update({ code });
  await notifyUser(await userIdFor(input.employeeId), { title: "Asset allocated", body: `${result.asset} is assigned to you.`, type: "assets", href: "/employee/assets", dedupeKey: `alloc:${result.id}` });
  await record(actor, "asset.allocate", "assetAllocations", result.id, `Allocated ${result.asset} to ${result.name}.`);
  return { id: result.id, code };
}

export async function confirmAllocation(actor: SessionUser, id: string) {
  requireHr(actor);
  const ref = adminDb().collection("assetAllocations").doc(id);
  const snap = await ref.get();
  if (!snap.exists) throw new ApiError(404, "Allocation was not found.");
  if (text(snap.data()?.status) !== "pending") throw new ApiError(409, "Only a pending allocation can be confirmed.");
  await ref.update({ status: "allocated", confirmedAt: FieldValue.serverTimestamp(), confirmedBy: actor.displayName });
  await record(actor, "asset.allocate.confirm", "assetAllocations", id, `Confirmed allocation ${text(snap.data()?.code)}.`);
  return { id, status: "allocated" };
}

export async function acknowledgeAllocation(actor: SessionUser, id: string) {
  if (!actor.employeeId) throw new ApiError(403, "This login is not linked to an employee.");
  const ref = adminDb().collection("assetAllocations").doc(id);
  const snap = await ref.get();
  if (!snap.exists || text(snap.data()?.employeeId) !== actor.employeeId) throw new ApiError(403, "You can acknowledge only your own asset.");
  if (!allocationIsOpen(text(snap.data()?.status))) throw new ApiError(409, "This allocation is already closed.");
  if (text(snap.data()?.acknowledgementStatus) === "acknowledged") return { id, acknowledgementStatus: "acknowledged" };
  await ref.update({ acknowledgementStatus: "acknowledged", acknowledgedAt: FieldValue.serverTimestamp(), acknowledgedBy: actor.uid });
  await record(actor, "asset.acknowledge", "assetAllocations", id, `${actor.displayName} acknowledged ${text(snap.data()?.assetCode)}.`);
  return { id, acknowledgementStatus: "acknowledged" };
}

export async function myAssets(actor: SessionUser) {
  if (!actor.employeeId) throw new ApiError(404, "No employee profile is linked to this login.");
  const snap = await adminDb().collection("assetAllocations").where("employeeId", "==", actor.employeeId).get();
  const day = await today();
  const items = snap.docs.map((doc) => allocationView(doc.id, doc.data(), day)).filter((item) => allocationIsOpen(item.status));
  return { items };
}

export async function returnAsset(actor: SessionUser, input: {
  allocationId: string; returnDate: string; condition: string; accessoriesReturned: string; damage: string; remarks: string;
}) {
  requireHr(actor);
  const nextStatus = conditionToAssetStatus(input.condition);
  if (!nextStatus) throw new ApiError(400, "Choose a return condition.");
  const allocationRef = adminDb().collection("assetAllocations").doc(input.allocationId);
  const saved = await adminDb().runTransaction(async (tx) => {
    const allocation = await tx.get(allocationRef);
    if (!allocation.exists) throw new ApiError(404, "Allocation was not found.");
    if (!allocationIsOpen(text(allocation.data()?.status))) throw new ApiError(409, "This allocation is already closed.");
    const assetRef = adminDb().collection("assets").doc(text(allocation.data()?.assetId));
    const asset = await tx.get(assetRef);
    if (!asset.exists) throw new ApiError(404, "Asset was not found.");
    const others = await tx.get(adminDb().collection("assetAllocations").where("assetId", "==", assetRef.id));
    const stillOpen = others.docs.some((doc) => doc.id !== allocationRef.id && allocationIsOpen(text(doc.data().status)));
    const assetStatus = nextStatus === "available" && stillOpen ? "allocated" : nextStatus === "available" && asset.data()?.shared === true && stillOpen ? "allocated" : nextStatus;
    const allocationStatus = nextStatus === "damaged" ? "damaged" : "returned";
    const returnRef = adminDb().collection("assetReturns").doc();
    tx.set(returnRef, {
      allocationId: allocationRef.id, assetId: assetRef.id, employeeId: text(allocation.data()?.employeeId), returnDate: input.returnDate,
      condition: input.condition, accessoriesReturned: input.accessoriesReturned, damage: input.damage, remarks: input.remarks,
      inspectedBy: actor.displayName, inspectedByUid: actor.uid, status: "confirmed", createdAt: FieldValue.serverTimestamp(),
    });
    tx.update(allocationRef, { status: allocationStatus, actualReturn: input.returnDate, returnId: returnRef.id });
    tx.update(assetRef, { status: assetStatus, condition: input.condition, updatedAt: FieldValue.serverTimestamp() });
    return { returnId: returnRef.id, assetStatus, employeeId: text(allocation.data()?.employeeId), code: text(asset.data()?.code) };
  });
  if (saved.assetStatus === "damaged") {
    await notifyRoles(HR_ROLES, { title: "Asset returned damaged", body: `${saved.code} was returned and is not available.`, type: "assets", href: `/admin/assets`, dedupeKey: `return:${saved.returnId}` });
  }
  await record(actor, "asset.return", "assetReturns", saved.returnId, `Returned ${saved.code} as ${input.condition}. Asset status is ${saved.assetStatus}.`);
  return saved;
}

function maintenanceView(id: string, data: FirebaseFirestore.DocumentData) {
  const start = text(data.startDate);
  const end = text(data.completionDate);
  const downtime = start && end ? Math.max(0, Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000)) : null;
  return {
    id, code: text(data.code), assetId: text(data.assetId), assetCode: text(data.assetCode), issue: text(data.issue), reportedDate: text(data.reportedDate),
    reportedBy: text(data.reportedBy), technician: text(data.technician), vendorId: text(data.vendorId), vendorName: text(data.vendorName), priority: text(data.priority),
    maintenanceType: text(data.maintenanceType), startDate: start, completionDate: end, repairCost: numberOrNull(data.repairCost), work: text(data.work), parts: text(data.parts),
    status: text(data.status || "open"), downtimeDays: downtime,
  };
}

export async function listMaintenance() {
  const snap = await adminDb().collection("assetMaintenance").get();
  return { items: snap.docs.map((doc) => maintenanceView(doc.id, doc.data())).sort((a, b) => b.reportedDate.localeCompare(a.reportedDate)) };
}

export async function saveMaintenance(actor: SessionUser, id: string | null, input: {
  assetId: string; issue: string; reportedDate: string; technician: string; vendorId: string; priority: string; maintenanceType: string;
  startDate: string; completionDate: string; repairCost: number | null; work: string; parts: string; status: string; resultingCondition: string;
}) {
  requireHr(actor);
  const assetRef = adminDb().collection("assets").doc(input.assetId);
  const asset = await assetRef.get();
  if (!asset.exists) throw new ApiError(404, "Asset was not found.");
  const currentStatus = text(asset.data()?.status);
  if ((currentStatus === "retired" || currentStatus === "disposed") && input.status !== "cancelled") throw new ApiError(409, "A retired or disposed asset cannot be maintained.");
  const ref = id ? adminDb().collection("assetMaintenance").doc(id) : adminDb().collection("assetMaintenance").doc();
  const current = id ? await ref.get() : null;
  if (id && !current?.exists) throw new ApiError(404, "Maintenance request was not found.");
  if (current && ["completed", "cancelled"].includes(text(current.data()?.status)) && input.status !== text(current.data()?.status)) {
    throw new ApiError(409, "A closed maintenance request stays in its history.");
  }
  const vendor = input.vendorId ? await adminDb().collection("assetVendors").doc(input.vendorId).get() : null;
  await ref.set({
    ...input, code: text(current?.data()?.code) || await nextCode("assetMaintenance", "MNT"), assetCode: text(asset.data()?.code),
    reportedBy: text(current?.data()?.reportedBy) || actor.displayName, vendorName: text(vendor?.data()?.name),
    createdAt: current?.data()?.createdAt ?? FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  if (!id && currentStatus === "available") await assetRef.update({ status: "under_maintenance", updatedAt: FieldValue.serverTimestamp() });
  if (input.status === "completed") {
    const mapped = conditionToAssetStatus(input.resultingCondition);
    if (mapped === "damaged") await assetRef.update({ status: "damaged", condition: input.resultingCondition, updatedAt: FieldValue.serverTimestamp() });
    else if (mapped === "available" && text((await assetRef.get()).data()?.status) === "under_maintenance") {
      const open = await adminDb().collection("assetAllocations").where("assetId", "==", input.assetId).get();
      const active = open.docs.some((doc) => allocationIsOpen(text(doc.data().status)));
      await assetRef.update({ status: active ? "allocated" : "available", condition: input.resultingCondition, updatedAt: FieldValue.serverTimestamp() });
    }
    await notifyRoles(HR_ROLES, { title: "Maintenance completed", body: `${text(asset.data()?.code)} maintenance is closed.`, type: "assets", href: "/admin/assets/maintenance", dedupeKey: `maint:${ref.id}:completed` });
  }
  await record(actor, id ? "asset.maintenance.update" : "asset.maintenance.create", "assetMaintenance", ref.id, `${id ? "Updated" : "Opened"} maintenance for ${text(asset.data()?.code)}.`);
  return maintenanceView(ref.id, (await ref.get()).data() ?? {});
}

function vendorView(id: string, data: FirebaseFirestore.DocumentData) {
  return { id, code: text(data.code), name: text(data.name), contact: text(data.contact), phone: text(data.phone), email: text(data.email), address: text(data.address), gst: text(data.gst), vendorType: text(data.vendorType), notes: text(data.notes), status: text(data.status || "active") };
}

export async function listVendors() {
  const snap = await adminDb().collection("assetVendors").get();
  return { items: snap.docs.map((doc) => vendorView(doc.id, doc.data())).sort((a, b) => a.name.localeCompare(b.name)) };
}

export async function saveVendor(actor: SessionUser, input: { name: string; contact: string; phone: string; email: string; address: string; gst: string; vendorType: string; notes: string; status: string }) {
  requireHr(actor);
  const nameLower = input.name.trim().toLowerCase();
  const dup = await adminDb().collection("assetVendors").where("nameLower", "==", nameLower).limit(1).get();
  if (!dup.empty) throw new ApiError(409, "A vendor with that name already exists.");
  const ref = adminDb().collection("assetVendors").doc();
  await ref.set({ ...input, name: input.name.trim(), nameLower, code: await nextCode("assetVendor", "VND"), createdAt: FieldValue.serverTimestamp() });
  await record(actor, "asset.vendor", "assetVendors", ref.id, `Added vendor ${input.name}.`);
  return vendorView(ref.id, (await ref.get()).data() ?? {});
}

function licenseView(id: string, data: FirebaseFirestore.DocumentData, reveal: boolean) {
  const key = text(data.licenseKey);
  return {
    id, code: text(data.code), software: text(data.software), publisher: text(data.publisher), licenseType: text(data.licenseType),
    licenseKey: reveal ? key : maskSecret(key), purchaseDate: text(data.purchaseDate), expiry: text(data.expiry), renewal: text(data.renewal),
    seats: Number(data.seats ?? 0), assigned: Number(data.assigned ?? 0), available: Math.max(0, Number(data.seats ?? 0) - Number(data.assigned ?? 0)),
    vendorId: text(data.vendorId), vendorName: text(data.vendorName), cost: numberOrNull(data.cost), status: text(data.status || "active"),
  };
}

export async function listLicenses(actor: SessionUser) {
  requireHr(actor);
  const [snap, assignments] = await Promise.all([
    adminDb().collection("softwareLicenses").get(),
    adminDb().collection("licenseAssignments").get(),
  ]);
  const reveal = actor.role === "super_admin";
  return {
    items: snap.docs.map((doc) => licenseView(doc.id, doc.data(), reveal)),
    assignments: assignments.docs.map((doc) => ({ id: doc.id, licenseId: text(doc.data().licenseId), employeeId: text(doc.data().employeeId), assetId: text(doc.data().assetId), status: text(doc.data().status) })),
  };
}

export async function saveLicense(actor: SessionUser, input: {
  software: string; publisher: string; licenseType: string; licenseKey: string; purchaseDate: string; expiry: string; renewal: string;
  seats: number; vendorId: string; cost: number | null; status: string;
}) {
  requireHr(actor);
  const vendor = input.vendorId ? await adminDb().collection("assetVendors").doc(input.vendorId).get() : null;
  const ref = adminDb().collection("softwareLicenses").doc();
  await ref.set({ ...input, code: await nextCode("softwareLicense", "LIC"), assigned: 0, vendorName: text(vendor?.data()?.name), createdAt: FieldValue.serverTimestamp() });
  await record(actor, "asset.license.create", "softwareLicenses", ref.id, `Added license ${input.software}.`);
  return licenseView(ref.id, (await ref.get()).data() ?? {}, actor.role === "super_admin");
}

export async function assignLicense(actor: SessionUser, id: string, input: { employeeId: string; assetId: string }) {
  requireHr(actor);
  if (!input.employeeId && !input.assetId) throw new ApiError(400, "Choose an employee or an asset.");
  const ref = adminDb().collection("softwareLicenses").doc(id);
  const assignment = await adminDb().runTransaction(async (tx) => {
    const license = await tx.get(ref);
    if (!license.exists) throw new ApiError(404, "License was not found.");
    const seats = Number(license.data()?.seats ?? 0);
    const assigned = Number(license.data()?.assigned ?? 0);
    if (assigned + 1 > seats) throw new ApiError(409, "No license seats are available.");
    const row = adminDb().collection("licenseAssignments").doc();
    tx.set(row, { licenseId: id, employeeId: input.employeeId, assetId: input.assetId, status: "assigned", assignedBy: actor.displayName, createdAt: FieldValue.serverTimestamp() });
    tx.update(ref, { assigned: assigned + 1 });
    return row.id;
  });
  await record(actor, "asset.license.assign", "licenseAssignments", assignment, "Assigned a software license seat.");
  return { id: assignment };
}

export async function revokeLicense(actor: SessionUser, assignmentId: string) {
  requireHr(actor);
  const ref = adminDb().collection("licenseAssignments").doc(assignmentId);
  await adminDb().runTransaction(async (tx) => {
    const row = await tx.get(ref);
    if (!row.exists || text(row.data()?.status) !== "assigned") throw new ApiError(409, "This seat is not assigned.");
    const licenseRef = adminDb().collection("softwareLicenses").doc(text(row.data()?.licenseId));
    const license = await tx.get(licenseRef);
    const assigned = Math.max(0, Number(license.data()?.assigned ?? 0) - 1);
    tx.update(ref, { status: "revoked", revokedAt: FieldValue.serverTimestamp(), revokedBy: actor.displayName });
    tx.update(licenseRef, { assigned });
  });
  await record(actor, "asset.license.revoke", "licenseAssignments", assignmentId, "Revoked a software license seat.");
  return { id: assignmentId, status: "revoked" };
}

function itemView(id: string, data: FirebaseFirestore.DocumentData) {
  return { id, code: text(data.code), name: text(data.name), category: text(data.category), unit: text(data.unit), quantity: Number(data.quantity ?? 0), minimum: Number(data.minimum ?? 0), cost: numberOrNull(data.cost), vendorId: text(data.vendorId), location: text(data.location), description: text(data.description), status: text(data.status || "active") };
}

export async function listInventory() {
  const [items, moves] = await Promise.all([adminDb().collection("inventoryItems").get(), adminDb().collection("inventoryTransactions").get()]);
  return {
    items: items.docs.map((doc) => itemView(doc.id, doc.data())),
    transactions: moves.docs.map((doc) => ({ id: doc.id, itemId: text(doc.data().itemId), itemName: text(doc.data().itemName), move: text(doc.data().move), quantity: Number(doc.data().quantity ?? 0), balance: Number(doc.data().balance ?? 0), employeeId: text(doc.data().employeeId), location: text(doc.data().location), note: text(doc.data().note), createdAt: iso(doc.data().createdAt) })).sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? "")).slice(0, 100),
  };
}

export async function saveInventoryItem(actor: SessionUser, input: { name: string; category: string; unit: string; quantity: number; minimum: number; cost: number | null; vendorId: string; location: string; description: string }) {
  requireHr(actor);
  if (!Number.isInteger(input.quantity) || input.quantity < 0) throw new ApiError(400, "Opening quantity cannot be negative.");
  const ref = adminDb().collection("inventoryItems").doc();
  await ref.set({ ...input, code: await nextCode("inventoryItem", "STK"), status: "active", createdAt: FieldValue.serverTimestamp() });
  await adminDb().collection("inventoryTransactions").add({ itemId: ref.id, itemName: input.name, move: "inward", quantity: input.quantity, balance: input.quantity, note: "Opening stock", actorName: actor.displayName, createdAt: FieldValue.serverTimestamp() });
  await record(actor, "asset.stock.create", "inventoryItems", ref.id, `Added stock item ${input.name}.`);
  return itemView(ref.id, (await ref.get()).data() ?? {});
}

export async function moveStock(actor: SessionUser, id: string, input: { move: string; quantity: number; employeeId: string; location: string; note: string }) {
  requireHr(actor);
  const ref = adminDb().collection("inventoryItems").doc(id);
  const saved = await adminDb().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new ApiError(404, "Stock item was not found.");
    const current = Number(snap.data()?.quantity ?? 0);
    const result = nextStock(current, input.move, input.quantity);
    if (result.error) throw new ApiError(400, result.error);
    if ((input.move === "issue" || input.move === "return") && !input.employeeId) throw new ApiError(400, "Choose the employee for this stock issue or return.");
    tx.update(ref, { quantity: result.quantity, ...(input.move === "transfer" && input.location ? { location: input.location } : {}), updatedAt: FieldValue.serverTimestamp() });
    const row = adminDb().collection("inventoryTransactions").doc();
    tx.set(row, { itemId: id, itemName: text(snap.data()?.name), move: input.move, quantity: input.quantity, balance: result.quantity, employeeId: input.employeeId, location: input.location || text(snap.data()?.location), note: input.note, actorUid: actor.uid, actorName: actor.displayName, createdAt: FieldValue.serverTimestamp() });
    return { balance: result.quantity, minimum: Number(snap.data()?.minimum ?? 0), name: text(snap.data()?.name), previous: current };
  });
  if (saved.balance < saved.minimum && saved.previous >= saved.minimum) {
    await notifyRoles(HR_ROLES, { title: "Stock is below minimum", body: `${saved.name} has ${saved.balance} left.`, type: "assets", href: "/admin/assets/inventory", dedupeKey: `stock:${id}:below:${saved.minimum}:${saved.balance}` });
  }
  await record(actor, "asset.stock.move", "inventoryTransactions", id, `${input.move} for ${saved.name}. Balance is ${saved.balance}.`);
  return saved;
}

export async function listAudits() {
  const snap = await adminDb().collection("assetAudits").get();
  return { items: snap.docs.map((doc) => ({ id: doc.id, code: text(doc.data().code), name: text(doc.data().name), departmentId: text(doc.data().departmentId), location: text(doc.data().location), auditor: text(doc.data().auditor), status: text(doc.data().status), createdAt: iso(doc.data().createdAt) })) };
}

export async function saveAudit(actor: SessionUser, id: string | null, input: { name: string; departmentId: string; location: string; auditor: string; status: string; assetId?: string; foundCondition?: string; result?: string; notes?: string }) {
  requireHr(actor);
  const ref = id ? adminDb().collection("assetAudits").doc(id) : adminDb().collection("assetAudits").doc();
  const current = id ? await ref.get() : null;
  if (!id) {
    await ref.set({ name: input.name, departmentId: input.departmentId, location: input.location, auditor: input.auditor || actor.displayName, status: "in_progress", code: await nextCode("assetAudit", "AUD"), createdAt: FieldValue.serverTimestamp() });
  } else if (input.assetId) {
    if (!current?.exists) throw new ApiError(404, "Audit was not found.");
    if (text(current.data()?.status) === "completed") throw new ApiError(409, "This audit is closed.");
    const asset = await adminDb().collection("assets").doc(input.assetId).get();
    if (!asset.exists) throw new ApiError(404, "Asset was not found.");
    const expectedLocation = text(asset.data()?.location);
    const mismatch = Boolean(input.location && expectedLocation && input.location !== expectedLocation);
    await adminDb().collection("assetAuditLines").add({ auditId: ref.id, assetId: input.assetId, assetCode: text(asset.data()?.code), result: input.result || "verified", foundCondition: input.foundCondition || "", locationMismatch: mismatch, expectedLocation, foundLocation: input.location, notes: input.notes || "", actorName: actor.displayName, createdAt: FieldValue.serverTimestamp() });
  } else {
    await ref.update({ status: input.status, updatedAt: FieldValue.serverTimestamp() });
  }
  await record(actor, "asset.audit", "assetAudits", ref.id, input.assetId ? "Recorded an asset verification." : `${id ? "Updated" : "Opened"} asset audit ${input.name}.`);
  return { id: ref.id };
}

export async function auditReport(id: string) {
  const [auditSnap, lines] = await Promise.all([
    adminDb().collection("assetAudits").doc(id).get(),
    adminDb().collection("assetAuditLines").where("auditId", "==", id).get(),
  ]);
  if (!auditSnap.exists) throw new ApiError(404, "Audit was not found.");
  const rows = lines.docs.map((doc) => doc.data());
  return {
    audit: { id, name: text(auditSnap.data()?.name), status: text(auditSnap.data()?.status) },
    verified: rows.filter((row) => text(row.result) === "verified").length,
    missing: rows.filter((row) => text(row.result) === "missing"),
    mismatch: rows.filter((row) => row.locationMismatch === true),
    condition: rows.filter((row) => text(row.foundCondition) && text(row.foundCondition) !== "good"),
  };
}

export async function saveDisposal(actor: SessionUser, input: { assetId: string; reason: string; condition: string; method: string; disposalDate: string; notes: string }) {
  requireHr(actor);
  const asset = await adminDb().collection("assets").doc(input.assetId).get();
  if (!asset.exists) throw new ApiError(404, "Asset was not found.");
  if (["retired", "disposed"].includes(text(asset.data()?.status))) throw new ApiError(409, "This asset is already retired or disposed.");
  const open = await adminDb().collection("assetAllocations").where("assetId", "==", input.assetId).get();
  if (open.docs.some((doc) => allocationIsOpen(text(doc.data().status)))) throw new ApiError(409, "Return the active allocation before disposal.");
  const ref = adminDb().collection("assetDisposals").doc();
  await ref.set({ ...input, assetCode: text(asset.data()?.code), status: "pending", requestedBy: actor.displayName, createdAt: FieldValue.serverTimestamp() });
  await record(actor, "asset.disposal.request", "assetDisposals", ref.id, `Requested disposal for ${text(asset.data()?.code)}.`);
  return { id: ref.id, status: "pending" };
}

export async function approveDisposal(actor: SessionUser, id: string) {
  requireHr(actor);
  const ref = adminDb().collection("assetDisposals").doc(id);
  const snap = await ref.get();
  if (!snap.exists) throw new ApiError(404, "Disposal was not found.");
  if (text(snap.data()?.status) !== "pending") throw new ApiError(409, "This disposal is already decided.");
  const method = text(snap.data()?.method);
  const reason = text(snap.data()?.reason);
  const assetStatus = reason === "lost" ? "lost" : method === "sold" || method === "donated" ? "disposed" : "retired";
  await adminDb().collection("assets").doc(text(snap.data()?.assetId)).update({ status: assetStatus, updatedAt: FieldValue.serverTimestamp() });
  await ref.update({ status: "approved", approvedBy: actor.displayName, approvedAt: FieldValue.serverTimestamp(), assetStatus });
  await record(actor, "asset.disposal.approve", "assetDisposals", id, `Approved disposal. Asset is ${assetStatus}. History is unchanged.`);
  return { id, assetStatus };
}

export async function clearanceList() {
  const [employees, allocations] = await Promise.all([adminDb().collection("employees").get(), adminDb().collection("assetAllocations").get()]);
  const day = await today();
  const open = allocations.docs.map((doc) => allocationView(doc.id, doc.data(), day)).filter((item) => allocationIsOpen(item.status) || item.displayStatus === "overdue" || item.status === "damaged" || item.status === "lost");
  const byEmployee = new Map<string, typeof open>();
  for (const item of open) byEmployee.set(item.employeeId, [...(byEmployee.get(item.employeeId) ?? []), item]);
  const people = employees.docs.flatMap((doc) => {
    const rows = byEmployee.get(doc.id) ?? [];
    const status = text(doc.data().status);
    if (!rows.length) return [];
    if (status !== "inactive" && status !== "terminated" && !rows.some((item) => item.displayStatus === "overdue")) return [];
    return [{ employeeId: doc.id, name: text(doc.data().fullName), status, pending: rows.filter((item) => allocationIsOpen(item.status)).length, overdue: rows.filter((item) => item.displayStatus === "overdue").length, damaged: rows.filter((item) => item.status === "damaged" || item.status === "lost").length, items: rows }];
  });
  return { items: people };
}

export async function notifyAssetClearance(actor: SessionUser, employeeId: string) {
  const employee = await adminDb().collection("employees").doc(employeeId).get();
  if (!employee.exists) return;
  const status = text(employee.data()?.status);
  if (status !== "inactive" && status !== "terminated") return;
  const allocations = await adminDb().collection("assetAllocations").where("employeeId", "==", employeeId).get();
  const pending = allocations.docs.filter((doc) => allocationIsOpen(text(doc.data().status))).length;
  if (!pending) return;
  await notifyRoles(HR_ROLES, { title: "Asset clearance is pending", body: `${text(employee.data()?.fullName)} has ${pending} asset allocation${pending === 1 ? "" : "s"} still open.`, type: "assets", href: "/admin/assets/clearance", dedupeKey: `clearance:${employeeId}:${status}` });
  await record(actor, "asset.clearance", "assetAllocations", employeeId, `Pending asset clearance for ${text(employee.data()?.fullName)}. Employment status was not changed.`);
}

export async function assetSettings() {
  const snap = await adminDb().collection("assetSettings").doc("current").get();
  const data = snap.data();
  return { warrantyReminderDays: Array.isArray(data?.warrantyReminderDays) ? data.warrantyReminderDays.map(Number).filter((item) => Number.isInteger(item) && item > 0) : [], licenseReminderDays: Array.isArray(data?.licenseReminderDays) ? data.licenseReminderDays.map(Number).filter((item) => Number.isInteger(item) && item > 0) : [] };
}

export async function saveAssetSettings(actor: SessionUser, input: { warrantyReminderDays: number[]; licenseReminderDays: number[] }) {
  requireHr(actor);
  await adminDb().collection("assetSettings").doc("current").set({ ...input, updatedBy: actor.displayName, updatedAt: FieldValue.serverTimestamp() });
  await record(actor, "asset.settings", "assetSettings", "current", "Saved asset reminder intervals.");
  return assetSettings();
}

export async function sendReminders(actor: SessionUser) {
  requireHr(actor);
  const settings = await assetSettings();
  if (settings.warrantyReminderDays.length + settings.licenseReminderDays.length === 0) throw new ApiError(400, "Save at least one reminder interval before sending reminders.");
  const day = await today();
  const [assets, licenses] = await Promise.all([adminDb().collection("assets").get(), adminDb().collection("softwareLicenses").get()]);
  let sent = 0;
  for (const doc of assets.docs) {
    const expiry = text(doc.data().warrantyExpiry);
    if (!expiry || expiry < day) continue;
    const days = Math.round((Date.parse(expiry) - Date.parse(day)) / 86_400_000);
    if (!settings.warrantyReminderDays.includes(days)) continue;
    await notifyRoles(HR_ROLES, { title: "Warranty reminder", body: `${text(doc.data().code)} warranty ends on ${expiry}.`, type: "assets", href: `/admin/assets/${doc.id}`, dedupeKey: `warranty:${doc.id}:${expiry}:${days}` });
    sent += 1;
  }
  for (const doc of licenses.docs) {
    const expiry = text(doc.data().expiry);
    if (!expiry || expiry < day) continue;
    const days = Math.round((Date.parse(expiry) - Date.parse(day)) / 86_400_000);
    if (!settings.licenseReminderDays.includes(days)) continue;
    await notifyRoles(HR_ROLES, { title: "License reminder", body: `${text(doc.data().software)} expires on ${expiry}.`, type: "assets", href: "/admin/assets/licenses", dedupeKey: `license:${doc.id}:${expiry}:${days}` });
    sent += 1;
  }
  return { sent };
}

export async function assetSummary(actor: SessionUser) {
  requireHr(actor);
  const [assets, allocations, maintenance, licenses, activities] = await Promise.all([
    adminDb().collection("assets").get(),
    adminDb().collection("assetAllocations").get(),
    adminDb().collection("assetMaintenance").get(),
    adminDb().collection("softwareLicenses").get(),
    adminDb().collection("assetActivities").limit(12).get(),
  ]);
  const day = await today();
  const rows = assets.docs.map((doc) => assetView(doc.id, doc.data(), false));
  const alloc = allocations.docs.map((doc) => allocationView(doc.id, doc.data(), day));
  const categories = new Map<string, number>();
  for (const row of rows) categories.set(row.categoryName || "Uncategorised", (categories.get(row.categoryName || "Uncategorised") ?? 0) + 1);
  const departments = new Map<string, number>();
  for (const row of alloc.filter((item) => allocationIsOpen(item.status))) departments.set(row.departmentName || "No department", (departments.get(row.departmentName || "No department") ?? 0) + 1);
  const conditions = new Map<string, number>();
  for (const row of rows) conditions.set(row.condition || "Not recorded", (conditions.get(row.condition || "Not recorded") ?? 0) + 1);
  const licenseRows = licenses.docs.map((doc) => ({ expiry: text(doc.data().expiry), software: text(doc.data().software) }));
  return {
    total: rows.length,
    available: rows.filter((item) => item.status === "available").length,
    allocated: rows.filter((item) => item.status === "allocated").length,
    maintenance: rows.filter((item) => item.status === "under_maintenance").length,
    damaged: rows.filter((item) => item.status === "damaged").length,
    retired: rows.filter((item) => item.status === "retired" || item.status === "disposed").length,
    awaitingReturn: alloc.filter((item) => allocationIsOpen(item.status)).length,
    warrantySoon: rows.filter((item) => warrantyBucket(item.warrantyExpiry, day) === "within_30" || warrantyBucket(item.warrantyExpiry, day) === "within_60").length,
    warrantyExpired: rows.filter((item) => warrantyBucket(item.warrantyExpiry, day) === "expired").length,
    licenses: licenseRows.length,
    licensesSoon: licenseRows.filter((item) => item.expiry && warrantyBucket(item.expiry, day) !== "active" && warrantyBucket(item.expiry, day) !== "not_recorded").length,
    categories: [...categories.entries()].map(([name, count]) => ({ name, count })),
    departments: [...departments.entries()].map(([name, count]) => ({ name, count })),
    conditions: [...conditions.entries()].map(([name, count]) => ({ name, count })),
    warranties: rows.filter((item) => item.warrantyExpiry).sort((a, b) => a.warrantyExpiry.localeCompare(b.warrantyExpiry)).slice(0, 8).map((item) => ({ id: item.id, code: item.code, name: item.name, expiry: item.warrantyExpiry, bucket: warrantyBucket(item.warrantyExpiry, day) })),
    maintenanceOpen: maintenance.docs.filter((doc) => !["completed", "cancelled"].includes(text(doc.data().status))).map((doc) => maintenanceView(doc.id, doc.data())).slice(0, 8),
    activity: activities.docs.map((doc) => ({ id: doc.id, summary: text(doc.data().summary), actor: text(doc.data().actorName) })),
  };
}

export async function assetReport(actor: SessionUser, filters: { from?: string; to?: string; departmentId?: string; categoryId?: string; status?: string; vendorId?: string; format?: string }) {
  requireHr(actor);
  const [assets, allocations, maintenance, licenses, assignments, inventory, disposals] = await Promise.all([
    adminDb().collection("assets").get(), adminDb().collection("assetAllocations").get(), adminDb().collection("assetMaintenance").get(),
    adminDb().collection("softwareLicenses").get(), adminDb().collection("licenseAssignments").get(), adminDb().collection("inventoryItems").get(), adminDb().collection("assetDisposals").get(),
  ]);
  const day = await today();
  let assetRows = assets.docs.map((doc) => assetView(doc.id, doc.data(), true));
  if (filters.categoryId) assetRows = assetRows.filter((item) => item.categoryId === filters.categoryId);
  if (filters.departmentId) assetRows = assetRows.filter((item) => item.departmentId === filters.departmentId);
  if (filters.status) assetRows = assetRows.filter((item) => item.status === filters.status);
  if (filters.vendorId) assetRows = assetRows.filter((item) => item.vendorId === filters.vendorId);
  if (filters.from) assetRows = assetRows.filter((item) => !item.purchaseDate || item.purchaseDate >= filters.from!);
  if (filters.to) assetRows = assetRows.filter((item) => !item.purchaseDate || item.purchaseDate <= filters.to!);
  const alloc = allocations.docs.map((doc) => allocationView(doc.id, doc.data(), day));
  const reveal = actor.role === "super_admin";
  const body = {
    register: assetRows,
    allocations: alloc,
    overdue: alloc.filter((item) => item.displayStatus === "overdue"),
    maintenance: maintenance.docs.map((doc) => maintenanceView(doc.id, doc.data())),
    licenses: licenses.docs.map((doc) => licenseView(doc.id, doc.data(), reveal)),
    licenseAssignments: assignments.docs.map((doc) => ({ id: doc.id, licenseId: text(doc.data().licenseId), employeeId: text(doc.data().employeeId), assetId: text(doc.data().assetId), status: text(doc.data().status) })),
    inventory: inventory.docs.map((doc) => itemView(doc.id, doc.data())),
    lowStock: inventory.docs.map((doc) => itemView(doc.id, doc.data())).filter((item) => item.quantity < item.minimum),
    disposals: disposals.docs.map((doc) => ({ id: doc.id, assetCode: text(doc.data().assetCode), reason: text(doc.data().reason), method: text(doc.data().method), status: text(doc.data().status) })),
  };
  if (filters.format === "csv") {
    const header = ["Code", "Name", "Category", "Status", "Serial", "Department", "Cost"].map(csvCell).join(",");
    const lines = assetRows.map((item) => [item.code, item.name, item.categoryName, item.status, item.serialNumber, item.departmentName, item.purchaseCost ?? ""].map(csvCell).join(","));
    return { csv: `\uFEFF${[header, ...lines].join("\n")}`, ...body };
  }
  return body;
}
