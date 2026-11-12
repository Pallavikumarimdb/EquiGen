-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "Organization" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "logoUrl" TEXT,
    "primaryColor" TEXT NOT NULL DEFAULT '#0f172a',
    "accentColor" TEXT NOT NULL DEFAULT '#10b981',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Organization_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'analyst',
    "sebiRegNo" TEXT,
    "orgId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserSession" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReportHistory" (
    "id" TEXT NOT NULL,
    "orgId" TEXT,
    "companyName" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "reportData" JSONB NOT NULL,
    "pdfBase64" TEXT,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "createdById" TEXT,
    "reviewerId" TEXT,
    "reviewerName" TEXT,
    "sebiRegNo" TEXT,
    "approvedAt" TIMESTAMP(3),
    "approvedByIp" TEXT,
    "contentHash" TEXT,
    "versionNo" INTEGER NOT NULL DEFAULT 1,
    "modelUsedForFinancials" TEXT,
    "dataQuality" TEXT NOT NULL DEFAULT 'ok',
    "assignedReviewerId" TEXT,
    "assignedReviewerName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReportHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExtractionJob" (
    "id" TEXT NOT NULL,
    "orgId" TEXT,
    "createdById" TEXT,
    "companyName" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "rawText" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'running',
    "stepIndex" INTEGER NOT NULL DEFAULT 0,
    "condensedContext" TEXT,
    "companyGeneral" JSONB,
    "swotAndThesis" JSONB,
    "financials" JSONB,
    "mathErrors" JSONB,
    "errorMessage" TEXT,
    "retryAfterSeconds" INTEGER,
    "waitMessage" TEXT,
    "waitUntil" TIMESTAMP(3),
    "reportId" TEXT,
    "documentId" TEXT,
    "schemaVersion" TEXT,
    "targetingVerdict" TEXT,
    "degradedChunks" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExtractionJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Document" (
    "id" TEXT NOT NULL,
    "orgId" TEXT,
    "storageKey" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "sha256" TEXT,
    "totalPages" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'parsing',
    "targetingJson" JSONB,
    "targetingVerdict" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Document_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentPage" (
    "id" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "pageNo" INTEGER NOT NULL,
    "nativeText" TEXT,
    "ocrText" TEXT,
    "hasTables" BOOLEAN NOT NULL DEFAULT false,
    "isScanned" BOOLEAN NOT NULL DEFAULT false,
    "charCount" INTEGER NOT NULL DEFAULT 0,
    "annotations" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DocumentPage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentTable" (
    "id" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "pageNo" INTEGER NOT NULL,
    "tableNo" INTEGER NOT NULL DEFAULT 1,
    "detectedBy" TEXT NOT NULL DEFAULT 'layout',
    "rawJson" JSONB,
    "normalizedJson" JSONB,
    "quality" DOUBLE PRECISION,
    "status" TEXT NOT NULL DEFAULT 'ok',
    "error" TEXT,
    "modelUsed" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DocumentTable_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChunkExtraction" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "chunkKey" TEXT NOT NULL,
    "extractType" TEXT NOT NULL,
    "inputHash" TEXT NOT NULL,
    "extractionJson" JSONB,
    "citePages" JSONB,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "retries" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "latencyMs" INTEGER,
    "modelUsed" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChunkExtraction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TokenBudgetUsage" (
    "model" TEXT NOT NULL,
    "minuteKey" TEXT NOT NULL,
    "used" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TokenBudgetUsage_pkey" PRIMARY KEY ("model","minuteKey")
);

-- CreateTable
CREATE TABLE "ModelLimit" (
    "model" TEXT NOT NULL,
    "tpm" INTEGER NOT NULL DEFAULT 6000,
    "tpd" INTEGER NOT NULL DEFAULT 1000000,
    "source" TEXT NOT NULL DEFAULT 'configured',
    "lastDiscoveredAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ModelLimit_pkey" PRIMARY KEY ("model")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "orgId" TEXT,
    "userId" TEXT,
    "reportId" TEXT,
    "jobId" TEXT,
    "type" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "payload" JSONB,
    "status" TEXT NOT NULL DEFAULT 'unread',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApiKey" (
    "id" TEXT NOT NULL,
    "orgId" TEXT DEFAULT 'default-org',
    "provider" TEXT NOT NULL,
    "encryptedKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ApiKey_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "reportId" TEXT NOT NULL,
    "userId" TEXT,
    "actorType" TEXT NOT NULL DEFAULT 'human',
    "action" TEXT NOT NULL,
    "fromState" TEXT,
    "toState" TEXT,
    "metadata" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CorrectionProposal" (
    "id" TEXT NOT NULL,
    "reportId" TEXT NOT NULL,
    "sessionId" TEXT,
    "field" TEXT NOT NULL,
    "oldValue" JSONB,
    "newValue" JSONB,
    "reasoning" TEXT,
    "origin" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "reviewedBy" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CorrectionProposal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResearchSession" (
    "id" TEXT NOT NULL,
    "reportId" TEXT NOT NULL,
    "ticker" TEXT,
    "orgId" TEXT,
    "createdBy" TEXT NOT NULL DEFAULT 'analyst',
    "activeLeafId" TEXT,
    "rollingSummary" TEXT,
    "summarizedUpToId" TEXT,
    "lastCompactedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ResearchSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConversationMessage" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "clientNodeId" TEXT,
    "parentId" TEXT,
    "childrenIds" JSONB,
    "role" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'idle',
    "modelUsed" TEXT,
    "source" TEXT,
    "toolCallsJson" JSONB,
    "workspacePatchJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConversationMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgentMemory" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "userId" TEXT,
    "ticker" TEXT NOT NULL DEFAULT '__GLOBAL__',
    "scope" TEXT NOT NULL DEFAULT 'company_fact',
    "key" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "pinned" BOOLEAN NOT NULL DEFAULT false,
    "confidence" DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    "sourceMessageId" TEXT,
    "lastAccessedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AgentMemory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ToolCall" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "toolName" TEXT NOT NULL,
    "inputJson" JSONB NOT NULL,
    "outputJson" JSONB NOT NULL,
    "latencyMs" INTEGER NOT NULL,
    "costEstimate" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "status" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ToolCall_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GoldenExample" (
    "id" TEXT NOT NULL,
    "companyName" TEXT NOT NULL,
    "sourceDocRef" TEXT NOT NULL,
    "groundTruthJson" JSONB NOT NULL,
    "difficultyTag" TEXT NOT NULL DEFAULT 'medium',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GoldenExample_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResearchPlan" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "goalText" TEXT NOT NULL,
    "ticker" TEXT,
    "companyName" TEXT,
    "milestones" JSONB NOT NULL,
    "depth" TEXT NOT NULL DEFAULT 'standard',
    "costEstimate" DOUBLE PRECISION,
    "latencyEstS" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ResearchPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubagentRun" (
    "id" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "agentType" TEXT NOT NULL,
    "milestoneRef" TEXT,
    "status" TEXT NOT NULL DEFAULT 'running',
    "inputJson" JSONB,
    "outputJson" JSONB,
    "latencyMs" INTEGER,
    "costUsd" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SubagentRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SandboxArtifact" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "artifactType" TEXT NOT NULL,
    "storageUrl" TEXT,
    "codeText" TEXT,
    "stdout" TEXT,
    "stderr" TEXT,
    "exitCode" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SandboxArtifact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ScrapeJob" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "sourceType" TEXT,
    "rawHtmlUrl" TEXT,
    "extractedText" TEXT,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ScrapeJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SteeringEvent" (
    "id" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "actorId" TEXT,
    "eventType" TEXT NOT NULL,
    "payload" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SteeringEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Subscription" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "planId" TEXT NOT NULL DEFAULT 'free',
    "status" TEXT NOT NULL DEFAULT 'created',
    "provider" TEXT NOT NULL DEFAULT 'dodo',
    "providerSessionId" TEXT,
    "providerSubscriptionId" TEXT,
    "providerCustomerId" TEXT,
    "providerProductId" TEXT,
    "providerPaymentId" TEXT,
    "currentPeriodEnd" TIMESTAMP(3),
    "cancelAtPeriodEnd" BOOLEAN NOT NULL DEFAULT false,
    "seats" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Subscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BillingEvent" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "orgId" TEXT,
    "payload" JSONB NOT NULL,
    "processedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BillingEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CoverageCompany" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "ticker" TEXT NOT NULL,
    "isin" TEXT NOT NULL,
    "bseCode" TEXT NOT NULL,
    "nseCode" TEXT,
    "companyName" TEXT NOT NULL,
    "sector" TEXT NOT NULL,
    "industry" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CoverageCompany_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketEvent" (
    "id" TEXT NOT NULL,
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
    "hash" TEXT NOT NULL,
    "rawPayload" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventState" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "coverageCompanyId" TEXT,
    "isDismissed" BOOLEAN NOT NULL DEFAULT false,
    "dismissedReason" TEXT,
    "isRelevant" BOOLEAN,
    "isPinnedToNote" BOOLEAN NOT NULL DEFAULT false,
    "pinnedNoteId" TEXT,
    "readAt" TIMESTAMP(3),
    "analystNotes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EventState_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuarterlyForecast" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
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
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "QuarterlyForecast_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EarningsVariance" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "forecastId" TEXT,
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
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EarningsVariance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EstimateChange" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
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
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EstimateChange_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ThesisClaim" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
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
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ThesisClaim_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ThesisClaimHistory" (
    "id" TEXT NOT NULL,
    "claimId" TEXT NOT NULL,
    "fiscalQuarter" TEXT NOT NULL,
    "observedValue" DOUBLE PRECISION,
    "status" TEXT NOT NULL,
    "evidence" TEXT NOT NULL,
    "assessedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ThesisClaimHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TenantApiKey" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "keyHash" TEXT NOT NULL,
    "keyPrefix" TEXT NOT NULL,
    "rateLimitRpm" INTEGER NOT NULL DEFAULT 60,
    "scopes" JSONB NOT NULL,
    "lastUsedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TenantApiKey_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompanyWorkspace" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "ticker" TEXT NOT NULL,
    "companyName" TEXT NOT NULL,
    "sector" TEXT,
    "currentVersion" TEXT NOT NULL DEFAULT 'v1',
    "activeModelId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompanyWorkspace_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ModelVersion" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "versionTag" TEXT NOT NULL,
    "versionNumber" INTEGER NOT NULL DEFAULT 1,
    "title" TEXT NOT NULL,
    "author" TEXT NOT NULL DEFAULT 'Research Analyst',
    "status" TEXT NOT NULL DEFAULT 'active',
    "workbookJson" JSONB,
    "targetPrice" DOUBLE PRECISION,
    "priorTargetPrice" DOUBLE PRECISION,
    "wacc" DOUBLE PRECISION,
    "summary" TEXT,
    "changes" JSONB,
    "recordHash" TEXT,
    "previousHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ModelVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkspaceProposal" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'copilot',
    "title" TEXT NOT NULL,
    "cellId" TEXT NOT NULL,
    "metric" TEXT NOT NULL,
    "sheet" TEXT NOT NULL DEFAULT 'Assumptions',
    "oldValue" TEXT NOT NULL,
    "newValue" TEXT NOT NULL,
    "delta" TEXT,
    "reason" TEXT,
    "citation" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "reviewedBy" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkspaceProposal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkspaceChangeEvent" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "ticker" TEXT NOT NULL,
    "sequenceNumber" INTEGER NOT NULL DEFAULT 1,
    "eventType" TEXT NOT NULL DEFAULT 'version_commit',
    "versionTag" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "triggerType" TEXT NOT NULL DEFAULT 'manual',
    "triggerSource" TEXT NOT NULL,
    "filingRef" TEXT,
    "exchange" TEXT,
    "actorId" TEXT,
    "actorName" TEXT NOT NULL DEFAULT 'Research Analyst',
    "actorRole" TEXT NOT NULL DEFAULT 'Lead Equity Research Analyst',
    "actorSebiRegNo" TEXT,
    "changesJson" JSONB NOT NULL,
    "valuationImpactJson" JSONB,
    "workbookSnapshotJson" JSONB,
    "notesJson" JSONB,
    "evidencePackMarkdown" TEXT,
    "recordHash" TEXT NOT NULL,
    "previousHash" TEXT NOT NULL,
    "hashAlgorithm" TEXT NOT NULL DEFAULT 'SHA-256',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkspaceChangeEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_orgId_idx" ON "User"("orgId");

-- CreateIndex
CREATE UNIQUE INDEX "UserSession_token_key" ON "UserSession"("token");

-- CreateIndex
CREATE INDEX "UserSession_userId_idx" ON "UserSession"("userId");

-- CreateIndex
CREATE INDEX "ReportHistory_orgId_idx" ON "ReportHistory"("orgId");

-- CreateIndex
CREATE INDEX "ExtractionJob_orgId_idx" ON "ExtractionJob"("orgId");

-- CreateIndex
CREATE INDEX "Document_orgId_idx" ON "Document"("orgId");

-- CreateIndex
CREATE INDEX "DocumentPage_documentId_idx" ON "DocumentPage"("documentId");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentPage_documentId_pageNo_key" ON "DocumentPage"("documentId", "pageNo");

-- CreateIndex
CREATE INDEX "DocumentTable_documentId_idx" ON "DocumentTable"("documentId");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentTable_documentId_pageNo_tableNo_key" ON "DocumentTable"("documentId", "pageNo", "tableNo");

-- CreateIndex
CREATE INDEX "ChunkExtraction_jobId_status_idx" ON "ChunkExtraction"("jobId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "ChunkExtraction_jobId_chunkKey_extractType_key" ON "ChunkExtraction"("jobId", "chunkKey", "extractType");

-- CreateIndex
CREATE INDEX "TokenBudgetUsage_model_idx" ON "TokenBudgetUsage"("model");

-- CreateIndex
CREATE UNIQUE INDEX "ApiKey_orgId_provider_key" ON "ApiKey"("orgId", "provider");

-- CreateIndex
CREATE INDEX "ResearchSession_orgId_idx" ON "ResearchSession"("orgId");

-- CreateIndex
CREATE INDEX "ResearchSession_orgId_ticker_idx" ON "ResearchSession"("orgId", "ticker");

-- CreateIndex
CREATE INDEX "ResearchSession_reportId_idx" ON "ResearchSession"("reportId");

-- CreateIndex
CREATE INDEX "ConversationMessage_sessionId_createdAt_idx" ON "ConversationMessage"("sessionId", "createdAt");

-- CreateIndex
CREATE INDEX "AgentMemory_orgId_idx" ON "AgentMemory"("orgId");

-- CreateIndex
CREATE INDEX "AgentMemory_orgId_ticker_idx" ON "AgentMemory"("orgId", "ticker");

-- CreateIndex
CREATE UNIQUE INDEX "AgentMemory_orgId_ticker_scope_key_key" ON "AgentMemory"("orgId", "ticker", "scope", "key");

-- CreateIndex
CREATE UNIQUE INDEX "Subscription_orgId_key" ON "Subscription"("orgId");

-- CreateIndex
CREATE UNIQUE INDEX "Subscription_providerSessionId_key" ON "Subscription"("providerSessionId");

-- CreateIndex
CREATE UNIQUE INDEX "Subscription_providerSubscriptionId_key" ON "Subscription"("providerSubscriptionId");

-- CreateIndex
CREATE INDEX "Subscription_orgId_idx" ON "Subscription"("orgId");

-- CreateIndex
CREATE INDEX "Subscription_providerSubscriptionId_idx" ON "Subscription"("providerSubscriptionId");

-- CreateIndex
CREATE UNIQUE INDEX "BillingEvent_eventId_key" ON "BillingEvent"("eventId");

-- CreateIndex
CREATE INDEX "BillingEvent_orgId_idx" ON "BillingEvent"("orgId");

-- CreateIndex
CREATE INDEX "CoverageCompany_orgId_isin_idx" ON "CoverageCompany"("orgId", "isin");

-- CreateIndex
CREATE INDEX "CoverageCompany_bseCode_idx" ON "CoverageCompany"("bseCode");

-- CreateIndex
CREATE UNIQUE INDEX "CoverageCompany_orgId_ticker_key" ON "CoverageCompany"("orgId", "ticker");

-- CreateIndex
CREATE UNIQUE INDEX "MarketEvent_hash_key" ON "MarketEvent"("hash");

-- CreateIndex
CREATE INDEX "MarketEvent_ticker_filingTime_idx" ON "MarketEvent"("ticker", "filingTime");

-- CreateIndex
CREATE INDEX "MarketEvent_bseCode_filingTime_idx" ON "MarketEvent"("bseCode", "filingTime");

-- CreateIndex
CREATE INDEX "MarketEvent_isin_idx" ON "MarketEvent"("isin");

-- CreateIndex
CREATE INDEX "MarketEvent_isCritical_filingTime_idx" ON "MarketEvent"("isCritical", "filingTime");

-- CreateIndex
CREATE INDEX "EventState_orgId_isDismissed_idx" ON "EventState"("orgId", "isDismissed");

-- CreateIndex
CREATE INDEX "EventState_coverageCompanyId_idx" ON "EventState"("coverageCompanyId");

-- CreateIndex
CREATE UNIQUE INDEX "EventState_orgId_eventId_key" ON "EventState"("orgId", "eventId");

-- CreateIndex
CREATE INDEX "QuarterlyForecast_orgId_ticker_idx" ON "QuarterlyForecast"("orgId", "ticker");

-- CreateIndex
CREATE UNIQUE INDEX "QuarterlyForecast_orgId_ticker_fiscalQuarter_key" ON "QuarterlyForecast"("orgId", "ticker", "fiscalQuarter");

-- CreateIndex
CREATE INDEX "EarningsVariance_orgId_ticker_fiscalQuarter_idx" ON "EarningsVariance"("orgId", "ticker", "fiscalQuarter");

-- CreateIndex
CREATE INDEX "EstimateChange_orgId_ticker_idx" ON "EstimateChange"("orgId", "ticker");

-- CreateIndex
CREATE INDEX "EstimateChange_orgId_createdAt_idx" ON "EstimateChange"("orgId", "createdAt");

-- CreateIndex
CREATE INDEX "ThesisClaim_orgId_ticker_idx" ON "ThesisClaim"("orgId", "ticker");

-- CreateIndex
CREATE INDEX "ThesisClaimHistory_claimId_idx" ON "ThesisClaimHistory"("claimId");

-- CreateIndex
CREATE UNIQUE INDEX "TenantApiKey_keyHash_key" ON "TenantApiKey"("keyHash");

-- CreateIndex
CREATE INDEX "TenantApiKey_orgId_idx" ON "TenantApiKey"("orgId");

-- CreateIndex
CREATE INDEX "TenantApiKey_keyHash_idx" ON "TenantApiKey"("keyHash");

-- CreateIndex
CREATE INDEX "CompanyWorkspace_orgId_idx" ON "CompanyWorkspace"("orgId");

-- CreateIndex
CREATE INDEX "CompanyWorkspace_ticker_idx" ON "CompanyWorkspace"("ticker");

-- CreateIndex
CREATE UNIQUE INDEX "CompanyWorkspace_orgId_ticker_key" ON "CompanyWorkspace"("orgId", "ticker");

-- CreateIndex
CREATE INDEX "ModelVersion_workspaceId_idx" ON "ModelVersion"("workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "ModelVersion_workspaceId_versionTag_key" ON "ModelVersion"("workspaceId", "versionTag");

-- CreateIndex
CREATE INDEX "WorkspaceProposal_workspaceId_idx" ON "WorkspaceProposal"("workspaceId");

-- CreateIndex
CREATE INDEX "WorkspaceProposal_workspaceId_status_idx" ON "WorkspaceProposal"("workspaceId", "status");

-- CreateIndex
CREATE INDEX "WorkspaceChangeEvent_workspaceId_sequenceNumber_idx" ON "WorkspaceChangeEvent"("workspaceId", "sequenceNumber");

-- CreateIndex
CREATE INDEX "WorkspaceChangeEvent_orgId_ticker_createdAt_idx" ON "WorkspaceChangeEvent"("orgId", "ticker", "createdAt");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserSession" ADD CONSTRAINT "UserSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportHistory" ADD CONSTRAINT "ReportHistory_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportHistory" ADD CONSTRAINT "ReportHistory_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportHistory" ADD CONSTRAINT "ReportHistory_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExtractionJob" ADD CONSTRAINT "ExtractionJob_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExtractionJob" ADD CONSTRAINT "ExtractionJob_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentPage" ADD CONSTRAINT "DocumentPage_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "Document"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentTable" ADD CONSTRAINT "DocumentTable_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "Document"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentTable" ADD CONSTRAINT "DocumentTable_pageNo_documentId_fkey" FOREIGN KEY ("pageNo", "documentId") REFERENCES "DocumentPage"("pageNo", "documentId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApiKey" ADD CONSTRAINT "ApiKey_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CorrectionProposal" ADD CONSTRAINT "CorrectionProposal_reviewedBy_fkey" FOREIGN KEY ("reviewedBy") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResearchSession" ADD CONSTRAINT "ResearchSession_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConversationMessage" ADD CONSTRAINT "ConversationMessage_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "ResearchSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentMemory" ADD CONSTRAINT "AgentMemory_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ToolCall" ADD CONSTRAINT "ToolCall_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "ResearchSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResearchPlan" ADD CONSTRAINT "ResearchPlan_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "ResearchSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubagentRun" ADD CONSTRAINT "SubagentRun_planId_fkey" FOREIGN KEY ("planId") REFERENCES "ResearchPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SandboxArtifact" ADD CONSTRAINT "SandboxArtifact_runId_fkey" FOREIGN KEY ("runId") REFERENCES "SubagentRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScrapeJob" ADD CONSTRAINT "ScrapeJob_runId_fkey" FOREIGN KEY ("runId") REFERENCES "SubagentRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SteeringEvent" ADD CONSTRAINT "SteeringEvent_planId_fkey" FOREIGN KEY ("planId") REFERENCES "ResearchPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BillingEvent" ADD CONSTRAINT "BillingEvent_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CoverageCompany" ADD CONSTRAINT "CoverageCompany_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventState" ADD CONSTRAINT "EventState_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventState" ADD CONSTRAINT "EventState_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "MarketEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventState" ADD CONSTRAINT "EventState_coverageCompanyId_fkey" FOREIGN KEY ("coverageCompanyId") REFERENCES "CoverageCompany"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuarterlyForecast" ADD CONSTRAINT "QuarterlyForecast_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EarningsVariance" ADD CONSTRAINT "EarningsVariance_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EarningsVariance" ADD CONSTRAINT "EarningsVariance_forecastId_fkey" FOREIGN KEY ("forecastId") REFERENCES "QuarterlyForecast"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EstimateChange" ADD CONSTRAINT "EstimateChange_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ThesisClaim" ADD CONSTRAINT "ThesisClaim_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ThesisClaimHistory" ADD CONSTRAINT "ThesisClaimHistory_claimId_fkey" FOREIGN KEY ("claimId") REFERENCES "ThesisClaim"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenantApiKey" ADD CONSTRAINT "TenantApiKey_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanyWorkspace" ADD CONSTRAINT "CompanyWorkspace_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ModelVersion" ADD CONSTRAINT "ModelVersion_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "CompanyWorkspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkspaceProposal" ADD CONSTRAINT "WorkspaceProposal_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "CompanyWorkspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkspaceChangeEvent" ADD CONSTRAINT "WorkspaceChangeEvent_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "CompanyWorkspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Full-text search GIN index for DocumentPage (idempotent)
CREATE INDEX IF NOT EXISTS "document_page_search_idx" ON "DocumentPage" USING gin(to_tsvector('english', coalesce("nativeText", '') || ' ' || coalesce("ocrText", '')));
