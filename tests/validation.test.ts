import { describe, it, expect } from "vitest";
import {
  inventoryItemSchema,
  outingSchema,
  borrowingRequestSchema,
  validateUploadFile,
} from "@/lib/validation";

describe("Input & Upload Validation", () => {
  it("validates inventory item creation payload", () => {
    const valid = inventoryItemSchema.safeParse({
      name: "REI Half Dome 2+ Tent",
      tracking_mode: "individual",
      quantity_owned: 7,
      condition: "good",
    });
    expect(valid.success).toBe(true);

    const invalid = inventoryItemSchema.safeParse({
      name: "A",
      quantity_owned: -1,
    });
    expect(invalid.success).toBe(false);
  });

  it("validates outing and borrowing schemas", () => {
    expect(
      outingSchema.safeParse({
        name: "Yosemite Backpacking",
        start_date: "2026-06-12",
        end_date: "2026-06-14",
      }).success
    ).toBe(true);

    expect(
      borrowingRequestSchema.safeParse({
        item_id: "550e8400-e29b-41d4-a716-446655440000",
        quantity: 2,
        checkout_date: "2026-06-10",
        expected_return_date: "2026-06-15",
      }).success
    ).toBe(true);
  });

  it("enforces allowed MIME types and 10MB max upload size", () => {
    expect(
      validateUploadFile({
        type: "application/pdf",
        size: 1024 * 500,
        name: "receipt.pdf",
      }).valid
    ).toBe(true);

    expect(
      validateUploadFile({
        type: "application/x-msdownload",
        size: 500,
        name: "malware.exe",
      }).valid
    ).toBe(false);

    expect(
      validateUploadFile({
        type: "image/jpeg",
        size: 15 * 1024 * 1024,
        name: "huge.jpg",
      }).valid
    ).toBe(false);
  });
});
