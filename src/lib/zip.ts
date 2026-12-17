import { inflateRawSync } from "node:zlib";

export interface ExtractedZipFile {
  name: string;
  content: Buffer;
}

/**
 * Lightweight, zero-dependency ZIP extractor using Node's built-in zlib.
 * Reads the Central Directory (PK\x01\x02) so compressed/data-descriptor entries
 * (like iOS/macOS WhatsApp exports and .docx files) are extracted reliably.
 */
export function extractZipEntries(
  zipBuffer: Buffer,
  shouldInclude: (fileName: string) => boolean
): ExtractedZipFile[] {
  let eocdOffset = -1;
  for (let i = zipBuffer.length - 22; i >= Math.max(0, zipBuffer.length - 65557); i--) {
    if (
      zipBuffer[i] === 0x50 &&
      zipBuffer[i + 1] === 0x4b &&
      zipBuffer[i + 2] === 0x05 &&
      zipBuffer[i + 3] === 0x06
    ) {
      eocdOffset = i;
      break;
    }
  }

  if (eocdOffset === -1) {
    throw new Error("Invalid ZIP/DOCX file (missing End of Central Directory)");
  }

  const totalEntries = zipBuffer.readUInt16LE(eocdOffset + 10);
  const cdOffset = zipBuffer.readUInt32LE(eocdOffset + 16);

  const results: ExtractedZipFile[] = [];
  let ptr = cdOffset;

  for (let i = 0; i < totalEntries && ptr + 46 <= zipBuffer.length; i++) {
    if (
      zipBuffer[ptr] !== 0x50 ||
      zipBuffer[ptr + 1] !== 0x4b ||
      zipBuffer[ptr + 2] !== 0x01 ||
      zipBuffer[ptr + 3] !== 0x02
    ) {
      break;
    }

    const compressionMethod = zipBuffer.readUInt16LE(ptr + 10);
    const compressedSize = zipBuffer.readUInt32LE(ptr + 20);
    const fileNameLen = zipBuffer.readUInt16LE(ptr + 28);
    const extraLen = zipBuffer.readUInt16LE(ptr + 30);
    const commentLen = zipBuffer.readUInt16LE(ptr + 32);
    const localHeaderOffset = zipBuffer.readUInt32LE(ptr + 42);

    const fileName = zipBuffer
      .subarray(ptr + 46, ptr + 46 + fileNameLen)
      .toString("utf8");

    ptr += 46 + fileNameLen + extraLen + commentLen;

    if (!shouldInclude(fileName)) {
      continue;
    }

    if (localHeaderOffset + 30 > zipBuffer.length) continue;
    const localNameLen = zipBuffer.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = zipBuffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const compressedSlice = zipBuffer.subarray(dataStart, dataStart + compressedSize);

    let content: Buffer;
    if (compressionMethod === 0) {
      content = compressedSlice;
    } else if (compressionMethod === 8) {
      content = inflateRawSync(compressedSlice);
    } else {
      continue;
    }

    results.push({ name: fileName, content });
  }

  return results;
}

export function extractZipTextFiles(zipBuffer: Buffer): ExtractedZipFile[] {
  return extractZipEntries(
    zipBuffer,
    (name) => name.toLowerCase().endsWith(".txt") && !name.startsWith("__MACOSX/")
  );
}

/**
 * Extracts readable plain text from a .docx Word document.
 */
export function extractDocxText(docxBuffer: Buffer): string {
  const entries = extractZipEntries(
    docxBuffer,
    (name) =>
      name === "word/document.xml" ||
      name.startsWith("word/header") ||
      name.startsWith("word/footer")
  );
  if (entries.length === 0) {
    throw new Error("Invalid .docx file (word/document.xml not found)");
  }

  const decodeEntities = (s: string) =>
    s
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'");

  const parts = entries.map((entry) => {
    const xml = entry.content.toString("utf8");
    const withBreaks = xml
      .replace(/<\/w:p>/g, "\n")
      .replace(/<\/w:tr>/g, "\n")
      .replace(/<w:tab\/>/g, "\t")
      .replace(/<w:br[^>]*\/>/g, "\n");
    const stripped = withBreaks.replace(/<[^>]+>/g, "");
    return decodeEntities(stripped);
  });

  return parts.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
