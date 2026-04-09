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
