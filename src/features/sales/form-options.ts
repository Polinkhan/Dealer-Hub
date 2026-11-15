import "server-only";
import { accountOptions } from "@/features/accounts/service";
import { areaOptions } from "@/features/parties/service";
import { productOptions } from "@/features/products/service";
import { employeeOptions } from "@/features/staff/service";
import { warehouseOptions } from "@/features/stock/service";
import type { Ctx } from "@/lib/context";
import { can } from "@/lib/permissions";
import type { SaleFormOptions } from "./components/sale-form";

/** Everything the memo, direct delivery and return forms need, loaded in parallel. */
export async function loadSaleFormOptions(ctx: Ctx): Promise<SaleFormOptions> {
  const [products, warehouses, accounts, employees, areas] = await Promise.all([
    productOptions(ctx),
    warehouseOptions(ctx),
    accountOptions(ctx),
    employeeOptions(ctx),
    areaOptions(ctx),
  ]);
  return {
    products,
    warehouses,
    accounts,
    employees,
    areas,
    trusted: can(ctx.role, "customer.edit"),
    defaultSalesmanId: employees.find((e) => e.userId === ctx.userId)?.id ?? null,
  };
}
