import "server-only";
import bcrypt from "bcryptjs";
import { audit } from "@/lib/audit";
import type { Ctx } from "@/lib/context";
import { db, transaction, type Db } from "@/lib/db";
import { DEFAULT_PREFIXES, DOC_KEYS, parsePrefixes } from "@/lib/doc-number";
import { AppError, NotFoundError, ValidationError } from "@/lib/errors";
import type { ListParams, Paged } from "@/lib/list-params";
import { nn } from "@/lib/zod";
import type { LookupKind, LookupRow } from "./lookups";
import type { BusinessInput, LookupInput, PasswordResetInput, UserCreateInput, UserUpdateInput } from "./schema";

// ─────────────────────────── Lookups ───────────────────────────

/**
 * The six lookup tables share these columns. Prisma's per-model delegates
 * have different generic types, so we narrow them to the shared surface here
 * (one cast, in one place).
 */
interface LookupDelegate {
  findMany(args: { where: object; orderBy: object[] }): Promise<Array<Record<string, unknown>>>;
  findFirst(args: { where: object }): Promise<Record<string, unknown> | null>;
  create(args: { data: object }): Promise<{ id: string }>;
  update(args: { where: { id: string }; data: object }): Promise<{ id: string }>;
  updateMany(args: { where: object; data: object }): Promise<unknown>;
}

function delegate(client: Db, kind: LookupKind): LookupDelegate {
  const map = {
    area: client.area,
    unit: client.unit,
    category: client.category,
    brand: client.brand,
    warehouse: client.warehouse,
    expenseCategory: client.expenseCategory,
  };
  return map[kind] as unknown as LookupDelegate;
}

async function lookupUsage(ctx: Ctx, kind: LookupKind): Promise<Map<string, number>> {
  const businessId = ctx.businessId;
  const toMap = (rows: Array<{ key: string | null; count: number }>) =>
    new Map(rows.filter((r) => r.key).map((r) => [r.key as string, r.count]));
  switch (kind) {
    case "area":
      return toMap(
        (await db.party.groupBy({ by: ["areaId"], where: { businessId }, _count: true })).map((r) => ({ key: r.areaId, count: r._count })),
      );
    case "unit":
      return toMap(
        (await db.product.groupBy({ by: ["unitId"], where: { businessId }, _count: true })).map((r) => ({ key: r.unitId, count: r._count })),
      );
    case "category":
      return toMap(
        (await db.product.groupBy({ by: ["categoryId"], where: { businessId }, _count: true })).map((r) => ({ key: r.categoryId, count: r._count })),
      );
    case "brand":
      return toMap(
        (await db.product.groupBy({ by: ["brandId"], where: { businessId }, _count: true })).map((r) => ({ key: r.brandId, count: r._count })),
      );
    case "warehouse":
      return toMap(
        (await db.stockMovement.groupBy({ by: ["warehouseId"], where: { businessId }, _count: true })).map((r) => ({ key: r.warehouseId, count: r._count })),
      );
    case "expenseCategory":
      return toMap(
        (await db.expense.groupBy({ by: ["categoryId"], where: { businessId }, _count: true })).map((r) => ({ key: r.categoryId, count: r._count })),
      );
  }
}

function toLookupRow(r: Record<string, unknown>, usage: Map<string, number>): LookupRow {
  return {
    id: r.id as string,
    name: r.name as string,
    nameBn: (r.nameBn as string | null) ?? null,
    isActive: r.isActive as boolean,
    shortName: r.shortName as string | undefined,
    allowDecimal: r.allowDecimal as boolean | undefined,
    address: r.address as string | null | undefined,
    isDefault: r.isDefault as boolean | undefined,
    isVirtual: r.isVirtual as boolean | undefined,
    usage: usage.get(r.id as string) ?? 0,
  };
}

export async function listLookup(ctx: Ctx, kind: LookupKind, opts: { activeOnly?: boolean } = {}): Promise<LookupRow[]> {
  const [rows, usage] = await Promise.all([
    delegate(db, kind).findMany({
      where: { businessId: ctx.businessId, ...(opts.activeOnly ? { isActive: true } : {}) },
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
    }),
    opts.activeOnly ? Promise.resolve(new Map<string, number>()) : lookupUsage(ctx, kind),
  ]);
  return rows.map((r) => toLookupRow(r, usage));
}

/** Options for selects: active rows as { value, label, nameBn }. */
export async function lookupOptions(ctx: Ctx, kind: LookupKind) {
  const rows = await listLookup(ctx, kind, { activeOnly: true });
  return rows.map((r) => ({ id: r.id, name: r.name, nameBn: r.nameBn, shortName: r.shortName, allowDecimal: r.allowDecimal, isDefault: r.isDefault, isVirtual: r.isVirtual }));
}

export async function saveLookup(ctx: Ctx, input: LookupInput): Promise<{ id: string }> {
  return transaction(async (tx) => {
    const d = delegate(tx, input.kind);
    const data: Record<string, unknown> = { name: input.name, nameBn: nn(input.nameBn) };
    if (input.kind === "unit") {
      data.shortName = nn(input.shortName) ?? input.name.slice(0, 6).toLowerCase();
      data.allowDecimal = input.allowDecimal ?? false;
    }
    if (input.kind === "warehouse") {
      data.address = nn(input.address);
      if (input.isDefault) {
        await tx.warehouse.updateMany({ where: { businessId: ctx.businessId }, data: { isDefault: false } });
        data.isDefault = true;
      }
    }

    if (input.id) {
      const existing = await d.findFirst({ where: { id: input.id, businessId: ctx.businessId } });
      if (!existing) throw new NotFoundError(input.kind);
      if (input.kind === "warehouse" && existing.isVirtual && input.isDefault) throw new AppError("virtualWarehouse");
      await d.update({ where: { id: input.id }, data });
      await audit(tx, ctx, "UPDATE", input.kind, input.id, input.name);
      return { id: input.id };
    }
    const created = await d.create({ data: { ...data, businessId: ctx.businessId } });
    await audit(tx, ctx, "CREATE", input.kind, created.id, input.name);
    return { id: created.id };
  });
}

export async function setLookupActive(ctx: Ctx, kind: LookupKind, id: string, isActive: boolean): Promise<void> {
  await transaction(async (tx) => {
    const d = delegate(tx, kind);
    const existing = await d.findFirst({ where: { id, businessId: ctx.businessId } });
    if (!existing) throw new NotFoundError(kind);
    if (kind === "warehouse" && (existing.isVirtual || existing.isDefault) && !isActive) {
      throw new ValidationError("virtualWarehouse");
    }
    await d.update({ where: { id }, data: { isActive } });
    await audit(tx, ctx, "STATUS", kind, id, isActive ? "activated" : "deactivated");
  });
}

// ─────────────────────────── Business ───────────────────────────

export async function getBusinessSettings(ctx: Ctx) {
  const b = await db.business.findUniqueOrThrow({ where: { id: ctx.businessId } });
  const prefixes = parsePrefixes(b.docPrefixes);
  return {
    name: b.name,
    nameBn: b.nameBn,
    ownerName: b.ownerName,
    phone: b.phone,
    email: b.email,
    address: b.address,
    addressBn: b.addressBn,
    tradeLicenseNo: b.tradeLicenseNo,
    binNo: b.binNo,
    memoFooter: b.memoFooter,
    memoFooterBn: b.memoFooterBn,
    allowNegativeStock: b.allowNegativeStock,
    logoPath: b.logoPath,
    docPrefixes: prefixes,
  };
}

export type BusinessSettings = Awaited<ReturnType<typeof getBusinessSettings>>;

export async function updateBusiness(ctx: Ctx, input: BusinessInput): Promise<void> {
  const overrides: Record<string, string> = {};
  for (const key of DOC_KEYS) {
    const value = input.docPrefixes[key]?.trim().toUpperCase();
    if (value && value !== DEFAULT_PREFIXES[key]) overrides[key] = value;
  }
  await transaction(async (tx) => {
    await tx.business.update({
      where: { id: ctx.businessId },
      data: {
        name: input.name,
        nameBn: nn(input.nameBn),
        ownerName: nn(input.ownerName),
        phone: nn(input.phone),
        email: nn(input.email),
        address: nn(input.address),
        addressBn: nn(input.addressBn),
        tradeLicenseNo: nn(input.tradeLicenseNo),
        binNo: nn(input.binNo),
        memoFooter: nn(input.memoFooter),
        memoFooterBn: nn(input.memoFooterBn),
        allowNegativeStock: input.allowNegativeStock,
        docPrefixes: JSON.stringify(overrides),
      },
    });
    await audit(tx, ctx, "UPDATE", "Business", ctx.businessId);
  });
}

export async function setBusinessLogo(ctx: Ctx, logoPath: string | null): Promise<void> {
  await db.business.update({ where: { id: ctx.businessId }, data: { logoPath } });
}

// ─────────────────────────── Users ───────────────────────────

export interface UserRow {
  id: string;
  name: string;
  username: string;
  role: Ctx["role"];
  phone: string | null;
  isActive: boolean;
  createdAt: string;
}

export async function listUsers(ctx: Ctx): Promise<UserRow[]> {
  const users = await db.user.findMany({
    where: { businessId: ctx.businessId },
    orderBy: [{ isActive: "desc" }, { role: "asc" }, { name: "asc" }],
  });
  return users.map((u) => ({
    id: u.id,
    name: u.name,
    username: u.username,
    role: u.role,
    phone: u.phone,
    isActive: u.isActive,
    createdAt: u.createdAt.toISOString(),
  }));
}

export async function createUser(ctx: Ctx, input: UserCreateInput): Promise<{ id: string }> {
  const passwordHash = await bcrypt.hash(input.password, 10);
  return transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        businessId: ctx.businessId,
        name: input.name,
        username: input.username.toLowerCase(),
        passwordHash,
        role: input.role,
        phone: nn(input.phone),
      },
    });
    await audit(tx, ctx, "CREATE", "User", user.id, `${input.username} (${input.role})`);
    return { id: user.id };
  });
}

/** Refuse changes that would leave the business without an active owner. */
async function assertOwnerRemains(tx: Db, ctx: Ctx, userId: string): Promise<void> {
  const owners = await tx.user.count({
    where: { businessId: ctx.businessId, role: "OWNER", isActive: true, id: { not: userId } },
  });
  if (owners === 0) throw new ValidationError("lastOwner");
}

export async function updateUser(ctx: Ctx, input: UserUpdateInput): Promise<void> {
  await transaction(async (tx) => {
    const user = await tx.user.findFirst({ where: { id: input.id, businessId: ctx.businessId } });
    if (!user) throw new NotFoundError("user");
    if (user.role === "OWNER" && (input.role !== "OWNER" || !input.isActive)) await assertOwnerRemains(tx, ctx, user.id);
    await tx.user.update({
      where: { id: user.id },
      data: { name: input.name, role: input.role, phone: nn(input.phone), isActive: input.isActive },
    });
    await audit(tx, ctx, "UPDATE", "User", user.id, `${user.username}: ${input.role}${input.isActive ? "" : " (inactive)"}`);
  });
}

export async function resetPassword(ctx: Ctx, input: PasswordResetInput): Promise<void> {
  const passwordHash = await bcrypt.hash(input.password, 10);
  await transaction(async (tx) => {
    const user = await tx.user.findFirst({ where: { id: input.id, businessId: ctx.businessId } });
    if (!user) throw new NotFoundError("user");
    await tx.user.update({ where: { id: user.id }, data: { passwordHash } });
    await audit(tx, ctx, "UPDATE", "User", user.id, "password reset");
  });
}

// ─────────────────────────── Audit log ───────────────────────────

export interface AuditRow {
  id: string;
  createdAt: string;
  userName: string;
  action: string;
  entity: string;
  entityId: string;
  summary: string | null;
}

export async function listAuditLog(ctx: Ctx, params: ListParams): Promise<Paged<AuditRow>> {
  const where = {
    businessId: ctx.businessId,
    ...(params.q
      ? { OR: [{ entity: { contains: params.q } }, { summary: { contains: params.q } }, { user: { name: { contains: params.q } } }] }
      : {}),
  };
  const [total, rows] = await Promise.all([
    db.auditLog.count({ where }),
    db.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
      include: { user: { select: { name: true } } },
    }),
  ]);
  return {
    total,
    page: params.page,
    pageSize: params.pageSize,
    rows: rows.map((r) => ({
      id: r.id,
      createdAt: r.createdAt.toISOString(),
      userName: r.user.name,
      action: r.action,
      entity: r.entity,
      entityId: r.entityId,
      summary: r.summary,
    })),
  };
}
