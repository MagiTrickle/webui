import { expect, type Page } from "@playwright/test";

export async function mockStoppedJournal(page: Page) {
  const state = {
    enabled: false,
    capacity: 50000,
    count: 0,
    memory_limit: 1048576,
    memory_used: 0,
    dropped: 0,
  };
  await page.route("**/system/dns/capture", (route) => {
    expect(route.request().method()).toBe("GET");
    return route.fulfill({ json: state });
  });
  await page.route("**/dns/journal", (route) =>
    route.fulfill({
      contentType: "text/event-stream",
      body: `event: hello\ndata: ${JSON.stringify({ ...state, size: state.capacity, resumed: false })}\n\n`,
    }),
  );
}
