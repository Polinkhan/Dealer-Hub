/**
 * Domain errors. Services throw these; `safe-action` turns them into a
 * translated message using the `errors.<code>` key in messages/*.json.
 */

export type ErrorParams = Record<string, string | number>;

export class AppError extends Error {
  constructor(
    public readonly code: string,
    public readonly params: ErrorParams = {},
  ) {
    super(code);
    this.name = "AppError";
  }
}

export class NotFoundError extends AppError {
  constructor(entity = "record") {
    super("notFound", { entity });
  }
}

export class ForbiddenError extends AppError {
  constructor() {
    super("forbidden");
  }
}

export class InsufficientStockError extends AppError {
  constructor(product: string, available: string, required: string) {
    super("insufficientStock", { product, available, required });
  }
}

/** Thrown when a credit sale would push a customer past their credit limit. */
export class CreditLimitError extends AppError {
  constructor(limit: string, balanceAfter: string, canOverride: boolean) {
    super(canOverride ? "creditLimitConfirm" : "creditLimitBlocked", { limit, balanceAfter });
    this.canOverride = canOverride;
  }
  readonly canOverride: boolean;
}

export class ValidationError extends AppError {
  constructor(code: string, params: ErrorParams = {}) {
    super(code, params);
  }
}
