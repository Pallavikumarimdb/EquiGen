import "dotenv/config";
import pg from "pg";

const { Pool } = pg;

const pool = new Pool({
  connectionString: (process.env.DATABASE_URL || "").replace("sslmode=require", "sslmode=verify-full"),
});

const ddl = `
CREATE TABLE IF NOT EXISTS "CoverageCompany" (
  "id" TEXT PRIMARY KEY,
  "orgId" TEXT NOT NULL REFERENCES "Organization"("id") ON DELETE CASCADE,
  "ticker" TEXT NOT NULL,
  "isin" TEXT NOT NULL,
  "bseCode" TEXT NOT NULL,
  "nseCode" TEXT,
  "companyName" TEXT NOT NULL,
  "sector" TEXT NOT NULL,
  "industry" TEXT,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CoverageCompany_orgId_ticker_key" UNIQUE ("orgId", "ticker")
);

CREATE INDEX IF NOT EXISTS "CoverageCompany_orgId_isin_idx" ON "CoverageCompany"("orgId", "isin");
CREATE INDEX IF NOT EXISTS "CoverageCompany_bseCode_idx" ON "CoverageCompany"("bseCode");

CREATE TABLE IF NOT EXISTS "MarketEvent" (
  "id" TEXT PRIMARY KEY,
  "exchange" TEXT NOT NULL DEFAULT 'BSE',
  "eventSourceId" TEXT,
  "ticker" TEXT,
  "bseCode" TEXT,
  "nseCode" TEXT,
  "isin" TEXT,
  "companyName" TEXT NOT NULL,
  "headline" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "description" TEXT,
  "pdfUrl" TEXT,
  "filingTime" TIMESTAMP(3) NOT NULL,
  "detectedTime" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "isCritical" BOOLEAN NOT NULL DEFAULT false,
  "criticalCategory" TEXT,
  "verified" BOOLEAN NOT NULL DEFAULT true,
  "source" TEXT NOT NULL DEFAULT 'exchange_filing',
  "hash" TEXT NOT NULL UNIQUE,
  "rawPayload" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS "MarketEvent_ticker_filingTime_idx" ON "MarketEvent"("ticker", "filingTime");
CREATE INDEX IF NOT EXISTS "MarketEvent_bseCode_filingTime_idx" ON "MarketEvent"("bseCode", "filingTime");
CREATE INDEX IF NOT EXISTS "MarketEvent_isin_idx" ON "MarketEvent"("isin");
CREATE INDEX IF NOT EXISTS "MarketEvent_isCritical_filingTime_idx" ON "MarketEvent"("isCritical", "filingTime");

CREATE TABLE IF NOT EXISTS "EventState" (
  "id" TEXT PRIMARY KEY,
  "orgId" TEXT NOT NULL REFERENCES "Organization"("id") ON DELETE CASCADE,
  "eventId" TEXT NOT NULL REFERENCES "MarketEvent"("id") ON DELETE CASCADE,
  "coverageCompanyId" TEXT REFERENCES "CoverageCompany"("id") ON DELETE SET NULL,
  "isDismissed" BOOLEAN NOT NULL DEFAULT false,
  "dismissedReason" TEXT,
  "isRelevant" BOOLEAN,
  "isPinnedToNote" BOOLEAN NOT NULL DEFAULT false,
  "pinnedNoteId" TEXT,
  "readAt" TIMESTAMP(3),
  "analystNotes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "EventState_orgId_eventId_key" UNIQUE ("orgId", "eventId")
);

CREATE INDEX IF NOT EXISTS "EventState_orgId_isDismissed_idx" ON "EventState"("orgId", "isDismissed");
CREATE INDEX IF NOT EXISTS "EventState_coverageCompanyId_idx" ON "EventState"("coverageCompanyId");

CREATE TABLE IF NOT EXISTS "QuarterlyForecast" (
  "id" TEXT PRIMARY KEY,
  "orgId" TEXT NOT NULL REFERENCES "Organization"("id") ON DELETE CASCADE,
  "ticker" TEXT NOT NULL,
  "fiscalQuarter" TEXT NOT NULL,
  "periodEnded" TIMESTAMP(3),
  "revenueEstimateCr" DOUBLE PRECISION NOT NULL,
  "ebitdaEstimateCr" DOUBLE PRECISION,
  "operatingProfitEstimateCr" DOUBLE PRECISION,
  "patEstimateCr" DOUBLE PRECISION NOT NULL,
  "epsEstimate" DOUBLE PRECISION,
  "netInterestIncomeEstimateCr" DOUBLE PRECISION,
  "gnpaEstimatePercent" DOUBLE PRECISION,
  "reportId" TEXT,
  "createdBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "QuarterlyForecast_orgId_ticker_fiscalQuarter_key" UNIQUE ("orgId", "ticker", "fiscalQuarter")
);
CREATE INDEX IF NOT EXISTS "QuarterlyForecast_orgId_ticker_idx" ON "QuarterlyForecast"("orgId", "ticker");

CREATE TABLE IF NOT EXISTS "EarningsVariance" (
  "id" TEXT PRIMARY KEY,
  "orgId" TEXT NOT NULL REFERENCES "Organization"("id") ON DELETE CASCADE,
  "forecastId" TEXT REFERENCES "QuarterlyForecast"("id") ON DELETE SET NULL,
  "marketEventId" TEXT,
  "ticker" TEXT NOT NULL,
  "fiscalQuarter" TEXT NOT NULL,
  "actualRevenueCr" DOUBLE PRECISION,
  "estimatedRevenueCr" DOUBLE PRECISION,
  "revenueDeltaCr" DOUBLE PRECISION,
  "revenueVariancePct" DOUBLE PRECISION,
  "revenueVerdict" TEXT NOT NULL,
  "actualPatCr" DOUBLE PRECISION,
  "estimatedPatCr" DOUBLE PRECISION,
  "patDeltaCr" DOUBLE PRECISION,
  "patVariancePct" DOUBLE PRECISION,
  "patVerdict" TEXT NOT NULL,
  "actualEbitdaCr" DOUBLE PRECISION,
  "estimatedEbitdaCr" DOUBLE PRECISION,
  "ebitdaVariancePct" DOUBLE PRECISION,
  "ebitdaVerdict" TEXT,
  "actualEps" DOUBLE PRECISION,
  "estimatedEps" DOUBLE PRECISION,
  "epsVariancePct" DOUBLE PRECISION,
  "epsVerdict" TEXT,
  "overallVerdict" TEXT NOT NULL,
  "sourcePdfUrl" TEXT,
  "filingPageRef" TEXT,
  "arithmeticAudit" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "EarningsVariance_orgId_ticker_fiscalQuarter_idx" ON "EarningsVariance"("orgId", "ticker", "fiscalQuarter");

CREATE TABLE IF NOT EXISTS "EstimateChange" (
  "id" TEXT PRIMARY KEY,
  "orgId" TEXT NOT NULL REFERENCES "Organization"("id") ON DELETE CASCADE,
  "ticker" TEXT NOT NULL,
  "reportId" TEXT,
  "triggerEvent" TEXT NOT NULL,
  "marketEventId" TEXT,
  "oldDrivers" JSONB NOT NULL,
  "newDrivers" JSONB NOT NULL,
  "driverDeltas" JSONB,
  "oldTargetPrice" DOUBLE PRECISION,
  "newTargetPrice" DOUBLE PRECISION,
  "targetPriceDelta" DOUBLE PRECISION,
  "targetPriceChangePct" DOUBLE PRECISION,
  "impliedMultipleDelta" DOUBLE PRECISION,
  "valuationEngine" TEXT NOT NULL,
  "approvedBy" TEXT NOT NULL,
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "EstimateChange_orgId_ticker_idx" ON "EstimateChange"("orgId", "ticker");
CREATE INDEX IF NOT EXISTS "EstimateChange_orgId_createdAt_idx" ON "EstimateChange"("orgId", "createdAt");

CREATE TABLE IF NOT EXISTS "ThesisClaim" (
  "id" TEXT PRIMARY KEY,
  "orgId" TEXT NOT NULL REFERENCES "Organization"("id") ON DELETE CASCADE,
  "ticker" TEXT NOT NULL,
  "reportId" TEXT,
  "claim" TEXT NOT NULL,
  "driver" TEXT NOT NULL,
  "modelValue" DOUBLE PRECISION NOT NULL,
  "breakThreshold" DOUBLE PRECISION NOT NULL,
  "direction" TEXT NOT NULL,
  "sourceSection" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'intact',
  "lastAssessedAt" TIMESTAMP(3),
  "evidence" TEXT,
  "verdictNote" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "ThesisClaim_orgId_ticker_idx" ON "ThesisClaim"("orgId", "ticker");

CREATE TABLE IF NOT EXISTS "ThesisClaimHistory" (
  "id" TEXT PRIMARY KEY,
  "claimId" TEXT NOT NULL REFERENCES "ThesisClaim"("id") ON DELETE CASCADE,
  "fiscalQuarter" TEXT NOT NULL,
  "observedValue" DOUBLE PRECISION,
  "status" TEXT NOT NULL,
  "evidence" TEXT NOT NULL,
  "assessedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "ThesisClaimHistory_claimId_idx" ON "ThesisClaimHistory"("claimId");

CREATE TABLE IF NOT EXISTS "TenantApiKey" (
  "id" TEXT PRIMARY KEY,
  "orgId" TEXT NOT NULL REFERENCES "Organization"("id") ON DELETE CASCADE,
  "name" TEXT NOT NULL,
  "keyHash" TEXT NOT NULL UNIQUE,
  "keyPrefix" TEXT NOT NULL,
  "rateLimitRpm" INTEGER NOT NULL DEFAULT 60,
  "scopes" JSONB NOT NULL,
  "lastUsedAt" TIMESTAMP(3),
  "expiresAt" TIMESTAMP(3),
  "revokedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "TenantApiKey_orgId_idx" ON "TenantApiKey"("orgId");
CREATE INDEX IF NOT EXISTS "TenantApiKey_keyHash_idx" ON "TenantApiKey"("keyHash");
`;

async function applyMigration() {
  console.log("Applying safe DDL migration for Plan v1 tables...");
  await pool.query(ddl);
  console.log("✓ DDL applied successfully.");
  await pool.end();
}

applyMigration().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
