/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { getPlan } from "@/lib/billing/plans";
import { checkReportQuota } from "@/lib/billing/entitlements";
import { signJWT, verifyJWT } from "@/lib/utils/jwt";
import { hashPassword, comparePassword } from "@/lib/utils/password";
import { encryptKey, decryptKey } from "@/lib/utils/api-keys";
import { isSafeOutboundUrl } from "@/lib/utils/ssrf-guard";
import { prisma } from "@/lib/db";

describe("User & Subscription Management End-to-End Suite", () => {
  beforeEach(() => {
    vi.stubEnv("JWT_SECRET", "test-secret-with-at-least-32-characters-for-jwt-signing");
    vi.stubEnv("ENCRYPTION_KEY", "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  describe("1. User Management, Passwords & Session JWT Lifecycle", () => {
    it("hashes passwords securely and verifies correctly", async () => {
      const mockPassword = "mock-user-secret-pass-123!";
      const hash = await hashPassword(mockPassword);
      expect(hash).not.toBe(mockPassword);
      expect(hash.startsWith("$2")).toBe(true);

      const isValid = await comparePassword(mockPassword, hash);
      expect(isValid).toBe(true);

      const isInvalid = await comparePassword("WrongPassword!", hash);
      expect(isInvalid).toBe(false);
    });

    it("mints, signs, and verifies session JWT with user identity", async () => {
      const userPayload = {
        userId: "user_test_123",
        email: "analyst@hedgefund.in",
        name: "Test Analyst",
        role: "analyst",
        orgId: "org_acme_capital",
        sebiRegNo: null,
      };
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
      const token = await signJWT(userPayload, expiresAt);
      expect(token).toBeTruthy();

      const decoded = await verifyJWT(token);
      expect(decoded).toBeTruthy();
      expect(decoded?.userId).toBe(userPayload.userId);
      expect(decoded?.email).toBe(userPayload.email);
      expect(decoded?.orgId).toBe(userPayload.orgId);
    });

    it("rejects expired JWT tokens", async () => {
      const userPayload = {
        userId: "user_expired",
        email: "expired@hedgefund.in",
        name: "Expired Analyst",
        role: "analyst",
        orgId: "org_expired",
        sebiRegNo: null,
      };
      // Expired 10 seconds ago
      const pastExpiresAt = new Date(Date.now() - 10_000);
      const token = await signJWT(userPayload, pastExpiresAt);

      const decoded = await verifyJWT(token);
      expect(decoded).toBeNull();
    });

    it("strictly validates SEBI Research Analyst registration number format", () => {
      const sebiRegex = /^INH[0-9]{9}$/;
      expect(sebiRegex.test("INH000012345")).toBe(true);
      expect(sebiRegex.test("INH123456789")).toBe(true);
      expect(sebiRegex.test("INH12345")).toBe(false); // too short
      expect(sebiRegex.test("INA000012345")).toBe(false); // wrong prefix (RIA instead of RA)
      expect(sebiRegex.test("INH000012345A")).toBe(false); // non-digit
      expect(sebiRegex.test("<script>")).toBe(false);
    });
  });

  describe("2. Free Tier Quota: Max 2 Active Runs at a Time, Max 10 Runs/Month", () => {
    it("configures free tier with 10 reports/month and max 2 concurrent runs", () => {
      const freePlan = getPlan("free");
      expect(freePlan.reportsPerMonth).toBe(10);
      expect(freePlan.maxConcurrentRuns).toBe(2);
    });

    it("allows free user to create 1st and 2nd run when dashboard has < 2 runs", async () => {
      // Mock DB: 0 existing reports, 0 active plans, 0 active jobs, 0 billing events
      vi.spyOn(prisma.subscription, "findUnique").mockResolvedValue(null);
      vi.spyOn(prisma.billingEvent, "count").mockResolvedValue(0);
      vi.spyOn(prisma.reportHistory, "findMany").mockResolvedValue([]);
      vi.spyOn(prisma.researchPlan, "findMany").mockResolvedValue([]);
      vi.spyOn(prisma.extractionJob, "findMany").mockResolvedValue([]);
      vi.spyOn(prisma.user, "count").mockResolvedValue(1);

      const decision0 = await checkReportQuota("org_free_user");
      expect(decision0.allowed).toBe(true);
      expect(decision0.activeExistingRuns).toBe(0);
      expect(decision0.reportsUsed).toBe(0);

      // Now with 1 existing run in dashboard
      vi.spyOn(prisma.reportHistory, "findMany").mockResolvedValue([
        { id: "rep_1", createdAt: new Date() } as any,
      ]);
      const decision1 = await checkReportQuota("org_free_user");
      expect(decision1.allowed).toBe(true);
      expect(decision1.activeExistingRuns).toBe(1);
    });

    it("blocks 3rd run when 2 runs currently exist in dashboard (max 2 at a time)", async () => {
      vi.spyOn(prisma.subscription, "findUnique").mockResolvedValue(null);
      vi.spyOn(prisma.billingEvent, "count").mockResolvedValue(2);
      vi.spyOn(prisma.reportHistory, "findMany").mockResolvedValue([
        { id: "rep_1", createdAt: new Date() } as any,
        { id: "rep_2", createdAt: new Date() } as any,
      ]);
      vi.spyOn(prisma.researchPlan, "findMany").mockResolvedValue([]);
      vi.spyOn(prisma.extractionJob, "findMany").mockResolvedValue([]);
      vi.spyOn(prisma.user, "count").mockResolvedValue(1);

      const decision = await checkReportQuota("org_free_user");
      expect(decision.allowed).toBe(false);
      expect(decision.code).toBe("concurrent_limit_exceeded");
      expect(decision.activeExistingRuns).toBe(2);
      expect(decision.reason).toContain("maximum of 2 active research runs in your dashboard at a time");
    });

    it("allows creating a new run after user deletes an existing run from sidebar", async () => {
      vi.spyOn(prisma.subscription, "findUnique").mockResolvedValue(null);
      // User consumed 2 runs in the past, but deleted 1 from sidebar, leaving 1 active in DB:
      vi.spyOn(prisma.billingEvent, "count").mockResolvedValue(2);
      vi.spyOn(prisma.reportHistory, "findMany").mockResolvedValue([
        { id: "rep_2", createdAt: new Date() } as any,
      ]);
      vi.spyOn(prisma.researchPlan, "findMany").mockResolvedValue([]);
      vi.spyOn(prisma.extractionJob, "findMany").mockResolvedValue([]);
      vi.spyOn(prisma.user, "count").mockResolvedValue(1);

      const decision = await checkReportQuota("org_free_user");
      expect(decision.allowed).toBe(true);
      expect(decision.activeExistingRuns).toBe(1); // 1 active existing run (< 2 max concurrent)
      expect(decision.reportsUsed).toBe(2); // 2 used towards 10/month cap
    });

    it("strictly blocks exceeding 10 runs/month even if user deletes all runs from sidebar", async () => {
      vi.spyOn(prisma.subscription, "findUnique").mockResolvedValue(null);
      // User created 10 runs this month (immutable billing event count is 10)
      vi.spyOn(prisma.billingEvent, "count").mockResolvedValue(10);
      // User deleted existing runs from sidebar so only 1 remains in DB:
      vi.spyOn(prisma.reportHistory, "findMany").mockResolvedValue([
        { id: "rep_10", createdAt: new Date() } as any,
      ]);
      vi.spyOn(prisma.researchPlan, "findMany").mockResolvedValue([]);
      vi.spyOn(prisma.extractionJob, "findMany").mockResolvedValue([]);
      vi.spyOn(prisma.user, "count").mockResolvedValue(1);

      const decision = await checkReportQuota("org_free_user");
      expect(decision.allowed).toBe(false);
      expect(decision.code).toBe("quota_exceeded");
      expect(decision.reportsUsed).toBe(10);
      expect(decision.activeExistingRuns).toBe(1);
      expect(decision.reason).toContain("consumed all 10 reports for this month");
      expect(decision.reason).toContain("Deleting saved reports");
    });
  });

  describe("3. Paid Customer Access as Promised on Paywall", () => {
    it("allows starter tier 10 reports with no concurrent dashboard limit", async () => {
      vi.spyOn(prisma.subscription, "findUnique").mockResolvedValue({
        id: "sub_starter",
        orgId: "org_starter",
        planId: "starter",
        status: "active",
        seats: 1,
      } as any);

      // Starter has 5 existing reports in dashboard
      vi.spyOn(prisma.billingEvent, "count").mockResolvedValue(5);
      vi.spyOn(prisma.reportHistory, "findMany").mockResolvedValue([
        { id: "rep_1", createdAt: new Date() } as any,
        { id: "rep_2", createdAt: new Date() } as any,
        { id: "rep_3", createdAt: new Date() } as any,
        { id: "rep_4", createdAt: new Date() } as any,
        { id: "rep_5", createdAt: new Date() } as any,
      ]);
      vi.spyOn(prisma.researchPlan, "findMany").mockResolvedValue([]);
      vi.spyOn(prisma.extractionJob, "findMany").mockResolvedValue([]);
      vi.spyOn(prisma.user, "count").mockResolvedValue(1);

      const decision = await checkReportQuota("org_starter");
      // Not blocked by concurrent limit (maxConcurrentRuns is null for starter)
      expect(decision.allowed).toBe(true);
      expect(decision.plan.id).toBe("starter");
      expect(decision.reportsUsed).toBe(5);
      expect(decision.reportsLimit).toBe(10);
    });

    it("allows pro tier 40 reports and boutique desk features", async () => {
      vi.spyOn(prisma.subscription, "findUnique").mockResolvedValue({
        id: "sub_pro",
        orgId: "org_pro",
        planId: "pro",
        status: "active",
        seats: 3,
      } as any);

      vi.spyOn(prisma.billingEvent, "count").mockResolvedValue(30);
      vi.spyOn(prisma.reportHistory, "findMany").mockResolvedValue([]);
      vi.spyOn(prisma.researchPlan, "findMany").mockResolvedValue([]);
      vi.spyOn(prisma.extractionJob, "findMany").mockResolvedValue([]);
      vi.spyOn(prisma.user, "count").mockResolvedValue(2);

      const decision = await checkReportQuota("org_pro");
      expect(decision.allowed).toBe(true);
      expect(decision.plan.id).toBe("pro");
      expect(decision.reportsLimit).toBe(40);
    });

    it("allows desk tier unlimited reports", async () => {
      vi.spyOn(prisma.subscription, "findUnique").mockResolvedValue({
        id: "sub_desk",
        orgId: "org_desk",
        planId: "desk",
        status: "active",
        seats: 10,
      } as any);

      vi.spyOn(prisma.billingEvent, "count").mockResolvedValue(500);
      vi.spyOn(prisma.reportHistory, "findMany").mockResolvedValue([]);
      vi.spyOn(prisma.researchPlan, "findMany").mockResolvedValue([]);
      vi.spyOn(prisma.extractionJob, "findMany").mockResolvedValue([]);
      vi.spyOn(prisma.user, "count").mockResolvedValue(8);

      const decision = await checkReportQuota("org_desk");
      expect(decision.allowed).toBe(true);
      expect(decision.plan.id).toBe("desk");
      expect(decision.reportsLimit).toBeNull(); // Unlimited
    });
  });

  describe("4. LLM BYOK End-to-End Encryption & Security", () => {
    it("encrypts and decrypts provider API keys using AES-256-GCM", () => {
      const rawApiKey = "gsk_live_secret_analyst_key_987654321";
      const encrypted = encryptKey(rawApiKey);
      expect(encrypted).not.toBe(rawApiKey);
      expect(encrypted.split(":").length).toBe(3); // iv:tag:ciphertext

      const decrypted = decryptKey(encrypted);
      expect(decrypted).toBe(rawApiKey);
    });

    it("rejects corrupted ciphertext or tampered auth tags", () => {
      const rawApiKey = "sk-ant-api03-secret-key";
      const encrypted = encryptKey(rawApiKey);
      const parts = encrypted.split(":");
      // Tamper with ciphertext
      const corruptedCiphertext = parts[0] + ":" + parts[1] + ":" + "deadbeef" + parts[2].slice(8);
      expect(() => decryptKey(corruptedCiphertext)).toThrow();
    });
  });

  describe("5. Rigorous SSRF Guard & Outbound Security Audit", () => {
    it("blocks localhost, loopback, and local resolution aliases", () => {
      expect(isSafeOutboundUrl("http://localhost:11434")).toBe(false);
      expect(isSafeOutboundUrl("http://127.0.0.1:8000")).toBe(false);
      expect(isSafeOutboundUrl("http://127.127.127.127:3000")).toBe(false);
      expect(isSafeOutboundUrl("http://app.internal/api")).toBe(false);
      expect(isSafeOutboundUrl("http://service.local/keys")).toBe(false);
    });

    it("blocks AWS / GCP / Azure Cloud Metadata IP (169.254.169.254)", () => {
      expect(isSafeOutboundUrl("http://169.254.169.254/latest/meta-data/")).toBe(false);
      expect(isSafeOutboundUrl("http://169.254.169.254:80/computeMetadata/v1/")).toBe(false);
      expect(isSafeOutboundUrl("http://[::ffff:169.254.169.254]/")).toBe(false);
    });

    it("blocks private RFC 1918 subnets (10.x, 172.16-31.x, 192.168.x)", () => {
      expect(isSafeOutboundUrl("http://10.0.0.1:8080/admin")).toBe(false);
      expect(isSafeOutboundUrl("http://172.16.5.10/database")).toBe(false);
      expect(isSafeOutboundUrl("http://172.31.255.254/secret")).toBe(false);
      expect(isSafeOutboundUrl("http://192.168.1.1/router")).toBe(false);
    });

    it("blocks decimal and hex encoded IP bypasses", () => {
      // 2130706433 = 127.0.0.1 in integer
      expect(isSafeOutboundUrl("http://2130706433")).toBe(false);
      // 0x7f000001 = 127.0.0.1 in hex
      expect(isSafeOutboundUrl("http://0x7f000001")).toBe(false);
    });

    it("allows genuine public HTTPS URLs", () => {
      expect(isSafeOutboundUrl("https://api.groq.com/openai/v1/chat/completions")).toBe(true);
      expect(isSafeOutboundUrl("https://api.openai.com/v1")).toBe(true);
      expect(isSafeOutboundUrl("https://openrouter.ai/api/v1")).toBe(true);
      expect(isSafeOutboundUrl("https://api.anthropic.com/v1")).toBe(true);
      expect(isSafeOutboundUrl("https://nsearchives.nseindia.com/corporate/filing.pdf")).toBe(true);
    });
  });
});

