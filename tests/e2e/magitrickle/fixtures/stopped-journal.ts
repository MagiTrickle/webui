import { expect, type Page } from "@playwright/test";

export async function mockStoppedJournal(page: Page) {
  const state = { enabled: false, capacity: 1000 };
  await page.route("**/system/dns/capture", (route) => {
    expect(route.request().method()).toBe("GET");
    return route.fulfill({ json: state });
  });
  await page.route("**/dns/journal", (route) =>
    route.fulfill({
      contentType: "text/event-stream",
      body: `event: hello\ndata: ${JSON.stringify({ enabled: false, size: state.capacity, resumed: false })}\n\n`,
    }),
  );
}
