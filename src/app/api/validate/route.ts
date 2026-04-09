import { NextRequest, NextResponse } from "next/server";
import { extractBillData } from "@/lib/extractor";
import { validateBill } from "@/lib/validator";
import type { ValidateResponse, ValidateErrorResponse } from "@/lib/types";

export const maxDuration = 60;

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
