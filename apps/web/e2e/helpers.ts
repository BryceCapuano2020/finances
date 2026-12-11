import type { Page } from "@playwright/test";

export const ROUTES = [
  "/",
  "/accounts",
  "/transactions",
  "/cash-flow",
  "/budget",
  "/recurring",
  "/categories",
  "/rules",
  "/goals",
  "/insights",
  "/connections",
];

export const openDemo = async (page: Page, route: string) => {
  await page.goto(`/?demo#${route}`);
  await page.locator("main").waitFor();
};

export const reviewCount = async (page: Page): Promise<number> => {
  const text = await page
    .getByText(/\d+ need review/)
    .first()
    .innerText();
  return Number(text.match(/\d+/)?.[0]);
};
