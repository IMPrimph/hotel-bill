# GST Bill Validator — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a mobile-first PWA that lets users photograph Indian restaurant bills, extracts data via GPT-4o vision, and validates GST calculations, service charges, and arithmetic with deterministic code.

**Architecture:** Next.js App Router with a single API route (`POST /api/validate`). Frontend captures photos and sends base64 images. Backend extracts structured data via OpenAI, runs 12 validation checks as pure functions, returns results. Protected by a shared PIN stored as env var.

**Tech Stack:** Next.js 14+, TypeScript, OpenAI SDK (`openai`), Vitest (testing), CSS (mobile-first)

**Spec:** `docs/superpowers/specs/2026-04-09-gst-bill-validator-design.md`

---

## Task 1: Project Scaffolding

**Files:**
- Create: `package.json`, `tsconfig.json`, `next.config.ts`, `.env.local`, `.gitignore`

- [ ] **Step 1: Initialize Next.js project**

```bash
cd /Users/primph/Documents/gst
npx create-next-app@latest . --typescript --app --tailwind=no --eslint=no --src-dir --import-alias="@/*" --use-npm
```

Select defaults. This creates the Next.js boilerplate with App Router and `src/` directory.

- [ ] **Step 2: Install dependencies**

```bash
npm install openai
npm install -D vitest @vitejs/plugin-react
```

- [ ] **Step 3: Create `.env.local`**

Create `/Users/primph/Documents/gst/.env.local`:

```
OPENAI_API_KEY=your-key-here
APP_PIN=1234
```

- [ ] **Step 4: Add vitest config**

Create `/Users/primph/Documents/gst/vitest.config.ts`:

```typescript
import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  test: {
    globals: true,
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
```

- [ ] **Step 5: Add test script to package.json**

Add to `scripts` in `package.json`:

```json
"test": "vitest run",
"test:watch": "vitest"
```

- [ ] **Step 6: Verify setup**

```bash
npm run build
```

Expected: Build succeeds with no errors.

- [ ] **Step 7: Commit**

```bash
git init
git add -A
git commit -m "chore: scaffold Next.js project with OpenAI and Vitest"
```

---

## Task 2: Types

**Files:**
- Create: `src/lib/types.ts`

- [ ] **Step 1: Create types file**

Create `/Users/primph/Documents/gst/src/lib/types.ts`:

```typescript
export interface BillItem {
  name: string;
  qty: number;
  price: number;
  amount: number;
}

export interface BillData {
  restaurant_name: string | null;
  gstin: string | null;
  fssai: string | null;
  bill_number: string | null;
  date: string | null;
  items: BillItem[];
  subtotal: number | null;
  discount: {
    label: string | null;
    amount: number;
  } | null;
  service_charge: {
    amount: number;
    percentage: number | null;
    marked_voluntary: boolean;
  } | null;
  cgst: {
    rate: number;
    amount: number;
  } | null;
  sgst: {
    rate: number;
    amount: number;
  } | null;
  total: number;
  payment_method: string | null;
  raw_notes: string | null;
}

export type CheckStatus = "pass" | "fail" | "warn" | "skip";

export interface CheckResult {
  id: string;
  label: string;
  status: CheckStatus;
  message: string;
  expected?: number;
  actual?: number;
}

export interface ValidationSummary {
  total_checks: number;
  passed: number;
  failed: number;
  warnings: number;
  skipped: number;
}

export interface ValidateRequest {
  images: string[];
}

export interface ValidateResponse {
  bill: BillData;
  checks: CheckResult[];
  summary: ValidationSummary;
}

export interface ValidateErrorResponse {
  error: "invalid_pin" | "extraction_failed" | "no_images";
}
```

- [ ] **Step 2: Verify it compiles**

```bash
npx tsc --noEmit src/lib/types.ts
```

Expected: No errors.

- [ ] **Step 3: Commit**

```bash
git add src/lib/types.ts
git commit -m "feat: add TypeScript types for bill data, checks, and API"
```

---

## Task 3: GST Rules & Constants

**Files:**
- Create: `src/lib/gst-rules.ts`
- Test: `src/lib/__tests__/gst-rules.test.ts`

- [ ] **Step 1: Write tests**

Create `/Users/primph/Documents/gst/src/lib/__tests__/gst-rules.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import {
  VALID_GST_RATES,
  GSTIN_REGEX,
  isValidGstinFormat,
  isValidFssai,
  isValidGstRate,
  TOLERANCE_PASS,
  TOLERANCE_WARN,
} from "../gst-rules";

describe("GST Rules", () => {
  describe("isValidGstRate", () => {
    it("accepts 2.5% CGST/SGST rate (5% total)", () => {
      expect(isValidGstRate(2.5)).toBe(true);
    });

    it("accepts 9% CGST/SGST rate (18% total)", () => {
      expect(isValidGstRate(9)).toBe(true);
    });

    it("rejects invalid rates", () => {
      expect(isValidGstRate(6)).toBe(false);
      expect(isValidGstRate(12)).toBe(false);
      expect(isValidGstRate(0)).toBe(false);
    });
  });

  describe("isValidGstinFormat", () => {
    it("accepts valid GSTIN", () => {
      expect(isValidGstinFormat("22AAAAA0000A1Z5")).toBe(true);
      expect(isValidGstinFormat("29ABCDE1234F1Z5")).toBe(true);
    });

    it("rejects invalid GSTIN", () => {
      expect(isValidGstinFormat("INVALID")).toBe(false);
      expect(isValidGstinFormat("12345678901234")).toBe(false);
      expect(isValidGstinFormat("")).toBe(false);
    });

    it("rejects GSTIN with invalid state code (00)", () => {
      expect(isValidGstinFormat("00AAAAA0000A1Z5")).toBe(false);
    });
  });

  describe("isValidFssai", () => {
    it("accepts valid 14-digit FSSAI number", () => {
      expect(isValidFssai("10012345678901")).toBe(true);
    });

    it("rejects invalid FSSAI numbers", () => {
      expect(isValidFssai("1234")).toBe(false);
      expect(isValidFssai("")).toBe(false);
      expect(isValidFssai("abcdefghijklmn")).toBe(false);
    });
  });

  describe("tolerance constants", () => {
    it("has correct tolerance values", () => {
      expect(TOLERANCE_PASS).toBe(1);
      expect(TOLERANCE_WARN).toBe(5);
    });
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
npm test -- src/lib/__tests__/gst-rules.test.ts
```

Expected: FAIL — module not found.

- [ ] **Step 3: Implement gst-rules.ts**

Create `/Users/primph/Documents/gst/src/lib/gst-rules.ts`:

```typescript
export const VALID_GST_RATES = [2.5, 9] as const;

export const TOLERANCE_PASS = 1;
export const TOLERANCE_WARN = 5;

export const GSTIN_REGEX =
  /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

export const FSSAI_REGEX = /^[0-9]{14}$/;

// Valid Indian state codes for GSTIN (01-38)
const VALID_STATE_CODES = new Set(
  Array.from({ length: 38 }, (_, i) =>
    String(i + 1).padStart(2, "0")
  )
);

export function isValidGstRate(rate: number): boolean {
  return VALID_GST_RATES.includes(rate as 2.5 | 9);
}

export function isValidGstinFormat(gstin: string): boolean {
  if (!GSTIN_REGEX.test(gstin)) return false;
  const stateCode = gstin.substring(0, 2);
  return VALID_STATE_CODES.has(stateCode);
}

export function isValidFssai(fssai: string): boolean {
  return FSSAI_REGEX.test(fssai);
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npm test -- src/lib/__tests__/gst-rules.test.ts
```

Expected: All tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/gst-rules.ts src/lib/__tests__/gst-rules.test.ts
git commit -m "feat: add GST rules, GSTIN/FSSAI validation, tolerance constants"
```

---

## Task 4: Validation Engine

**Files:**
- Create: `src/lib/validator.ts`
- Test: `src/lib/__tests__/validator.test.ts`

This is the core of the app. All 12 checks as pure functions.

- [ ] **Step 1: Write tests for all 12 checks**

Create `/Users/primph/Documents/gst/src/lib/__tests__/validator.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import { validateBill } from "../validator";
import type { BillData, CheckResult } from "../types";

function findCheck(results: CheckResult[], id: string): CheckResult {
  const check = results.find((r) => r.id === id);
  if (!check) throw new Error(`Check ${id} not found`);
  return check;
}

const validBill: BillData = {
  restaurant_name: "Test Restaurant",
  gstin: "29ABCDE1234F1Z5",
  fssai: "10012345678901",
  bill_number: "001",
  date: "2026-04-09",
  items: [
    { name: "Naan", qty: 2, price: 60, amount: 120 },
    { name: "Paneer", qty: 1, price: 350, amount: 350 },
  ],
  subtotal: 470,
  discount: null,
  service_charge: null,
  cgst: { rate: 2.5, amount: 11.75 },
  sgst: { rate: 2.5, amount: 11.75 },
  total: 493.5,
  payment_method: "cash",
  raw_notes: null,
};

describe("validateBill", () => {
  it("all checks pass for a valid bill", () => {
    const results = validateBill(validBill);
    const nonSkipped = results.filter((r) => r.status !== "skip");
    nonSkipped.forEach((r) => {
      expect(r.status, `${r.id}: ${r.message}`).toBe("pass");
    });
  });

  describe("item_arithmetic", () => {
    it("fails when qty * price !== amount", () => {
      const bill: BillData = {
        ...validBill,
        items: [{ name: "Naan", qty: 2, price: 60, amount: 130 }],
        subtotal: 130,
        cgst: { rate: 2.5, amount: 3.25 },
        sgst: { rate: 2.5, amount: 3.25 },
        total: 136.5,
      };
      const results = validateBill(bill);
      const check = findCheck(results, "item_arithmetic");
      expect(check.status).toBe("fail");
    });
  });

  describe("subtotal", () => {
    it("fails when items don't sum to subtotal", () => {
      const bill: BillData = {
        ...validBill,
        subtotal: 500,
      };
      const results = validateBill(bill);
      const check = findCheck(results, "subtotal");
      expect(check.status).toBe("fail");
    });

    it("skips when subtotal is null", () => {
      const bill: BillData = { ...validBill, subtotal: null };
      const results = validateBill(bill);
      const check = findCheck(results, "subtotal");
      expect(check.status).toBe("skip");
    });
  });

  describe("discount", () => {
    it("skips when no discount", () => {
      const results = validateBill(validBill);
      const check = findCheck(results, "discount");
      expect(check.status).toBe("skip");
    });

    it("passes when stated percentage matches discount amount", () => {
      const bill: BillData = {
        ...validBill,
        discount: { label: "10% off", amount: 47 },
        cgst: { rate: 2.5, amount: 10.575 },
        sgst: { rate: 2.5, amount: 10.575 },
        total: 444.15,
      };
      const results = validateBill(bill);
      const check = findCheck(results, "discount");
      expect(check.status).toBe("pass");
    });

    it("fails when stated percentage does not match discount amount", () => {
      const bill: BillData = {
        ...validBill,
        discount: { label: "10% off", amount: 100 },
        cgst: { rate: 2.5, amount: 9.25 },
        sgst: { rate: 2.5, amount: 9.25 },
        total: 388.5,
      };
      const results = validateBill(bill);
      const check = findCheck(results, "discount");
      expect(check.status).toBe("fail");
    });

    it("passes when discount has no percentage label", () => {
      const bill: BillData = {
        ...validBill,
        discount: { label: "Manager Special", amount: 50 },
        cgst: { rate: 2.5, amount: 10.5 },
        sgst: { rate: 2.5, amount: 10.5 },
        total: 441,
      };
      const results = validateBill(bill);
      const check = findCheck(results, "discount");
      expect(check.status).toBe("pass");
    });

    it("warns when discount exceeds subtotal", () => {
      const bill: BillData = {
        ...validBill,
        discount: { label: null, amount: 500 },
        cgst: null,
        sgst: null,
        total: 0,
      };
      const results = validateBill(bill);
      const check = findCheck(results, "discount");
      expect(check.status).toBe("warn");
    });
  });

  describe("gst_rate", () => {
    it("passes for 2.5% rate", () => {
      const results = validateBill(validBill);
      const check = findCheck(results, "gst_rate");
      expect(check.status).toBe("pass");
    });

    it("warns for unusual rate", () => {
      const bill: BillData = {
        ...validBill,
        cgst: { rate: 6, amount: 28.2 },
        sgst: { rate: 6, amount: 28.2 },
        total: 526.4,
      };
      const results = validateBill(bill);
      const check = findCheck(results, "gst_rate");
      expect(check.status).toBe("warn");
    });

    it("skips when no GST", () => {
      const bill: BillData = {
        ...validBill,
        cgst: null,
        sgst: null,
        total: 470,
      };
      const results = validateBill(bill);
      const check = findCheck(results, "gst_rate");
      expect(check.status).toBe("skip");
    });
  });

  describe("cgst_calc", () => {
    it("fails when CGST amount is wrong", () => {
      const bill: BillData = {
        ...validBill,
        cgst: { rate: 2.5, amount: 20 },
      };
      const results = validateBill(bill);
      const check = findCheck(results, "cgst_calc");
      expect(check.status).toBe("fail");
    });
  });

  describe("sgst_calc", () => {
    it("fails when SGST amount is wrong", () => {
      const bill: BillData = {
        ...validBill,
        sgst: { rate: 2.5, amount: 20 },
      };
      const results = validateBill(bill);
      const check = findCheck(results, "sgst_calc");
      expect(check.status).toBe("fail");
    });
  });

  describe("cgst_sgst_equal", () => {
    it("fails when CGST and SGST amounts differ", () => {
      const bill: BillData = {
        ...validBill,
        cgst: { rate: 2.5, amount: 11.75 },
        sgst: { rate: 2.5, amount: 15 },
      };
      const results = validateBill(bill);
      const check = findCheck(results, "cgst_sgst_equal");
      expect(check.status).toBe("fail");
    });

    it("fails when CGST and SGST rates differ", () => {
      const bill: BillData = {
        ...validBill,
        cgst: { rate: 2.5, amount: 11.75 },
        sgst: { rate: 9, amount: 11.75 },
      };
      const results = validateBill(bill);
      const check = findCheck(results, "cgst_sgst_equal");
      expect(check.status).toBe("fail");
    });
  });

  describe("grand_total", () => {
    it("fails when total is wrong", () => {
      const bill: BillData = {
        ...validBill,
        total: 600,
      };
      const results = validateBill(bill);
      const check = findCheck(results, "grand_total");
      expect(check.status).toBe("fail");
    });

    it("passes within 1 rupee tolerance", () => {
      const bill: BillData = {
        ...validBill,
        total: 494,
      };
      const results = validateBill(bill);
      const check = findCheck(results, "grand_total");
      expect(check.status).toBe("pass");
    });

    it("warns within 1-5 rupee tolerance", () => {
      const bill: BillData = {
        ...validBill,
        total: 497,
      };
      const results = validateBill(bill);
      const check = findCheck(results, "grand_total");
      expect(check.status).toBe("warn");
    });
  });

  describe("service_charge_voluntary", () => {
    it("warns when service charge not marked voluntary", () => {
      const bill: BillData = {
        ...validBill,
        service_charge: {
          amount: 47,
          percentage: 10,
          marked_voluntary: false,
        },
        total: 540.5,
      };
      const results = validateBill(bill);
      const check = findCheck(results, "service_charge_voluntary");
      expect(check.status).toBe("warn");
    });

    it("passes when service charge marked voluntary", () => {
      const bill: BillData = {
        ...validBill,
        service_charge: {
          amount: 47,
          percentage: 10,
          marked_voluntary: true,
        },
        total: 540.5,
      };
      const results = validateBill(bill);
      const check = findCheck(results, "service_charge_voluntary");
      expect(check.status).toBe("pass");
    });

    it("skips when no service charge", () => {
      const results = validateBill(validBill);
      const check = findCheck(results, "service_charge_voluntary");
      expect(check.status).toBe("skip");
    });
  });

  describe("gst_on_service_charge", () => {
    it("warns when GST seems calculated on subtotal + service charge", () => {
      const subtotal = 470;
      const sc = 47;
      const baseWithSc = subtotal + sc;
      const bill: BillData = {
        ...validBill,
        service_charge: {
          amount: sc,
          percentage: 10,
          marked_voluntary: true,
        },
        cgst: { rate: 2.5, amount: baseWithSc * 0.025 },
        sgst: { rate: 2.5, amount: baseWithSc * 0.025 },
        total: subtotal + sc + baseWithSc * 0.05,
      };
      const results = validateBill(bill);
      const check = findCheck(results, "gst_on_service_charge");
      expect(check.status).toBe("warn");
    });
  });

  describe("gstin_format", () => {
    it("passes for valid GSTIN", () => {
      const results = validateBill(validBill);
      const check = findCheck(results, "gstin_format");
      expect(check.status).toBe("pass");
    });

    it("fails for invalid GSTIN", () => {
      const bill: BillData = { ...validBill, gstin: "INVALID123" };
      const results = validateBill(bill);
      const check = findCheck(results, "gstin_format");
      expect(check.status).toBe("fail");
    });

    it("warns when GSTIN absent", () => {
      const bill: BillData = { ...validBill, gstin: null };
      const results = validateBill(bill);
      const check = findCheck(results, "gstin_format");
      expect(check.status).toBe("warn");
    });
  });

  describe("fssai_presence", () => {
    it("passes when FSSAI present and valid", () => {
      const results = validateBill(validBill);
      const check = findCheck(results, "fssai_presence");
      expect(check.status).toBe("pass");
    });

    it("warns when FSSAI absent", () => {
      const bill: BillData = { ...validBill, fssai: null };
      const results = validateBill(bill);
      const check = findCheck(results, "fssai_presence");
      expect(check.status).toBe("warn");
    });

    it("fails when FSSAI present but invalid format", () => {
      const bill: BillData = { ...validBill, fssai: "12345" };
      const results = validateBill(bill);
      const check = findCheck(results, "fssai_presence");
      expect(check.status).toBe("fail");
    });
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
npm test -- src/lib/__tests__/validator.test.ts
```

Expected: FAIL — module not found.

- [ ] **Step 3: Implement validator.ts**

Create `/Users/primph/Documents/gst/src/lib/validator.ts`:

```typescript
import type { BillData, CheckResult } from "./types";
import {
  isValidGstRate,
  isValidGstinFormat,
  isValidFssai,
  TOLERANCE_PASS,
  TOLERANCE_WARN,
} from "./gst-rules";

function toleranceStatus(
  expected: number,
  actual: number
): "pass" | "warn" | "fail" {
  const diff = Math.abs(expected - actual);
  if (diff <= TOLERANCE_PASS) return "pass";
  if (diff <= TOLERANCE_WARN) return "warn";
  return "fail";
}

function checkItemArithmetic(bill: BillData): CheckResult {
  const errors: string[] = [];
  for (const item of bill.items) {
    const expected = item.qty * item.price;
    const diff = Math.abs(expected - item.amount);
    if (diff > TOLERANCE_PASS) {
      errors.push(
        `${item.name}: ${item.qty} x ${item.price} = ${expected}, billed ${item.amount}`
      );
    }
  }
  if (errors.length === 0) {
    return {
      id: "item_arithmetic",
      label: "Item arithmetic",
      status: "pass",
      message: "All item calculations are correct",
    };
  }
  return {
    id: "item_arithmetic",
    label: "Item arithmetic",
    status: "fail",
    message: errors.join("; "),
  };
}

function checkSubtotal(bill: BillData): CheckResult {
  if (bill.subtotal === null) {
    return {
      id: "subtotal",
      label: "Subtotal correctness",
      status: "skip",
      message: "Subtotal not on bill",
    };
  }
  const computed = bill.items.reduce((sum, item) => sum + item.amount, 0);
  const status = toleranceStatus(computed, bill.subtotal);
  return {
    id: "subtotal",
    label: "Subtotal correctness",
    status,
    message:
      status === "pass"
        ? "Subtotal matches item totals"
        : `Items sum to ${computed}, bill shows ${bill.subtotal}`,
    expected: computed,
    actual: bill.subtotal,
  };
}

function getTaxableAmount(bill: BillData): number {
  const subtotal =
    bill.subtotal ?? bill.items.reduce((sum, item) => sum + item.amount, 0);
  return subtotal - (bill.discount?.amount ?? 0);
}

function extractPercentage(label: string | null): number | null {
  if (!label) return null;
  const match = label.match(/(\d+(?:\.\d+)?)\s*%/);
  return match ? parseFloat(match[1]) : null;
}

function checkDiscount(bill: BillData): CheckResult {
  if (!bill.discount) {
    return {
      id: "discount",
      label: "Discount calculation",
      status: "skip",
      message: "No discount on bill",
    };
  }
  const subtotal =
    bill.subtotal ?? bill.items.reduce((sum, item) => sum + item.amount, 0);

  // Check if discount exceeds subtotal
  if (bill.discount.amount > subtotal) {
    return {
      id: "discount",
      label: "Discount calculation",
      status: "warn",
      message: `Discount (₹${bill.discount.amount}) exceeds subtotal (₹${subtotal})`,
      expected: subtotal,
      actual: bill.discount.amount,
    };
  }

  // If label contains a percentage, verify the math
  const pct = extractPercentage(bill.discount.label);
  if (pct !== null) {
    const expectedAmount = subtotal * (pct / 100);
    const status = toleranceStatus(expectedAmount, bill.discount.amount);
    return {
      id: "discount",
      label: "Discount calculation",
      status,
      message:
        status === "pass"
          ? `Discount ${pct}% applied correctly`
          : `${pct}% of ₹${subtotal} = ₹${expectedAmount.toFixed(2)}, but bill shows ₹${bill.discount.amount}`,
      expected: expectedAmount,
      actual: bill.discount.amount,
    };
  }

  // No percentage to verify — just confirm discount is reasonable
  return {
    id: "discount",
    label: "Discount calculation",
    status: "pass",
    message: `Discount of ₹${bill.discount.amount} applied`,
  };
}

function checkGstRate(bill: BillData): CheckResult {
  if (!bill.cgst && !bill.sgst) {
    return {
      id: "gst_rate",
      label: "GST rate validity",
      status: "skip",
      message: "No GST on bill",
    };
  }
  const rates = [bill.cgst?.rate, bill.sgst?.rate].filter(
    (r): r is number => r !== undefined
  );
  const allValid = rates.every(isValidGstRate);
  return {
    id: "gst_rate",
    label: "GST rate validity",
    status: allValid ? "pass" : "warn",
    message: allValid
      ? `GST rate ${rates[0]}% is a standard rate`
      : `Unusual GST rate: ${rates.join("%, ")}% — expected 2.5% or 9%`,
  };
}

function checkCgstCalc(bill: BillData): CheckResult {
  if (!bill.cgst) {
    return {
      id: "cgst_calc",
      label: "CGST calculation",
      status: "skip",
      message: "No CGST on bill",
    };
  }
  const taxable = getTaxableAmount(bill);
  const expected = taxable * (bill.cgst.rate / 100);
  const status = toleranceStatus(expected, bill.cgst.amount);
  return {
    id: "cgst_calc",
    label: "CGST calculation",
    status,
    message:
      status === "pass"
        ? "CGST calculated correctly"
        : `CGST should be ${expected.toFixed(2)}, bill shows ${bill.cgst.amount}`,
    expected,
    actual: bill.cgst.amount,
  };
}

function checkSgstCalc(bill: BillData): CheckResult {
  if (!bill.sgst) {
    return {
      id: "sgst_calc",
      label: "SGST calculation",
      status: "skip",
      message: "No SGST on bill",
    };
  }
  const taxable = getTaxableAmount(bill);
  const expected = taxable * (bill.sgst.rate / 100);
  const status = toleranceStatus(expected, bill.sgst.amount);
  return {
    id: "sgst_calc",
    label: "SGST calculation",
    status,
    message:
      status === "pass"
        ? "SGST calculated correctly"
        : `SGST should be ${expected.toFixed(2)}, bill shows ${bill.sgst.amount}`,
    expected,
    actual: bill.sgst.amount,
  };
}

function checkCgstSgstEqual(bill: BillData): CheckResult {
  if (!bill.cgst || !bill.sgst) {
    return {
      id: "cgst_sgst_equal",
      label: "CGST = SGST",
      status: "skip",
      message: "CGST or SGST missing",
    };
  }
  const amountEqual =
    Math.abs(bill.cgst.amount - bill.sgst.amount) <= TOLERANCE_PASS;
  const rateEqual = bill.cgst.rate === bill.sgst.rate;
  if (amountEqual && rateEqual) {
    return {
      id: "cgst_sgst_equal",
      label: "CGST = SGST",
      status: "pass",
      message: "CGST and SGST match",
    };
  }
  return {
    id: "cgst_sgst_equal",
    label: "CGST = SGST",
    status: "fail",
    message: `CGST (${bill.cgst.rate}%: ₹${bill.cgst.amount}) ≠ SGST (${bill.sgst.rate}%: ₹${bill.sgst.amount})`,
  };
}

function checkGrandTotal(bill: BillData): CheckResult {
  const taxable = getTaxableAmount(bill);
  const cgst = bill.cgst?.amount ?? 0;
  const sgst = bill.sgst?.amount ?? 0;
  const sc = bill.service_charge?.amount ?? 0;
  const expected = taxable + cgst + sgst + sc;
  const status = toleranceStatus(expected, bill.total);
  return {
    id: "grand_total",
    label: "Grand total",
    status,
    message:
      status === "pass"
        ? "Grand total is correct"
        : `Expected ₹${expected.toFixed(2)}, bill shows ₹${bill.total}`,
    expected,
    actual: bill.total,
  };
}

function checkServiceChargeVoluntary(bill: BillData): CheckResult {
  if (!bill.service_charge) {
    return {
      id: "service_charge_voluntary",
      label: "Service charge voluntary",
      status: "skip",
      message: "No service charge on bill",
    };
  }
  if (bill.service_charge.marked_voluntary) {
    return {
      id: "service_charge_voluntary",
      label: "Service charge voluntary",
      status: "pass",
      message: "Service charge marked as voluntary",
    };
  }
  return {
    id: "service_charge_voluntary",
    label: "Service charge voluntary",
    status: "warn",
    message:
      "Service charge not marked voluntary — legally it must be optional (CCPA 2022)",
  };
}

function checkGstOnServiceCharge(bill: BillData): CheckResult {
  if (!bill.service_charge || (!bill.cgst && !bill.sgst)) {
    return {
      id: "gst_on_service_charge",
      label: "GST on service charge",
      status: "skip",
      message: "No service charge or no GST to compare",
    };
  }
  const taxable = getTaxableAmount(bill);
  const taxableWithSc = taxable + bill.service_charge.amount;
  const rate = bill.cgst?.rate ?? bill.sgst?.rate ?? 0;

  const expectedOnTaxable = taxable * (rate / 100);
  const expectedOnTaxableWithSc = taxableWithSc * (rate / 100);

  const actualCgst = bill.cgst?.amount ?? 0;

  const diffWithoutSc = Math.abs(expectedOnTaxable - actualCgst);
  const diffWithSc = Math.abs(expectedOnTaxableWithSc - actualCgst);

  if (diffWithSc < diffWithoutSc && diffWithSc <= TOLERANCE_PASS) {
    return {
      id: "gst_on_service_charge",
      label: "GST on service charge",
      status: "warn",
      message:
        "GST appears to be calculated on subtotal + service charge — GST should only apply to food items",
    };
  }

  return {
    id: "gst_on_service_charge",
    label: "GST on service charge",
    status: "pass",
    message: "GST is not being charged on service charge",
  };
}

function checkGstinFormat(bill: BillData): CheckResult {
  if (!bill.gstin) {
    return {
      id: "gstin_format",
      label: "GSTIN validity",
      status: "warn",
      message: "No GSTIN on bill — restaurant may not be GST registered",
    };
  }
  if (isValidGstinFormat(bill.gstin)) {
    return {
      id: "gstin_format",
      label: "GSTIN validity",
      status: "pass",
      message: `GSTIN ${bill.gstin} has valid format`,
    };
  }
  return {
    id: "gstin_format",
    label: "GSTIN validity",
    status: "fail",
    message: `GSTIN "${bill.gstin}" has invalid format`,
  };
}

function checkFssaiPresence(bill: BillData): CheckResult {
  if (!bill.fssai) {
    return {
      id: "fssai_presence",
      label: "FSSAI presence",
      status: "warn",
      message: "No FSSAI license number on bill — mandatory since Oct 2021",
    };
  }
  if (isValidFssai(bill.fssai)) {
    return {
      id: "fssai_presence",
      label: "FSSAI presence",
      status: "pass",
      message: "FSSAI license number present",
    };
  }
  return {
    id: "fssai_presence",
    label: "FSSAI presence",
    status: "fail",
    message: `FSSAI number "${bill.fssai}" is not a valid 14-digit number`,
  };
}

export function validateBill(bill: BillData): CheckResult[] {
  return [
    checkItemArithmetic(bill),
    checkSubtotal(bill),
    checkDiscount(bill),
    checkGstRate(bill),
    checkCgstCalc(bill),
    checkSgstCalc(bill),
    checkCgstSgstEqual(bill),
    checkGrandTotal(bill),
    checkServiceChargeVoluntary(bill),
    checkGstOnServiceCharge(bill),
    checkGstinFormat(bill),
    checkFssaiPresence(bill),
  ];
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npm test -- src/lib/__tests__/validator.test.ts
```

Expected: All tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/validator.ts src/lib/__tests__/validator.test.ts
git commit -m "feat: implement validation engine with 12 checks and tests"
```

---

## Task 5: Bill Extractor (OpenAI GPT-4o)

**Files:**
- Create: `src/lib/extractor.ts`

- [ ] **Step 1: Implement extractor**

Create `/Users/primph/Documents/gst/src/lib/extractor.ts`:

```typescript
import OpenAI from "openai";
import type { BillData } from "./types";

const EXTRACTION_PROMPT = `You are a restaurant bill data extractor. You will receive one or more photos of the same Indian restaurant bill (different sections).

Extract ALL data into this exact JSON structure. Do NOT validate or correct any values — extract exactly what is printed on the bill.

{
  "restaurant_name": "string or null",
  "gstin": "string or null",
  "fssai": "string or null",
  "bill_number": "string or null",
  "date": "string or null",
  "items": [
    {
      "name": "string",
      "qty": number,
      "price": number,
      "amount": number
    }
  ],
  "subtotal": number or null,
  "discount": {
    "label": "string or null",
    "amount": number
  } or null,
  "service_charge": {
    "amount": number,
    "percentage": number or null,
    "marked_voluntary": boolean
  } or null,
  "cgst": {
    "rate": number,
    "amount": number
  } or null,
  "sgst": {
    "rate": number,
    "amount": number
  } or null,
  "total": number,
  "payment_method": "string or null",
  "raw_notes": "string or null"
}

Rules:
- If a field is not visible on the bill, use null
- For items where qty is not shown, assume 1
- "marked_voluntary" is true only if the bill explicitly says "voluntary" next to service charge
- Extract numbers exactly as printed, do not round
- If multiple photos overlap, deduplicate items
- Return ONLY valid JSON, no markdown, no explanation`;

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

export async function extractBillData(
  base64Images: string[]
): Promise<BillData> {
  const imageMessages: OpenAI.Chat.Completions.ChatCompletionContentPart[] =
    base64Images.map((img) => ({
      type: "image_url" as const,
      image_url: {
        url: img.startsWith("data:") ? img : `data:image/jpeg;base64,${img}`,
        detail: "high" as const,
      },
    }));

  const response = await openai.chat.completions.create({
    model: "gpt-4o",
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: EXTRACTION_PROMPT },
          ...imageMessages,
        ],
      },
    ],
    max_tokens: 2000,
    temperature: 0,
  });

  const content = response.choices[0]?.message?.content;
  if (!content) {
    throw new Error("No response from GPT-4o");
  }

  // Strip markdown code fences if present
  const cleaned = content
    .replace(/^```(?:json)?\s*\n?/i, "")
    .replace(/\n?```\s*$/i, "")
    .trim();

  const parsed = JSON.parse(cleaned) as BillData;
  return parsed;
}
```

- [ ] **Step 2: Verify it compiles**

```bash
npx tsc --noEmit src/lib/extractor.ts
```

Expected: No errors (may show warnings about env var, that's fine).

- [ ] **Step 3: Commit**

```bash
git add src/lib/extractor.ts
git commit -m "feat: add GPT-4o vision bill extractor"
```

---

## Task 6: API Route

**Files:**
- Create: `src/app/api/validate/route.ts`

- [ ] **Step 1: Implement API route**

Create `/Users/primph/Documents/gst/src/app/api/validate/route.ts`:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { extractBillData } from "@/lib/extractor";
import { validateBill } from "@/lib/validator";
import type { ValidateResponse, ValidateErrorResponse } from "@/lib/types";

export async function POST(request: NextRequest) {
  // Verify PIN
  const pin = request.headers.get("x-app-pin");
  if (pin !== process.env.APP_PIN) {
    return NextResponse.json(
      { error: "invalid_pin" } satisfies ValidateErrorResponse,
      { status: 401 }
    );
  }

  const body = await request.json();
  const images: string[] = body.images;

  if (!images || images.length === 0) {
    return NextResponse.json(
      { error: "no_images" } satisfies ValidateErrorResponse,
      { status: 400 }
    );
  }

  if (images.length > 5) {
    return NextResponse.json(
      { error: "no_images" } satisfies ValidateErrorResponse,
      { status: 400 }
    );
  }

  try {
    const bill = await extractBillData(images);
    const checks = validateBill(bill);
    const summary = {
      total_checks: checks.length,
      passed: checks.filter((c) => c.status === "pass").length,
      failed: checks.filter((c) => c.status === "fail").length,
      warnings: checks.filter((c) => c.status === "warn").length,
      skipped: checks.filter((c) => c.status === "skip").length,
    };

    return NextResponse.json({
      bill,
      checks,
      summary,
    } satisfies ValidateResponse);
  } catch (error) {
    console.error("Extraction failed:", error);
    return NextResponse.json(
      { error: "extraction_failed" } satisfies ValidateErrorResponse,
      { status: 500 }
    );
  }
}
```

- [ ] **Step 2: Verify it compiles**

```bash
npm run build
```

Expected: Build succeeds.

- [ ] **Step 3: Commit**

```bash
git add src/app/api/validate/route.ts
git commit -m "feat: add POST /api/validate route with PIN auth"
```

---

## Task 7: PinEntry Component

**Files:**
- Create: `src/components/PinEntry.tsx`

- [ ] **Step 1: Implement PinEntry**

Create `/Users/primph/Documents/gst/src/components/PinEntry.tsx`:

```tsx
"use client";

import { useState } from "react";

interface PinEntryProps {
  onSuccess: () => void;
}

export default function PinEntry({ onSuccess }: PinEntryProps) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const res = await fetch("/api/validate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-app-pin": pin,
        },
        body: JSON.stringify({ images: [] }),
      });

      if (res.status === 401) {
        setError("Wrong PIN");
        setLoading(false);
        return;
      }

      // Status 400 (no_images) means PIN was correct
      if (res.status === 400 || res.ok) {
        sessionStorage.setItem("app_pin", pin);
        onSuccess();
        return;
      }

      setError("Something went wrong");
      setLoading(false);
    } catch {
      setError("Something went wrong");
      setLoading(false);
    }
  }

  return (
    <div className="pin-container">
      <h1>Bill Checker</h1>
      <p>Enter PIN to continue</p>
      <form onSubmit={handleSubmit}>
        <input
          type="password"
          inputMode="numeric"
          pattern="[0-9]*"
          value={pin}
          onChange={(e) => setPin(e.target.value)}
          placeholder="Enter PIN"
          autoFocus
          className="pin-input"
        />
        {error && <p className="error">{error}</p>}
        <button type="submit" disabled={loading || !pin} className="btn">
          {loading ? "Checking..." : "Enter"}
        </button>
      </form>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/components/PinEntry.tsx
git commit -m "feat: add PIN entry component"
```

---

## Task 8: BillScanner Component

**Files:**
- Create: `src/components/BillScanner.tsx`

- [ ] **Step 1: Implement BillScanner**

Create `/Users/primph/Documents/gst/src/components/BillScanner.tsx`:

```tsx
"use client";

import { useState, useRef } from "react";
import type { ValidateResponse } from "@/lib/types";

interface BillScannerProps {
  onResult: (result: ValidateResponse) => void;
}

const MAX_IMAGES = 5;

export default function BillScanner({ onResult }: BillScannerProps) {
  const [images, setImages] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (!files) return;

    const remaining = MAX_IMAGES - images.length;
    const toProcess = Array.from(files).slice(0, remaining);

    toProcess.forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        const base64 = reader.result as string;
        setImages((prev) => {
          if (prev.length >= MAX_IMAGES) return prev;
          return [...prev, base64];
        });
      };
      reader.readAsDataURL(file);
    });

    // Reset input so the same file can be selected again
    e.target.value = "";
  }

  function removeImage(index: number) {
    setImages((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleValidate() {
    if (images.length === 0) return;

    setLoading(true);
    setError("");

    const pin = sessionStorage.getItem("app_pin") ?? "";

    try {
      const res = await fetch("/api/validate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-app-pin": pin,
        },
        body: JSON.stringify({ images }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Validation failed");
      }

      const result: ValidateResponse = await res.json();
      onResult(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="scanner-container">
      <h1>Scan Bill</h1>
      <p>Take photos of your restaurant bill</p>

      <div className="image-grid">
        {images.map((img, i) => (
          <div key={i} className="image-thumb">
            <img src={img} alt={`Bill section ${i + 1}`} />
            <button
              onClick={() => removeImage(i)}
              className="remove-btn"
              aria-label="Remove image"
            >
              &times;
            </button>
          </div>
        ))}
      </div>

      {images.length < MAX_IMAGES && (
        <div className="upload-actions">
          <button
            onClick={() => fileInputRef.current?.click()}
            className="btn btn-secondary"
          >
            {images.length === 0 ? "Add Photo" : "Add Another"}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            multiple
            onChange={handleFileChange}
            className="hidden"
          />
        </div>
      )}

      <p className="image-count">
        {images.length} / {MAX_IMAGES} photos
      </p>

      {error && <p className="error">{error}</p>}

      <button
        onClick={handleValidate}
        disabled={images.length === 0 || loading}
        className="btn btn-primary"
      >
        {loading ? "Analyzing..." : "Validate Bill"}
      </button>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add src/components/BillScanner.tsx
git commit -m "feat: add bill scanner component with multi-photo upload"
```

---

## Task 9: ResultsView & CheckItem Components

**Files:**
- Create: `src/components/CheckItem.tsx`
- Create: `src/components/ResultsView.tsx`

- [ ] **Step 1: Implement CheckItem**

Create `/Users/primph/Documents/gst/src/components/CheckItem.tsx`:

```tsx
import type { CheckResult } from "@/lib/types";

const STATUS_ICONS: Record<string, string> = {
  pass: "\u2705",
  fail: "\u274C",
  warn: "\u26A0\uFE0F",
  skip: "\u23ED\uFE0F",
};

const STATUS_CLASS: Record<string, string> = {
  pass: "check-pass",
  fail: "check-fail",
  warn: "check-warn",
  skip: "check-skip",
};

interface CheckItemProps {
  check: CheckResult;
}

export default function CheckItem({ check }: CheckItemProps) {
  return (
    <div className={`check-item ${STATUS_CLASS[check.status]}`}>
      <span className="check-icon">{STATUS_ICONS[check.status]}</span>
      <div className="check-content">
        <span className="check-label">{check.label}</span>
        <span className="check-message">{check.message}</span>
        {check.expected !== undefined && check.actual !== undefined && (
          <span className="check-detail">
            Expected: &#8377;{check.expected.toFixed(2)} | Actual: &#8377;
            {check.actual.toFixed(2)}
          </span>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Implement ResultsView**

Create `/Users/primph/Documents/gst/src/components/ResultsView.tsx`:

```tsx
import type { ValidateResponse } from "@/lib/types";
import CheckItem from "./CheckItem";

interface ResultsViewProps {
  result: ValidateResponse;
  onReset: () => void;
}

export default function ResultsView({ result, onReset }: ResultsViewProps) {
  const { bill, checks, summary } = result;

  const overallStatus =
    summary.failed > 0 ? "fail" : summary.warnings > 0 ? "warn" : "pass";

  return (
    <div className="results-container">
      <div className={`results-header results-${overallStatus}`}>
        <h1>
          {overallStatus === "pass"
            ? "Bill Looks Good"
            : overallStatus === "warn"
              ? "Some Concerns"
              : "Issues Found"}
        </h1>
        <div className="summary-stats">
          <span className="stat stat-pass">{summary.passed} passed</span>
          {summary.failed > 0 && (
            <span className="stat stat-fail">{summary.failed} failed</span>
          )}
          {summary.warnings > 0 && (
            <span className="stat stat-warn">{summary.warnings} warnings</span>
          )}
          {summary.skipped > 0 && (
            <span className="stat stat-skip">{summary.skipped} skipped</span>
          )}
        </div>
      </div>

      {bill.restaurant_name && (
        <div className="bill-info">
          <h2>{bill.restaurant_name}</h2>
          {bill.date && <p>{bill.date}</p>}
          {bill.bill_number && <p>Bill #{bill.bill_number}</p>}
        </div>
      )}

      <div className="bill-items">
        <h3>Items</h3>
        <table>
          <thead>
            <tr>
              <th>Item</th>
              <th>Qty</th>
              <th>Price</th>
              <th>Amount</th>
            </tr>
          </thead>
          <tbody>
            {bill.items.map((item, i) => (
              <tr key={i}>
                <td>{item.name}</td>
                <td>{item.qty}</td>
                <td>&#8377;{item.price}</td>
                <td>&#8377;{item.amount}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="bill-totals">
          {bill.subtotal !== null && <p>Subtotal: &#8377;{bill.subtotal}</p>}
          {bill.discount && (
            <p>
              Discount ({bill.discount.label}): -&#8377;{bill.discount.amount}
            </p>
          )}
          {bill.service_charge && (
            <p>
              Service Charge
              {bill.service_charge.percentage
                ? ` (${bill.service_charge.percentage}%)`
                : ""}
              : &#8377;{bill.service_charge.amount}
            </p>
          )}
          {bill.cgst && (
            <p>
              CGST ({bill.cgst.rate}%): &#8377;{bill.cgst.amount}
            </p>
          )}
          {bill.sgst && (
            <p>
              SGST ({bill.sgst.rate}%): &#8377;{bill.sgst.amount}
            </p>
          )}
          <p className="total">
            <strong>Total: &#8377;{bill.total}</strong>
          </p>
        </div>
      </div>

      <div className="checks-list">
        <h3>Validation Checks</h3>
        {checks.map((check) => (
          <CheckItem key={check.id} check={check} />
        ))}
      </div>

      {bill.raw_notes && (
        <div className="raw-notes">
          <h3>Additional Notes</h3>
          <p>{bill.raw_notes}</p>
        </div>
      )}

      <button onClick={onReset} className="btn btn-primary">
        Scan Another Bill
      </button>
    </div>
  );
}
```

- [ ] **Step 3: Commit**

```bash
git add src/components/CheckItem.tsx src/components/ResultsView.tsx
git commit -m "feat: add results view and check item components"
```

---

## Task 10: Main Page — Wire Everything Together

**Files:**
- Modify: `src/app/page.tsx`
- Modify: `src/app/layout.tsx`

- [ ] **Step 1: Implement main page**

Replace contents of `/Users/primph/Documents/gst/src/app/page.tsx`:

```tsx
"use client";

import { useState, useEffect } from "react";
import PinEntry from "@/components/PinEntry";
import BillScanner from "@/components/BillScanner";
import ResultsView from "@/components/ResultsView";
import type { ValidateResponse } from "@/lib/types";

type AppState = "pin" | "scan" | "results";

export default function Home() {
  const [state, setState] = useState<AppState>("pin");
  const [result, setResult] = useState<ValidateResponse | null>(null);

  useEffect(() => {
    const savedPin = sessionStorage.getItem("app_pin");
    if (savedPin) {
      setState("scan");
    }
  }, []);

  function handlePinSuccess() {
    setState("scan");
  }

  function handleResult(data: ValidateResponse) {
    setResult(data);
    setState("results");
  }

  function handleReset() {
    setResult(null);
    setState("scan");
  }

  return (
    <main>
      {state === "pin" && <PinEntry onSuccess={handlePinSuccess} />}
      {state === "scan" && <BillScanner onResult={handleResult} />}
      {state === "results" && result && (
        <ResultsView result={result} onReset={handleReset} />
      )}
    </main>
  );
}
```

- [ ] **Step 2: Update layout.tsx**

Replace contents of `/Users/primph/Documents/gst/src/app/layout.tsx`:

```tsx
import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Bill Checker",
  description: "Validate Indian restaurant bills instantly",
  manifest: "/manifest.json",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#1a1a2e",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
```

- [ ] **Step 3: Verify build**

```bash
npm run build
```

Expected: Build succeeds.

- [ ] **Step 4: Commit**

```bash
git add src/app/page.tsx src/app/layout.tsx
git commit -m "feat: wire up main page with PIN → scan → results flow"
```

---

## Task 11: Mobile-First Styling

**Files:**
- Modify: `src/app/globals.css`

- [ ] **Step 1: Write styles**

Replace contents of `/Users/primph/Documents/gst/src/app/globals.css`:

```css
* {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
}

:root {
  --bg: #0f0f1a;
  --surface: #1a1a2e;
  --border: #2a2a4a;
  --text: #e0e0e0;
  --text-muted: #888;
  --accent: #4f8cff;
  --pass: #22c55e;
  --fail: #ef4444;
  --warn: #f59e0b;
  --skip: #6b7280;
}

html, body {
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  background: var(--bg);
  color: var(--text);
  min-height: 100dvh;
  -webkit-font-smoothing: antialiased;
}

main {
  max-width: 480px;
  margin: 0 auto;
  padding: 24px 16px;
  min-height: 100dvh;
}

h1 {
  font-size: 1.5rem;
  font-weight: 700;
  margin-bottom: 8px;
}

h2 {
  font-size: 1.2rem;
  font-weight: 600;
  margin-bottom: 4px;
}

h3 {
  font-size: 0.75rem;
  font-weight: 600;
  margin-bottom: 12px;
  color: var(--text-muted);
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.hidden {
  display: none;
}

/* Buttons */
.btn {
  display: block;
  width: 100%;
  padding: 14px;
  border: none;
  border-radius: 12px;
  font-size: 1rem;
  font-weight: 600;
  cursor: pointer;
  transition: opacity 0.2s;
}

.btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.btn-primary {
  background: var(--accent);
  color: #fff;
}

.btn-secondary {
  background: var(--surface);
  color: var(--text);
  border: 1px solid var(--border);
}

/* PIN Entry */
.pin-container {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 80dvh;
  text-align: center;
  gap: 16px;
}

.pin-container p {
  color: var(--text-muted);
}

.pin-container form {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.pin-input {
  width: 100%;
  padding: 14px;
  text-align: center;
  font-size: 1.5rem;
  letter-spacing: 0.5em;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 12px;
  color: var(--text);
  outline: none;
}

.pin-input:focus {
  border-color: var(--accent);
}

.error {
  color: var(--fail);
  font-size: 0.875rem;
}

/* Scanner */
.scanner-container {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.scanner-container > p {
  color: var(--text-muted);
}

.image-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}

.image-thumb {
  position: relative;
  aspect-ratio: 3 / 4;
  border-radius: 8px;
  overflow: hidden;
  border: 1px solid var(--border);
}

.image-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.remove-btn {
  position: absolute;
  top: 4px;
  right: 4px;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  border: none;
  background: rgba(0, 0, 0, 0.7);
  color: #fff;
  font-size: 14px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
}

.upload-actions {
  display: flex;
  gap: 8px;
}

.image-count {
  text-align: center;
  color: var(--text-muted);
  font-size: 0.875rem;
}

/* Results */
.results-container {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.results-header {
  text-align: center;
  padding: 20px;
  border-radius: 16px;
}

.results-pass {
  background: rgba(34, 197, 94, 0.1);
  border: 1px solid rgba(34, 197, 94, 0.3);
}

.results-warn {
  background: rgba(245, 158, 11, 0.1);
  border: 1px solid rgba(245, 158, 11, 0.3);
}

.results-fail {
  background: rgba(239, 68, 68, 0.1);
  border: 1px solid rgba(239, 68, 68, 0.3);
}

.summary-stats {
  display: flex;
  justify-content: center;
  gap: 12px;
  margin-top: 8px;
  flex-wrap: wrap;
}

.stat {
  font-size: 0.875rem;
  padding: 4px 10px;
  border-radius: 20px;
}

.stat-pass { background: rgba(34, 197, 94, 0.15); color: var(--pass); }
.stat-fail { background: rgba(239, 68, 68, 0.15); color: var(--fail); }
.stat-warn { background: rgba(245, 158, 11, 0.15); color: var(--warn); }
.stat-skip { background: rgba(107, 114, 128, 0.15); color: var(--skip); }

.bill-info {
  padding: 16px;
  background: var(--surface);
  border-radius: 12px;
}

.bill-info p {
  color: var(--text-muted);
  font-size: 0.875rem;
}

/* Items table */
.bill-items {
  background: var(--surface);
  border-radius: 12px;
  padding: 16px;
}

table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.875rem;
}

th {
  text-align: left;
  padding: 8px 4px;
  border-bottom: 1px solid var(--border);
  color: var(--text-muted);
  font-weight: 500;
}

td {
  padding: 8px 4px;
  border-bottom: 1px solid var(--border);
}

th:nth-child(2), td:nth-child(2),
th:nth-child(3), td:nth-child(3),
th:nth-child(4), td:nth-child(4) {
  text-align: right;
}

.bill-totals {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--border);
  font-size: 0.875rem;
}

.bill-totals p {
  display: flex;
  justify-content: space-between;
  padding: 4px 0;
}

.bill-totals .total {
  font-size: 1rem;
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--border);
}

/* Check items */
.checks-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.check-item {
  display: flex;
  gap: 12px;
  padding: 12px;
  border-radius: 10px;
  background: var(--surface);
  align-items: flex-start;
}

.check-icon {
  font-size: 1.1rem;
  flex-shrink: 0;
  margin-top: 1px;
}

.check-content {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.check-label {
  font-weight: 600;
  font-size: 0.875rem;
}

.check-message {
  font-size: 0.8rem;
  color: var(--text-muted);
}

.check-detail {
  font-size: 0.75rem;
  color: var(--text-muted);
  font-family: monospace;
}

.check-fail { border-left: 3px solid var(--fail); }
.check-warn { border-left: 3px solid var(--warn); }
.check-pass { border-left: 3px solid var(--pass); }
.check-skip { border-left: 3px solid var(--skip); opacity: 0.6; }

.raw-notes {
  background: var(--surface);
  border-radius: 12px;
  padding: 16px;
}

.raw-notes p {
  color: var(--text-muted);
  font-size: 0.875rem;
}
```

- [ ] **Step 2: Verify build**

```bash
npm run build
```

Expected: Build succeeds.

- [ ] **Step 3: Commit**

```bash
git add src/app/globals.css
git commit -m "feat: add mobile-first dark theme styling"
```

---

## Task 12: PWA Setup

**Files:**
- Create: `public/manifest.json`
- Create: `public/icons/` (placeholder icons)

- [ ] **Step 1: Create manifest.json**

Create `/Users/primph/Documents/gst/public/manifest.json`:

```json
{
  "name": "Bill Checker",
  "short_name": "BillCheck",
  "description": "Validate Indian restaurant bills instantly",
  "start_url": "/",
  "display": "standalone",
  "background_color": "#0f0f1a",
  "theme_color": "#1a1a2e",
  "orientation": "portrait",
  "icons": [
    {
      "src": "/icons/icon-192.png",
      "sizes": "192x192",
      "type": "image/png"
    },
    {
      "src": "/icons/icon-512.png",
      "sizes": "512x512",
      "type": "image/png"
    }
  ]
}
```

- [ ] **Step 2: Create placeholder icons**

Generate simple placeholder icons (we can replace with real ones later):

```bash
mkdir -p public/icons
# Create simple SVG-based placeholder icons
npx --yes sharp-cli -i <(echo '<svg xmlns="http://www.w3.org/2000/svg" width="192" height="192"><rect width="192" height="192" rx="32" fill="#1a1a2e"/><text x="96" y="110" font-size="80" text-anchor="middle" fill="#4f8cff" font-family="sans-serif">&#8377;</text></svg>') -o public/icons/icon-192.png
npx --yes sharp-cli -i <(echo '<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><rect width="512" height="512" rx="80" fill="#1a1a2e"/><text x="256" y="300" font-size="220" text-anchor="middle" fill="#4f8cff" font-family="sans-serif">&#8377;</text></svg>') -o public/icons/icon-512.png
```

If sharp-cli fails, create the icons manually as SVGs and convert later — the manifest is the important part.

- [ ] **Step 3: Commit**

```bash
git add public/manifest.json public/icons/
git commit -m "feat: add PWA manifest and icons"
```

---

## Task 13: Final Integration Test

- [ ] **Step 1: Run all unit tests**

```bash
npm test
```

Expected: All tests PASS.

- [ ] **Step 2: Build the app**

```bash
npm run build
```

Expected: Build succeeds with no errors.

- [ ] **Step 3: Start dev server and manual smoke test**

```bash
npm run dev
```

Open `http://localhost:3000` on your phone (or browser dev tools mobile view):
1. PIN screen appears → enter PIN → redirects to scanner
2. Upload a bill photo → tap Validate → see results
3. Results show extracted data + all checks
4. "Scan Another" returns to scanner

- [ ] **Step 4: Final commit**

```bash
git add -A
git commit -m "chore: final integration — app ready for deployment"
```

---

## Dependency Graph

```
Task 1 (scaffold)
  ├── Task 2 (types)
  │     ├── Task 3 (gst-rules)
  │     │     └── Task 4 (validator) ← core logic
  │     ├── Task 5 (extractor)
  │     │     └── Task 6 (API route) ← depends on 4 + 5
  │     ├── Task 7 (PinEntry)
  │     ├── Task 8 (BillScanner)
  │     └── Task 9 (ResultsView + CheckItem)
  │           └── Task 10 (main page) ← wires 7 + 8 + 9
  ├── Task 11 (styling)
  └── Task 12 (PWA)
        └── Task 13 (integration test) ← depends on all
```

**Parallelizable:** After Task 2, tasks 3, 5, 7, 8, 9, 11, 12 can all run in parallel.
