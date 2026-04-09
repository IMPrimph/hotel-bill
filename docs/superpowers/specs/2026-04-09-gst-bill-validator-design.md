# GST Bill Validator — Design Spec

## Problem

Indian restaurant bills often contain errors or overcharges: wrong GST rates, incorrect arithmetic, mandatory service charges (illegal since CCPA 2022), GST calculated on service charge, or missing GSTIN/FSSAI numbers. Consumers rarely have time to manually verify a bill at the table. No consumer-facing tool exists for this.

## Solution

A mobile-first PWA that lets users photograph a restaurant bill, extracts structured data using GPT-4o vision, and runs deterministic validation checks to flag any issues.

## Target Users

Personal/family use. Shared via URL, protected by a single PIN.

## User Flow

1. Open app in mobile browser (or installed PWA)
2. Enter shared PIN (once per session, stored in `sessionStorage`)
3. Tap "Scan Bill" — capture photos via camera or upload from gallery (1-5 images)
4. Tap "Validate" — loading state while backend processes
5. View results screen showing:
   - Extracted bill summary (restaurant name, items, totals)
   - Each validation check with pass/fail/warn status and explanation
6. Tap "Scan Another" to start over

No history, no database, no user accounts — fully stateless.

## Architecture

```
Next.js App (App Router)
├── Frontend (React + PWA)
│   ├── PinEntry — session gate
│   ├── BillScanner — camera/upload, multi-photo
│   └── ResultsView — validation results display
│
├── API Route: POST /api/validate
│   ├── Verify PIN (from request header vs env var)
│   ├── Receive base64 images
│   ├── Call GPT-4o vision (extractor)
│   ├── Parse JSON response
│   ├── Run validation engine
│   └── Return results
│
└── Validation Engine (pure TypeScript)
    └── 12 deterministic checks, no API calls
```

### Key Principles

- **LLM is only the extractor** — it reads the bill image and returns structured JSON. It does not validate, correct, or interpret. This is because LLMs are unreliable at arithmetic.
- **All validation is deterministic code** — math in code is 100% correct, always. Pure functions, fully testable.
- **Single API call** — all bill photos sent to GPT-4o in one request. The model handles ordering, overlap, and deduplication across sections.

## GPT-4o Prompt

```
You are a restaurant bill data extractor. You will receive one or more
photos of the same Indian restaurant bill (different sections).

Extract ALL data into this exact JSON structure. Do NOT validate or
correct any values — extract exactly what is printed on the bill.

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
- "marked_voluntary" is true only if the bill explicitly says
  "voluntary" next to service charge
- Extract numbers exactly as printed, do not round
- If multiple photos overlap, deduplicate items
- Return ONLY valid JSON, no markdown, no explanation
```

## Extracted Data Schema

```typescript
interface BillData {
  restaurant_name: string | null;
  gstin: string | null;
  fssai: string | null;
  bill_number: string | null;
  date: string | null;
  items: Array<{
    name: string;
    qty: number;
    price: number;
    amount: number;
  }>;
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
```

## Validation Engine

### Check Result Type

```typescript
type CheckResult = {
  id: string;
  label: string;
  status: "pass" | "fail" | "warn" | "skip";
  message: string;
  expected?: number;
  actual?: number;
};
```

### Checks

| # | ID | Label | Logic | Status if wrong |
|---|---|---|---|---|
| 1 | `item_arithmetic` | Item arithmetic | For each item: `qty * price === amount` | `fail` per item |
| 2 | `subtotal` | Subtotal correctness | `sum(item.amount) === subtotal` | `fail` |
| 3 | `discount` | Discount calculation | `subtotal - discount.amount === taxable_amount` | `fail` |
| 4 | `gst_rate` | GST rate validity | Rate must be 2.5% (for 5% GST) or 9% (for 18% GST) | `warn` if unusual |
| 5 | `cgst_calc` | CGST calculation | `taxable_amount * cgst.rate / 100 === cgst.amount` | `fail` |
| 6 | `sgst_calc` | SGST calculation | `taxable_amount * sgst.rate / 100 === sgst.amount` | `fail` |
| 7 | `cgst_sgst_equal` | CGST = SGST | `cgst.amount === sgst.amount` and `cgst.rate === sgst.rate` | `fail` |
| 8 | `grand_total` | Grand total | `taxable_amount + cgst + sgst + service_charge === total` | `fail` |
| 9 | `service_charge_voluntary` | Service charge voluntary | If present and `marked_voluntary === false` | `warn` |
| 10 | `gst_on_service_charge` | GST on service charge | GST computed on `subtotal + service_charge` instead of `subtotal` | `warn` |
| 11 | `gstin_format` | GSTIN validity | 15-char regex: `^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$` | `fail` if present but invalid, `warn` if absent |
| 12 | `fssai_presence` | FSSAI presence | 14-digit number present | `warn` if absent |

### Tolerance Rules

- **<= 1 rupee difference**: `pass` (standard rounding)
- **1-5 rupee difference**: `warn` (likely rounding but notable)
- **> 5 rupee difference**: `fail` (genuine error)

### Skip Logic

If a field is `null` (not visible on the bill), the corresponding check returns `skip`.

### Taxable Amount

```
taxable_amount = subtotal - (discount?.amount ?? 0)
```

Service charge is NOT part of the taxable amount for GST purposes.

## GST Rules Reference

| Restaurant Type | GST Rate | CGST | SGST | ITC |
|---|---|---|---|---|
| Standalone restaurants | 5% | 2.5% | 2.5% | No |
| Hotels (room tariff < 7,500) | 5% | 2.5% | 2.5% | No |
| Hotels (room tariff >= 7,500) | 18% | 9% | 9% | Yes |
| Outdoor catering | 18% | 9% | 9% | Yes |

Service charge: legally voluntary (CCPA guidelines 2022, Delhi HC March 2025). Cannot be mandatory. GST should not be applied on service charge.

GSTIN format: 15-digit alphanumeric. First 2 digits = state code. Chars 3-12 = PAN. Char 13 = entity number. Char 14 = Z (default). Char 15 = check digit.

FSSAI license: 14-digit number, mandatory on all restaurant bills since October 2021.

## Project Structure

```
gst/
├── public/
│   ├── manifest.json
│   └── icons/
├── src/
│   ├── app/
│   │   ├── layout.tsx
│   │   ├── page.tsx
│   │   └── api/
│   │       └── validate/
│   │           └── route.ts
│   ├── components/
│   │   ├── PinEntry.tsx
│   │   ├── BillScanner.tsx
│   │   ├── ResultsView.tsx
│   │   └── CheckItem.tsx
│   ├── lib/
│   │   ├── extractor.ts
│   │   ├── validator.ts
│   │   ├── types.ts
│   │   └── gst-rules.ts
│   └── styles/
│       └── globals.css
├── .env.local
├── next.config.ts
├── package.json
└── tsconfig.json
```

### File Responsibilities

- **`types.ts`** — `BillData`, `CheckResult`, API request/response types
- **`gst-rules.ts`** — GST rate constants, GSTIN regex, FSSAI format, valid state codes. Single file to update when rules change.
- **`validator.ts`** — All 12 validation checks as pure functions. No imports from Next.js, no API calls. Exported as `validateBill(data: BillData): CheckResult[]`.
- **`extractor.ts`** — OpenAI API call with the prompt. Accepts base64 images, returns parsed `BillData`. Handles JSON parsing errors with retry.
- **`route.ts`** — API route handler. PIN verification, calls extractor, calls validator, returns combined results.
- **`PinEntry.tsx`** — PIN input form. On success, stores in `sessionStorage`.
- **`BillScanner.tsx`** — Camera/gallery upload. Supports 1-5 images. Shows thumbnails. Converts to base64 before sending.
- **`ResultsView.tsx`** — Displays extracted bill data and validation results.
- **`CheckItem.tsx`** — Single validation check row with status icon and message.

## Tech Stack

| Component | Choice |
|---|---|
| Framework | Next.js (App Router) |
| Language | TypeScript |
| LLM | OpenAI GPT-4o vision |
| Auth | Shared PIN (env var) |
| Storage | None (stateless) |
| Styling | CSS (mobile-first) |
| PWA | next-pwa or manual manifest + service worker |
| Deployment | Vercel |

## API Contract

### POST /api/validate

**Request:**
```typescript
{
  images: string[];  // base64 encoded images
}
// Header: x-app-pin: <pin>
```

**Response (success):**
```typescript
{
  bill: BillData;
  checks: CheckResult[];
  summary: {
    total_checks: number;
    passed: number;
    failed: number;
    warnings: number;
    skipped: number;
  };
}
```

**Response (error):**
```typescript
{
  error: string;  // "invalid_pin" | "extraction_failed" | "no_images"
}
```

## Out of Scope (Future Iterations)

- Bill history / storage
- GSTIN online verification against GST portal
- Multiple tax slabs within a single bill (items at different GST rates)
- Sharing validation results
- Offline mode
- Composition scheme detection
