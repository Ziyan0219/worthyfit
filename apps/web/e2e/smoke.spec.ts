import { test, expect } from "@playwright/test";

test("home renders placeholder", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("placeholder")).toHaveText(/Plan 1 complete/);
});
