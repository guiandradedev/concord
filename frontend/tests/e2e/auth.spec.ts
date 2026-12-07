import { randomUUID } from "node:crypto";

import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

type TestUser = {
  name: string;
  email: string;
  password: string;
};

function createTestUser(flow: string): TestUser {
  const id = randomUUID();

  return {
    name: `E2E ${flow} ${id.slice(0, 8)}`,
    email: `e2e-${flow}-${id}@example.com`,
    password: "E2ePass123!",
  };
}

async function registerTestUser(request: APIRequestContext, user: TestUser) {
  const apiBaseUrl = process.env.E2E_API_URL ?? "/api";
  const response = await request.post(`${apiBaseUrl}/auth/register`, {
    data: user,
  });

  expect(response.status()).toBe(201);
}

async function signIn(page: Page, user: TestUser) {
  await page.goto("/login?lng=en");
  await page.getByLabel("Email").fill(user.email);
  await page.getByLabel("Password", { exact: true }).fill(user.password);
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(page).toHaveURL(/\/app$/);
}

test.describe("authentication flows", () => {
  test("signs out and blocks access to the private application", async ({ page, request }) => {
    const user = createTestUser("logout");

    await registerTestUser(request, user);
    await signIn(page, user);

    const publicUrl = new URL("/", page.url()).toString();
    await page.getByRole("button", { name: "Sair" }).click();

    await expect(page).toHaveURL(publicUrl);
    await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();

    await page.goto("/app");

    await expect(page).toHaveURL(publicUrl);
    await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();
  });

  test("signs in with an existing account", async ({ page, request }) => {
    const user = createTestUser("login");

    await registerTestUser(request, user);
    await signIn(page, user);

    await expect(page.getByRole("heading", { name: "Iniciar conversa" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Sair" })).toBeVisible();
  });
});
