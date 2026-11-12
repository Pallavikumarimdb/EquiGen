import { test, expect } from "@playwright/test";

function makeUniqueUser(prefix: string) {
  const stamp = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  return {
    name: `${prefix} Analyst`,
    email: `${prefix}_${stamp}@equigen-e2e.example`,
    password: "Password123!",
    role: "analyst",
    orgName: `E2E Org ${prefix} ${stamp}`,
  };
}

async function signupSessionCookie(
  request: import("@playwright/test").APIRequestContext,
  user: ReturnType<typeof makeUniqueUser>
) {
  const res = await request.post("/api/auth/signup", { data: user });
  expect(res.ok()).toBe(true);
  const setCookie = res.headers()["set-cookie"] || "";
  const match = setCookie.match(/session_token=([^;]+)/);
  expect(match?.[1]).toBeTruthy();
  return match![1];
}

test.describe("Agent Chat & Live Workspace Intelligence E2E", () => {
  test.use({ extraHTTPHeaders: {} });

  test("enforces tenant isolation on persistent memory & shared chat session APIs", async ({
    playwright,
  }) => {
    test.setTimeout(90000);
    const anonCtx = await playwright.request.newContext({
      baseURL: process.env.PLAYWRIGHT_BASE_URL || "http://localhost:3000",
      extraHTTPHeaders: {},
    });

    const unauthMem = await anonCtx.get("/api/agent/memory?ticker=RELIANCE");
    expect(unauthMem.status()).toBe(401);

    const unauthChat = await anonCtx.get("/api/agent/chat?ticker=RELIANCE");
    expect(unauthChat.status()).toBe(401);

    // Org A signs up & creates a durable memory entry
    const userA = makeUniqueUser("orgA");
    const cookieA = await signupSessionCookie(anonCtx, userA);

    const createMem = await anonCtx.post("/api/agent/memory", {
      headers: { Cookie: `session_token=${cookieA}` },
      data: {
        ticker: "RELIANCE",
        scope: "model_convention",
        key: "wacc_rule_e2e",
        content: "Use 11.5% WACC baseline for RELIANCE valuation",
        pinned: true,
      },
    });
    expect(createMem.status()).toBe(201);
    const createdBody = await createMem.json();
    const memId = createdBody.memory?.id as string;
    expect(memId).toBeTruthy();

    // Verify Org A reads it back
    const listA = await anonCtx.get("/api/agent/memory?ticker=RELIANCE", {
      headers: { Cookie: `session_token=${cookieA}` },
    });
    expect(listA.status()).toBe(200);
    const listABody = await listA.json();
    expect(
      listABody.memories.some((m: { id: string }) => m.id === memId)
    ).toBe(true);

    // Org B signs up & tries to mutate/delete Org A's memory -> must get 403
    const userB = makeUniqueUser("orgB");
    const cookieB = await signupSessionCookie(anonCtx, userB);

    const listB = await anonCtx.get("/api/agent/memory?ticker=RELIANCE", {
      headers: { Cookie: `session_token=${cookieB}` },
    });
    expect(listB.status()).toBe(200);
    const listBBody = await listB.json();
    expect(
      listBBody.memories.some((m: { id: string }) => m.id === memId)
    ).toBe(false);

    const crossPatch = await anonCtx.patch("/api/agent/memory", {
      headers: { Cookie: `session_token=${cookieB}` },
      data: { id: memId, pinned: false },
    });
    expect(crossPatch.status()).toBe(403);

    const crossDelete = await anonCtx.delete(`/api/agent/memory?id=${memId}`, {
      headers: { Cookie: `session_token=${cookieB}` },
    });
    expect(crossDelete.status()).toBe(403);

    // Owner cleanup succeeds
    const ownerDelete = await anonCtx.delete(`/api/agent/memory?id=${memId}`, {
      headers: { Cookie: `session_token=${cookieA}` },
    });
    expect(ownerDelete.status()).toBe(200);

    await anonCtx.dispose();
  });

  test("streams live Excel telemetry, executes Diff-Card Apply & One-Click Undo, persists Memory across reload, and shares thread with Agent Chat", async ({
    page,
    context,
  }) => {
    test.setTimeout(120000);
    const user = makeUniqueUser("workspaceE2E");
    const token = await signupSessionCookie(page.request, user);
    await context.addCookies([
      {
        name: "session_token",
        value: token,
        domain: "localhost",
        path: "/",
      },
    ]);

    // Provide one completed RELIANCE coverage report so Model Workspace loads RELIANCE immediately
    await page.route("**/api/history*", async (route) => {
      if (route.request().method() === "GET") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([
            {
              id: "e2e-rel-1",
              companyName: "Reliance Industries Limited",
              fileName: "Reliance_E2E_Coverage.json",
              status: "published",
              createdAt: new Date().toISOString(),
              reportData: {
                company: {
                  name: "Reliance Industries Limited",
                  ticker: "RELIANCE",
                  sector: "Energy & Telecom",
                  industry: "Conglomerate",
                  reportDate: "2026-11-12",
                },
                recommendation: {
                  rating: "BUY",
                  targetPrice: 3150,
                  currentPrice: 2850,
                  upsidePotential: 10.5,
                  rationale: ["Jio ARPU expansion", "Retail store productivity"],
                },
                executiveSummary: "Reliance Industries baseline E2E institutional coverage.",
                keyFinancials: { incomeStatement: [], balanceSheet: [], cashFlow: [] },
                valuationAnalysis: "SOTP + 3-statement DCF valuation.",
                investmentRisks: ["Refining margin cyclicality"],
                swotAnalysis: {
                  strengths: ["Digital & Retail scale"],
                  weaknesses: ["High capex intensity"],
                  opportunities: ["5G monetization"],
                  threats: ["Tariff regulation"],
                },
                fiveYearSummary: [],
              },
            },
          ]),
        });
      } else {
        await route.continue();
      }
    });

    let capturedPayload: Record<string, unknown> | null = null;
    const patchId = "patch_e2e_c2_999";

    await page.route("**/api/agent/chat*", async (route) => {
      if (route.request().method() !== "POST") {
        await route.continue();
        return;
      }

      const reqBody = route.request().postDataJSON() as Record<string, unknown>;
      capturedPayload = reqBody;
      const liveWs = reqBody.liveWorkspace as { activeSheetName?: string } | undefined;
      const sheetName = liveWs?.activeSheetName || "Assumptions";

      const events = [
        { type: "meta", modelUsed: "e2e-mock-model", source: "groq", visitedUrls: [] },
        {
          type: "tool_start",
          toolCallId: "tc_1",
          toolName: "workspace_read_range",
          argsSummary: JSON.stringify({ sheetName, range: "A1:E6" }),
        },
        {
          type: "tool_result",
          toolCallId: "tc_1",
          toolName: "workspace_read_range",
          summary: `Read ${sheetName}!A1:E6`,
          durationMs: 14,
        },
        {
          type: "workspace_patch",
          patch: {
            id: patchId,
            kind: "excel_cells",
            title: `Update ${sheetName}!C2 to 999`,
            reason: "E2E deterministic diff-card verification",
            citation: "BSE-500325-E2E",
            ticker: "RELIANCE",
            status: "pending",
            diffs: [
              {
                target: `${sheetName}!C2`,
                label: "Model Assumption C2",
                before: "baseline",
                after: "999",
              },
            ],
            payload: {
              sheetName,
              edits: [{ coord: "C2", newValue: 999 }],
            },
            createdAt: new Date().toISOString(),
          },
        },
        {
          type: "delta",
          text: `Prepared an editable diff-card to set **${sheetName}!C2** to **999**.`,
        },
        { type: "done" },
      ];

      const sseBody = events.map((ev) => `data: ${JSON.stringify(ev)}\n\n`).join("");
      await route.fulfill({
        status: 200,
        contentType: "text/event-stream",
        body: sseBody,
      });
    });

    await page.goto("/");

    // Wait for RELIANCE Excel cell C2 to render inside the workspace workbook
    const cellC2 = page.locator("#excel-cell-C2").first();
    await expect(cellC2).toBeVisible({ timeout: 30000 });
    const originalCellText = ((await cellC2.textContent()) || "").trim();

    // Select C2 so live workspace telemetry broadcasts C2 selection
    await cellC2.click();

    // Open Research Copilot right drawer
    const copilotToggle = page.locator("#workspace-copilot-toggle-reliance");
    await expect(copilotToggle).toBeVisible();
    await copilotToggle.click();

    const drawer = page.locator("#workspace-copilot-drawer");
    await expect(drawer).toBeVisible();
    await expect(drawer.getByText("Shared Thread · Live")).toBeVisible();
    await expect(drawer.locator("span", { hasText: /^C2$/ })).toBeVisible();

    // Add persistent memory via UI Memory Popover (real POST /api/agent/memory -> Neon DB)
    const memoryToggleBtn = drawer.getByTitle("View & manage durable cross-session AI memory");
    await memoryToggleBtn.click();
    const memoryInput = drawer.getByPlaceholder(/Add rule/i);
    await expect(memoryInput).toBeVisible();
    await memoryInput.fill("Always benchmark Reliance Jio ARPU sensitivity in INR Cr");
    const saveMemoryReq = page.waitForResponse(
      (res) => res.url().includes("/api/agent/memory") && res.request().method() === "POST",
      { timeout: 45000 }
    );
    await drawer.getByRole("button", { name: "Save", exact: true }).click();
    const saveMemoryRes = await saveMemoryReq;
    expect(saveMemoryRes.status()).toBe(201);
    await expect(
      drawer.getByText("Always benchmark Reliance Jio ARPU sensitivity in INR Cr")
    ).toBeVisible({ timeout: 15000 });

    // Close popover by clicking Memory toggle button again
    await memoryToggleBtn.click();

    // Send a Copilot prompt that triggers live telemetry + tool badge + diff-card proposal
    const copilotTextarea = drawer.getByPlaceholder(/Ask Copilot about RELIANCE/i);
    await copilotTextarea.fill("Set C2 to 999 based on updated filing");
    await copilotTextarea.press("Enter");

    // Verify tool call badge & diff card render
    await expect(drawer.getByText("workspace_read_range")).toBeVisible({ timeout: 8000 });
    const diffCard = drawer.getByTestId(`diff-card-${patchId}`);
    await expect(diffCard).toBeVisible();

    // Verify real liveWorkspace telemetry & workbook were sent to /api/agent/chat
    expect(capturedPayload).not.toBeNull();
    const sentLiveWs = capturedPayload!.liveWorkspace as {
      selectedRange?: string;
      workbook?: Record<string, unknown>;
    };
    expect(sentLiveWs?.selectedRange).toContain("C2");
    expect(sentLiveWs?.workbook).toBeDefined();

    // Cell C2 should remain unchanged BEFORE clicking Apply Change
    expect(((await cellC2.textContent()) || "").trim()).toBe(originalCellText);

    // Click Apply Change -> Excel cell C2 updates live!
    await diffCard.getByRole("button", { name: "Apply Change" }).click();
    await expect(diffCard.getByText("Applied to Workspace")).toBeVisible();
    await expect(cellC2).toContainText("999");

    // Click One-Click Undo -> Excel cell C2 reverts cleanly to original text!
    await diffCard.getByRole("button", { name: "Undo" }).click();
    await expect(diffCard.getByRole("button", { name: "Re-apply Change" })).toBeVisible();
    await expect(cellC2).toHaveText(originalCellText);

    // Reload page -> verify persisted DB Memory + shared company thread in full-screen Agent Chat
    await page.reload();
    await expect(page.locator("#excel-cell-C2").first()).toBeVisible({ timeout: 30000 });

    // Switch to Agent Chat view
    await page.locator("#nav-tab-agent").click();
    const agentMemoryBtn = page.getByTitle("View & manage durable cross-session AI memory").first();
    await expect(agentMemoryBtn).toBeVisible({ timeout: 15000 });

    // Verify persisted memory survives reload & is present on Agent Chat view
    await agentMemoryBtn.click();
    await expect(
      page.getByText("Always benchmark Reliance Jio ARPU sensitivity in INR Cr")
    ).toBeVisible({ timeout: 15000 });

    // Shared conversation thread prompt should also appear inside Agent Chat view
    await expect(
      page.getByText("Set C2 to 999 based on updated filing").first()
    ).toBeVisible({ timeout: 8000 });
  });
});
