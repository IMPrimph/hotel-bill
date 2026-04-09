import { describe, it, expect } from "vitest";
import {
  isValidGstRate,
  isValidGstinFormat,
  isValidFssai,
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
