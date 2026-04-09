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
