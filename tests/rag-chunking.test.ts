import { describe, it, expect } from "vitest";
import { cleanText, chunkText } from "@/lib/rag";

describe("RAG Text Cleaning & Chunking", () => {
  it("normalizes whitespace and newlines", () => {
    expect(cleanText("Hello   world\r\n\r\n\r\nNext   line")).toBe(
      "Hello world\n\nNext line"
    );
  });

  it("splits long text into overlapping chunks", () => {
    const longText = Array.from(
      { length: 40 },
      (_, i) => `Sentence number ${i + 1} about Scouting campout rules and safety.`
    ).join(" ");

    const chunks = chunkText(longText, 500, 100);
    expect(chunks.length).toBeGreaterThan(2);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(550);
    }
  });
});
