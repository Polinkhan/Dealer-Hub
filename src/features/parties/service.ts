import "server-only";
import type { CustomerType, PartyKind } from "@/generated/prisma/enums";
import { audit } from "@/lib/audit";
import { getPartyBalance, getPartyBalances } from "@/lib/balances";
import type { Ctx } from "@/lib/context";
import { dateRangeWhere, fromDateInput, toDateInput } from "@/lib/dates";
import { db, transaction } from "@/lib/db";
import { nextPartyCode } from "@/lib/doc-number";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import { addPartyEntry } from "@/lib/ledger";
import { paginateArray, type ListParams, type Paged } from "@/lib/list-params";
import { fromBig, toBig } from "@/lib/money";
import { can } from "@/lib/permissions";
import { refKey, resolveRefs } from "@/lib/refs";
import { nn } from "@/lib/zod";
import { computeAging, isOverdue, type Aging } from "./aging";
import type { PartyInput } from "./schema";

export type PartySide = "CUSTOMER" | "SUPPLIER";

/** Customers list shows CUSTOMER and BOTH; suppliers list shows SUPPLIER and BOTH. */
export function kindsFor(side: PartySide): PartyKind[] {
  return side === "CUSTOMER" ? ["CUSTOMER", "BOTH"] : ["SUPPLIER", "BOTH"];
}

export interface PartyRow {
  id: string;
  kind: PartyKind;
  code: string | null;
  name: string;
  nameBn: string | null;
  phone: string | null;
  areaId: string | null;
  areaName: string | null;
  customerType: CustomerType | null;
  creditLimit: number;
  creditDays: number;
  isActive: boolean;
  balance: number;
  overdue: boolean;
}

export interface PartyFilters {
  areaId?: string;
  customerType?: CustomerType;
  hasDue?: boolean;
  status?: "active" | "inactive" | "all";
}

export async function listParties(ctx: Ctx, side: PartySide, params: ListParams, filters: PartyFilters = {}): Promise<Paged<PartyRow>> {
  const status = filters.status ?? "active";
  const parties = await db.party.findMany({
    where: {
      businessId: ctx.businessId,
      kind: { in: kindsFor(side) },
      ...(status === "all" ? {} : { isActive: status === "active" }),
      ...(filters.areaId ? { areaId: filters.areaId } : {}),
      ...(filters.customerType ? { customerType: filters.customerType } : {}),
      ...(params.q
        ? {
            OR: [
              { name: { contains: params.q } },
              { nameBn: { contains: params.q } },
              { phone: { contains: params.q } },
              { code: { contains: params.q } },
              { contactPerson: { contains: params.q } },
            ],
          }
        : {}),
    },
    include: { area: { select: { name: true } } },
  });
  const ids = parties.map((p) => p.id);
  const balances = await getPartyBalances(db, ctx, ids);
  const owing = side === "CUSTOMER" ? parties.filter((p) => p.creditDays > 0 && (balances.get(p.id) ?? 0) > 0).map((p) => p.id) : [];
  const aging = await computeAging(db, ctx, owing);

  let rows: PartyRow[] = parties.map((p) => ({
    id: p.id,
    kind: p.kind,
    code: p.code,
    name: p.name,
    nameBn: p.nameBn,
    phone: p.phone,
    areaId: p.areaId,
    areaName: p.area?.name ?? null,
    customerType: p.customerType,
    creditLimit: fromBig(p.creditLimit),
    creditDays: p.creditDays,
    isActive: p.isActive,
    balance: balances.get(p.id) ?? 0,
    overdue: isOverdue(aging.get(p.id), p.creditDays),
  }));
  // For suppliers "has due" means we owe them (negative balance).
  if (filters.hasDue) rows = rows.filter((r) => (side === "CUSTOMER" ? r.balance > 0 : r.balance < 0));

  const dir = params.dir === "asc" ? 1 : -1;
  rows.sort((a, b) => {
    if (params.sort === "balance") return (a.balance - b.balance) * dir;
    if (params.sort === "code") return (a.code ?? "").localeCompare(b.code ?? "") * dir;
    return a.name.localeCompare(b.name) * (params.sort === "name" ? dir : 1);
  });
  return paginateArray(rows, params);
}

export interface PartyDetail {
  id: string;
  kind: PartyKind;
  code: string | null;
  name: string;
  nameBn: string | null;
  contactPerson: string | null;
  phone: string | null;
  altPhone: string | null;
  email: string | null;
  address: string | null;
  areaId: string | null;
  areaName: string | null;
  nidNo: string | null;
  customerType: CustomerType | null;
  creditLimit: number;
  creditDays: number;
  dealerCode: string | null;
  officerName: string | null;
  officerPhone: string | null;
  securityDeposit: number;
  note: string | null;
  isActive: boolean;
  openingBalance: number;
  openingDate: string;
  balance: number;
  aging: Aging;
  overdue: boolean;
}

export async function getParty(ctx: Ctx, id: string): Promise<PartyDetail> {
  const p = await db.party.findFirst({ where: { id, businessId: ctx.businessId }, include: { area: { select: { name: true } } } });
  if (!p) throw new NotFoundError("party");
  const [opening, agingMap] = await Promise.all([
    db.partyLedgerEntry.findFirst({ where: { businessId: ctx.businessId, refType: "OPENING", refId: id } }),
    computeAging(db, ctx, [id]),
  ]);
  const aging = agingMap.get(id) ?? { balance: 0, buckets: [0, 0, 0, 0] as [number, number, number, number], oldestUnpaid: null };
  return {
    id: p.id,
    kind: p.kind,
    code: p.code,
    name: p.name,
    nameBn: p.nameBn,
    contactPerson: p.contactPerson,
    phone: p.phone,
    altPhone: p.altPhone,
    email: p.email,
    address: p.address,
    areaId: p.areaId,
    areaName: p.area?.name ?? null,
    nidNo: p.nidNo,
    customerType: p.customerType,
    creditLimit: fromBig(p.creditLimit),
    creditDays: p.creditDays,
    dealerCode: p.dealerCode,
    officerName: p.officerName,
    officerPhone: p.officerPhone,
    securityDeposit: fromBig(p.securityDeposit),
    note: p.note,
    isActive: p.isActive,
    openingBalance: opening ? fromBig(opening.debit) - fromBig(opening.credit) : 0,
    openingDate: opening ? toDateInput(opening.date) : toDateInput(p.createdAt),
    balance: aging.balance,
    aging,
    overdue: isOverdue(aging, p.creditDays),
  };
}

export interface PartyLedger {
  opening: number;
  lines: Array<{
    id: string;
    date: string;
    type: string;
    note: string | null;
    refNumber: string;
    refHref?: string;
    debit: number;
    credit: number;
    balance: number;
  }>;
}

export async function getPartyLedger(ctx: Ctx, partyId: string, range: { from: string; to: string }): Promise<PartyLedger> {
  const where = dateRangeWhere(range.from, range.to);
  const [opening, entries] = await Promise.all([
    getPartyBalance(db, ctx, partyId, { before: where.gte }),
    db.partyLedgerEntry.findMany({
      where: { businessId: ctx.businessId, partyId, date: where },
      orderBy: [{ date: "asc" }, { createdAt: "asc" }],
    }),
  ]);
  const refs = await resolveRefs(db, ctx, entries);
  let balance = opening;
  return {
    opening,
    lines: entries.map((e) => {
      const debit = fromBig(e.debit);
      const credit = fromBig(e.credit);
      balance += debit - credit;
      const ref = refs.get(refKey(e.refType, e.refId));
      return {
        id: e.id,
        date: toDateInput(e.date),
        type: e.type,
        note: e.note,
        refNumber: ref?.number ?? "",
        refHref: ref?.href,
        debit,
        credit,
        balance,
      };
    }),
  };
}

export interface PartyOption {
  id: string;
  code: string | null;
  name: string;
  nameBn: string | null;
  phone: string | null;
  address: string | null;
  balance: number;
  creditLimit: number;
}

/** Quick search for comboboxes (name, Bangla name, phone or code). */
export async function searchParties(ctx: Ctx, side: PartySide, q: string, limit = 20): Promise<PartyOption[]> {
  const parties = await db.party.findMany({
    where: {
      businessId: ctx.businessId,
      isActive: true,
      kind: { in: kindsFor(side) },
      ...(q.trim()
        ? { OR: [{ name: { contains: q } }, { nameBn: { contains: q } }, { phone: { contains: q } }, { code: { contains: q } }] }
        : {}),
    },
    orderBy: { name: "asc" },
    take: limit,
  });
  const balances = await getPartyBalances(db, ctx, parties.map((p) => p.id));
  return parties.map((p) => ({
    id: p.id,
    code: p.code,
    name: p.name,
    nameBn: p.nameBn,
    phone: p.phone,
    address: p.address,
    balance: balances.get(p.id) ?? 0,
    creditLimit: fromBig(p.creditLimit),
  }));
}

export async function getPartyOption(ctx: Ctx, id: string): Promise<PartyOption | null> {
  const p = await db.party.findFirst({ where: { id, businessId: ctx.businessId } });
  if (!p) return null;
  return {
    id: p.id,
    code: p.code,
    name: p.name,
    nameBn: p.nameBn,
    phone: p.phone,
    address: p.address,
    balance: await getPartyBalance(db, ctx, p.id),
    creditLimit: fromBig(p.creditLimit),
  };
}

/**
 * Create or update a party with its opening balance.
 * - Suppliers need supplier.manage.
 * - Staff may create customers but not edit them, and cannot set opening balances or credit terms.
 */
export async function saveParty(ctx: Ctx, input: PartyInput): Promise<{ id: string }> {
  const touchesSupplier = input.kind !== "CUSTOMER";
  if (touchesSupplier && !can(ctx.role, "supplier.manage")) throw new ForbiddenError();
  if (input.id && !can(ctx.role, "customer.edit")) throw new ForbiddenError();
  const trusted = can(ctx.role, "customer.edit");

  return transaction(async (tx) => {
    if (input.areaId && !(await tx.area.findFirst({ where: { id: input.areaId, businessId: ctx.businessId } }))) {
      throw new NotFoundError("area");
    }
    const isCustomer = input.kind !== "SUPPLIER";
    const isSupplier = input.kind !== "CUSTOMER";
    const data = {
      kind: input.kind,
      name: input.name,
      nameBn: nn(input.nameBn),
      contactPerson: nn(input.contactPerson),
      phone: nn(input.phone),
      altPhone: nn(input.altPhone),
      email: nn(input.email),
      address: nn(input.address),
      areaId: input.areaId,
      nidNo: nn(input.nidNo),
      customerType: isCustomer ? input.customerType : null,
      creditLimit: toBig(isCustomer && trusted ? input.creditLimit : 0),
      creditDays: isCustomer && trusted ? input.creditDays : 0,
      dealerCode: isSupplier ? nn(input.dealerCode) : null,
      officerName: isSupplier ? nn(input.officerName) : null,
      officerPhone: isSupplier ? nn(input.officerPhone) : null,
      securityDeposit: toBig(isSupplier ? input.securityDeposit : 0),
      note: nn(input.note),
      isActive: input.isActive,
    };

    let id = input.id;
    if (id) {
      const existing = await tx.party.findFirst({ where: { id, businessId: ctx.businessId } });
      if (!existing) throw new NotFoundError("party");
      await tx.party.update({ where: { id }, data });
      await audit(tx, ctx, "UPDATE", "Party", id, input.name);
    } else {
      const code = await nextPartyCode(tx, ctx, input.kind === "SUPPLIER" ? "SUPPLIER" : "CUSTOMER");
      const created = await tx.party.create({ data: { ...data, code, businessId: ctx.businessId } });
      id = created.id;
      await audit(tx, ctx, "CREATE", "Party", id, `${code} ${input.name}`);
    }

    if (trusted) {
      await tx.partyLedgerEntry.deleteMany({ where: { businessId: ctx.businessId, refType: "OPENING", refId: id } });
      await addPartyEntry(
        tx,
        ctx,
        { refType: "OPENING", refId: id, date: fromDateInput(input.openingDate) },
        {
          partyId: id,
          type: "OPENING",
          debit: Math.max(input.openingBalance, 0),
          credit: Math.max(-input.openingBalance, 0),
        },
      );
    }
    return { id };
  });
}

export async function areaOptions(ctx: Ctx) {
  return db.area.findMany({
    where: { businessId: ctx.businessId, isActive: true },
    orderBy: { name: "asc" },
    select: { id: true, name: true, nameBn: true },
  });
}
