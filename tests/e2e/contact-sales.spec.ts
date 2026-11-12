import { test, expect } from "@playwright/test";

function makeUniqueUser(prefix: string) {
  const stamp = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  return {
    name: `${prefix} User`,
    email: `${prefix}_${stamp}@equigen-e2e.example`,
    password: "Password123!",
    role: "analyst",
    orgName: `E2E Sales Org ${stamp}`,
  };
}

test.describe("Contact Sales Fallback Flow E2E", () => {
  test.use({ extraHTTPHeaders: {} });

  test("renders /contact-sales publicly with preselected plan and pallavikumari2000mdb@gmail.com", async ({
    page,
  }) => {
    await page.goto("/contact-sales?plan=pro&cycle=yearly");
    await expect(page.getByRole("heading", { name: /Contact Sales/i })).toBeVisible({
      timeout: 30000,
    });
    const emailLink = page.getByTestId("contact-sales-email");
    await expect(emailLink).toHaveText("pallavikumari2000mdb@gmail.com");
    await expect(emailLink).toHaveAttribute(
      "href",
      "mailto:pallavikumari2000mdb@gmail.com"
    );
  });

  test("redirects signed-in user from /billing Contact Sales CTA to /contact-sales", async ({
    page,
    context,
  }) => {
    test.setTimeout(90000);
    const user = makeUniqueUser("salesE2E");
    const signupRes = await page.request.post("/api/auth/signup", { data: user });
    expect(signupRes.ok()).toBe(true);
    const setCookie = signupRes.headers()["set-cookie"] || "";
    const match = setCookie.match(/session_token=([^;]+)/);
    expect(match?.[1]).toBeTruthy();

    await context.addCookies([
      {
        name: "session_token",
        value: match![1],
        domain: "localhost",
        path: "/",
      },
    ]);

    // Ensure Dodo appears unconfigured so Contact Sales buttons render deterministically
    await page.route("**/api/billing/subscription*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          planId: "free",
          planName: "Free",
          status: "none",
          cancelAtPeriodEnd: false,
          currentPeriodEnd: null,
          seats: 1,
          usage: {
            reportsUsed: 0,
            reportsLimit: 3,
            reportsRemaining: 3,
            seatsUsed: 1,
            resetsAt: new Date(Date.now() + 86400000).toISOString(),
            exempt: false,
          },
          billingConfigured: false,
        }),
      });
    });

    await page.goto("/billing");
    const contactBtn = page.getByRole("link", { name: /Contact Sales/i }).first();
    await expect(contactBtn).toBeVisible({ timeout: 20000 });
    await contactBtn.click();

    await expect(page).toHaveURL(/\/contact-sales/);
    await expect(page.getByTestId("contact-sales-email")).toHaveText(
      "pallavikumari2000mdb@gmail.com"
    );
  });
});

