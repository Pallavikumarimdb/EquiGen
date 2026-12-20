/**
 * Validates that an uploaded .xlsx (ZIP) buffer contains no Zip-Slip path traversal
 * entries before passing it to exceljs/unzipper.
 */
export function assertSafeXlsxBuffer(buffer: Buffer): void {
  if (!buffer || buffer.length < 4) {
    throw new Error("Invalid Excel file: empty or truncated buffer.");
  }

  // ZIP magic signature: PK\x03\x04 (local file header) or PK\x05\x06 (empty zip)
  const isZip =
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    ((buffer[2] === 0x03 && buffer[3] === 0x04) ||
      (buffer[2] === 0x05 && buffer[3] === 0x06));

  if (!isZip) {
    throw new Error("Invalid Excel file: expected a valid .xlsx ZIP archive.");
  }

  const validateEntryName = (entryName: string) => {
    if (
      entryName.includes("\0") ||
      entryName.startsWith("/") ||
      entryName.startsWith("\\") ||
      /^[a-zA-Z]:/.test(entryName)
    ) {
      throw new Error(`Rejected unsafe archive entry path: ${entryName}`);
    }
    const normalized = entryName.replace(/\\/g, "/");
    const segments = normalized.split("/");
    if (segments.some((seg) => seg === "..")) {
      throw new Error(`Rejected Zip-Slip traversal entry: ${entryName}`);
    }
  };

  // Scan Local File Headers (PK\x03\x04) and Central Directory Headers (PK\x01\x02)
  let offset = 0;
  while (offset + 30 <= buffer.length) {
    // Local File Header: 0x04034b50
    if (
      buffer[offset] === 0x50 &&
      buffer[offset + 1] === 0x4b &&
      buffer[offset + 2] === 0x03 &&
      buffer[offset + 3] === 0x04
    ) {
      const nameLen = buffer.readUInt16LE(offset + 26);
      if (offset + 30 + nameLen <= buffer.length && nameLen > 0) {
        const name = buffer.subarray(offset + 30, offset + 30 + nameLen).toString("utf8");
        validateEntryName(name);
      }
      offset += 4;
      continue;
    }

    // Central Directory Header: 0x02014b50
    if (
      offset + 46 <= buffer.length &&
      buffer[offset] === 0x50 &&
      buffer[offset + 1] === 0x4b &&
      buffer[offset + 2] === 0x01 &&
      buffer[offset + 3] === 0x02
    ) {
      const nameLen = buffer.readUInt16LE(offset + 28);
      if (offset + 46 + nameLen <= buffer.length && nameLen > 0) {
        const name = buffer.subarray(offset + 46, offset + 46 + nameLen).toString("utf8");
        validateEntryName(name);
      }
      offset += 4;
      continue;
    }

    offset += 1;
  }
}
