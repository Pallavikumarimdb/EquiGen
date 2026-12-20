import crypto from "crypto";
import fs from "fs";
import path from "path";
import { safeStorage } from "electron";

export interface LocalDesktopSecrets {
  ENCRYPTION_KEY: string;
  JWT_SECRET: string;
  INTERNAL_API_SECRET: string;
}

function generateSecrets(): LocalDesktopSecrets {
  return {
    ENCRYPTION_KEY: crypto.randomBytes(32).toString("hex"),
    JWT_SECRET: crypto.randomBytes(48).toString("base64"),
    INTERNAL_API_SECRET: crypto.randomBytes(32).toString("hex"),
  };
}

/**
 * Loads or generates local cryptographic secrets for EquiGen Desktop,
 * sealed using OS keychain/DPAPI via Electron safeStorage.
 */
export function loadOrCreateDesktopSecrets(userDataDir: string): LocalDesktopSecrets {
  fs.mkdirSync(userDataDir, { recursive: true });
  const sealedPath = path.join(userDataDir, "equigen-secrets.bin");
  const plainFallbackPath = path.join(userDataDir, "equigen-secrets.json");

  if (safeStorage.isEncryptionAvailable()) {
    if (fs.existsSync(sealedPath)) {
      try {
        const encrypted = fs.readFileSync(sealedPath);
        const raw = safeStorage.decryptString(encrypted);
        const parsed = JSON.parse(raw) as Partial<LocalDesktopSecrets>;
        if (parsed.ENCRYPTION_KEY && parsed.JWT_SECRET && parsed.INTERNAL_API_SECRET) {
          return parsed as LocalDesktopSecrets;
        }
      } catch (err) {
        console.warn("[desktop-secrets] Failed to decrypt sealed secrets, regenerating:", err);
      }
    }

    const secrets = generateSecrets();
    const encrypted = safeStorage.encryptString(JSON.stringify(secrets));
    fs.writeFileSync(sealedPath, encrypted);
    return secrets;
  }

  // Fallback for environments without OS keychain daemon (e.g. headless Linux CI)
  if (fs.existsSync(plainFallbackPath)) {
    try {
      const parsed = JSON.parse(
        fs.readFileSync(plainFallbackPath, "utf8"),
      ) as Partial<LocalDesktopSecrets>;
      if (parsed.ENCRYPTION_KEY && parsed.JWT_SECRET && parsed.INTERNAL_API_SECRET) {
        return parsed as LocalDesktopSecrets;
      }
    } catch {
      // Regenerate below
    }
  }

  const secrets = generateSecrets();
  fs.writeFileSync(plainFallbackPath, JSON.stringify(secrets, null, 2), { mode: 0o600 });
  return secrets;
}
