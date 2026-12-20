import path from "path";

export const LOCAL_ORG_ID = "local-org";
export const LOCAL_ORG_NAME = "Local Research Workspace";
export const LOCAL_USER_ID = "local-analyst";
export const LOCAL_USER_NAME = "Local Analyst";
export const LOCAL_USER_EMAIL = "analyst@localhost";

/**
 * True when running inside the local Electron desktop shell.
 */
export function isDesktopRuntime(): boolean {
  return (
    process.env.EQUIGEN_RUNTIME === "desktop" ||
    process.env.NEXT_PUBLIC_EQUIGEN_RUNTIME === "desktop"
  );
}

/**
 * Root writable directory for persistent user data (PGlite DB, reports, uploads).
 * In desktop mode, Electron sets EQUIGEN_DATA_DIR to app.getPath("userData").
 */
export function getDataDir(): string {
  if (process.env.EQUIGEN_DATA_DIR?.trim()) {
    return process.env.EQUIGEN_DATA_DIR.trim();
  }
  return process.cwd();
}

/**
 * Directory where PGlite persists PostgreSQL data files in desktop mode.
 */
export function getPgDataDir(): string {
  return path.join(getDataDir(), "pgdata");
}

/**
 * Directory for generated report artifacts (.html / .pdf / .xlsx).
 */
export function getReportsTempDir(): string {
  if (isDesktopRuntime()) {
    return path.join(getDataDir(), "reports");
  }
  return path.join(process.cwd(), "public", "temp", "reports");
}

/**
 * Directory for uploaded filings and temporary working files.
 */
export function getUploadsDir(): string {
  if (isDesktopRuntime()) {
    return path.join(getDataDir(), "uploads");
  }
  return path.join(process.cwd(), "tmp", "uploads");
}

/**
 * Directory containing bundled read-only resources (e.g. eng.traineddata, migrations).
 */
export function getResourcesDir(): string {
  if (process.env.EQUIGEN_RESOURCES_DIR?.trim()) {
    return process.env.EQUIGEN_RESOURCES_DIR.trim();
  }
  return process.cwd();
}
