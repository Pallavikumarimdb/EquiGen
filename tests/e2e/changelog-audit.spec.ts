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

test.describe("Institutional Change Log & Cryptographic Provenance E2E", () => {
  test.use({ extraHTTPHeaders: {} });

  test("captures manual grid edits & AI Copilot patches, verifies SHA-256 chain, compares revisions, annotates, and executes audit-safe rollback", async ({
    page,
    context,
  }) => {
    test.setTimeout(120000);
    const user = makeUniqueUser("changelogE2E");
    const token = await signupSessionCookie(page.request, user);
    await context.addCookies([
      {
        name: "session_token",
        value: token,
        domain: "localhost",
        path: "/",
      },
    ]);

    // Deterministic coverage history so RELIANCE workspace loads immediately
    await page.route("**/api/history*", async (route) => {
      if (route.request().method() === "GET") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([
            {
              id: "e2e-rel-changelog-1",
              companyName: "Reliance Industries Limited",
              fileName: "Reliance_Changelog_E2E.json",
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
                  rationale: ["Jio ARPU expansion"],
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

    const patchId = "patch_changelog_e2e_c2";
    await page.route("**/api/agent/chat*", async (route) => {
      if (route.request().method() !== "POST") {
        await route.continue();
        return;
      }
      const reqBody = route.request().postDataJSON() as Record<string, unknown>;
      const liveWs = reqBody.liveWorkspace as { activeSheetName?: string } | undefined;
      const sheetName = liveWs?.activeSheetName || "Assumptions";

      const events = [
        { type: "meta", modelUsed: "e2e-mock-model", source: "groq", visitedUrls: [] },
        {
          type: "workspace_patch",
          patch: {
            id: patchId,
            kind: "excel_cells",
            title: `Update ${sheetName}!C2 to 999`,
            reason: "E2E audit trail copilot patch",
            citation: "BSE-500325-Q2FY26",
            ticker: "RELIANCE",
            status: "pending",
            diffs: [
              {
                target: `${sheetName}!C2`,
                label: "Jio ARPU FY26E",
                before: "212",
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
          text: `Prepared diff-card to set **${sheetName}!C2** to **999**.`,
        },
        { type: "done" },
      ];

      await route.fulfill({
        status: 200,
        contentType: "text/event-stream",
        body: events.map((ev) => `data: ${JSON.stringify(ev)}\n\n`).join(""),
      });
    });

    await page.goto("/");

    const cellC2 = page.locator("#excel-cell-C2").first();
    await expect(cellC2).toBeVisible({ timeout: 30000 });

    // 1. Perform a direct manual Excel cell edit on C2 -> 212
    await cellC2.dblclick();
    const cellInput = cellC2.locator("input");
    await expect(cellInput).toBeVisible();
    await cellInput.fill("212");
    await cellInput.press("Enter");
    await expect(cellC2).toContainText("212");

    // 2. Apply an AI Copilot Diff-Card patch on C2 -> 999
    await page.locator("#workspace-copilot-toggle-reliance").click();
    const drawer = page.locator("#workspace-copilot-drawer");
    await expect(drawer).toBeVisible();
    const copilotTextarea = drawer.getByPlaceholder(/Ask Copilot about RELIANCE/i);
    await copilotTextarea.fill("Set C2 to 999");
    await copilotTextarea.press("Enter");

    const diffCard = drawer.getByTestId(`diff-card-${patchId}`);
    await expect(diffCard).toBeVisible({ timeout: 10000 });
    await diffCard.getByRole("button", { name: "Apply Change" }).click();
    await expect(cellC2).toContainText("999");

    // Close copilot drawer for unobstructed Change Log interaction
    await page.locator("#workspace-copilot-toggle-reliance").click();

    // 3. Open the Change Log sub-tab
    const changeLogSubTab = page.locator("#workspace-subtab-reliance-changelog");
    await expect(changeLogSubTab).toBeVisible();
    await changeLogSubTab.click();

    // Verify SHA-256 cryptographic badge & diagnostics drawer
    const chainBadge = page.getByTestId("changelog-chain-badge");
    await expect(chainBadge).toBeVisible({ timeout: 10000 });
    await expect(chainBadge).toContainText("Verified SHA-256 Chain");
    await chainBadge.click();
    await expect(page.getByText(/Cryptographic Provenance Proof/i)).toBeVisible();

    // Verify both AI Copilot & Manual Grid Edit appear in timeline
    await expect(page.getByText(/Update Assumptions!C2 to 999/i).first()).toBeVisible();
    await expect(page.getByText(/Manual Cell Edit:.*\(C2\)/i).first()).toBeVisible();

    // Test category filter chips
    await page.getByRole("button", { name: "Manual Edits" }).click();
    await expect(page.getByText(/Manual Cell Edit:.*\(C2\)/i).first()).toBeVisible();
    await expect(page.getByText(/Update Assumptions!C2 to 999/i)).toHaveCount(0);

    await page.getByRole("button", { name: "AI Copilot" }).click();
    await expect(page.getByText(/Update Assumptions!C2 to 999/i).first()).toBeVisible();

    await page.getByRole("button", { name: "All Events" }).click();

    // Test Side-by-Side Revision Diff Matrix
    await page.getByRole("button", { name: /Compare Revisions/i }).click();
    await expect(page.getByText(/Side-by-Side Revision Diff Matrix/i)).toBeVisible();
    await expect(page.getByRole("cell", { name: "Assumptions!C2" }).first()).toBeVisible();

    // Test Supervisory Note annotation on the newest (expanded) event
    const noteInput = page.getByPlaceholder(/Attach supervisory review or SEBI compliance note/i).first();
    await expect(noteInput).toBeVisible();
    await noteInput.fill("E2E Sign-off: Q2 ARPU verified against BSE filing");
    await page.getByRole("button", { name: "Add Note" }).first().click();
    await expect(page.getByText("E2E Sign-off: Q2 ARPU verified against BSE filing")).toBeVisible();

    // Test Audit-Safe two-step Rollback of the AI Copilot patch (999 -> 212)
    await page.getByRole("button", { name: "Rollback Change" }).first().click();
    await page.getByRole("button", { name: "Confirm Restore" }).first().click();
    await expect(page.locator("span", { hasText: /Audit Rollback/i }).first()).toBeVisible();
    await expect(chainBadge).toContainText("Verified SHA-256 Chain");

    // Click Cell Ref on the timeline to jump back to Workbook & confirm C2 reverted to 212
    const cellJumpBtn = page.getByRole("button", { name: "Assumptions!C2" }).first();
    await cellJumpBtn.click();
    await expect(page.locator("#excel-cell-C2").first()).toContainText("212", { timeout: 10000 });
  });
});

