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
