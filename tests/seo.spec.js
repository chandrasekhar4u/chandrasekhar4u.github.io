const { test, expect } = require("@playwright/test");

test.describe("SEO essentials", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
  });

  test("title and meta description are within the lengths search results show", async ({
    page,
  }) => {
    const title = await page.title();
    expect(title.length).toBeGreaterThanOrEqual(30);
    expect(title.length).toBeLessThanOrEqual(60);
    const description = await page
      .locator('meta[name="description"]')
      .getAttribute("content");
    expect(description.length).toBeGreaterThanOrEqual(70);
    expect(description.length).toBeLessThanOrEqual(160);
  });

  test("canonical, og:url and social image are absolute HTTPS URLs on kakarla.in", async ({
    page,
  }) => {
    const canonical = await page
      .locator('link[rel="canonical"]')
      .getAttribute("href");
    expect(canonical).toBe("https://kakarla.in/");
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute(
      "content",
      canonical,
    );
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
      "content",
      /^https:\/\/kakarla\.in\//,
    );
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      "content",
      /index/,
    );
  });

  test("one h1 and no skipped heading levels, sidebar included", async ({
    page,
  }) => {
    const levels = await page.evaluate(() =>
      [...document.querySelectorAll("h1, h2, h3, h4, h5, h6")].map((h) =>
        Number(h.tagName[1]),
      ),
    );
    expect(levels.filter((l) => l === 1)).toHaveLength(1);
    expect(levels[0]).toBe(1);
    for (let i = 1; i < levels.length; i++) {
      expect(
        levels[i] - levels[i - 1],
        `heading ${i} jumps from h${levels[i - 1]} to h${levels[i]}`,
      ).toBeLessThanOrEqual(1);
    }
    // Sidebar section titles are real headings, not role="heading" spans.
    await expect(page.locator('[role="heading"]')).toHaveCount(0);
    await expect(page.locator(".sidebar-wrapper summary h2")).toHaveText([
      "Education",
      "Languages",
      "Interests",
    ]);
  });

  test("structured data only uses types it can satisfy", async ({ page }) => {
    const nodes = (
      await page.locator('script[type="application/ld+json"]').allTextContents()
    )
      .map((text) => JSON.parse(text))
      .flatMap((doc) => doc["@graph"] || [doc]);
    for (const node of nodes) {
      // Google requires at least two ListItems in a BreadcrumbList.
      if (node["@type"] === "BreadcrumbList")
        expect(node.itemListElement.length).toBeGreaterThanOrEqual(2);
    }
    expect(nodes.map((n) => n["@type"])).toContain("ProfilePage");
  });

  test("links to this site open in the same tab; external new-tab links carry noopener", async ({
    page,
  }) => {
    const links = await page
      .locator("a[href]")
      .evaluateAll((as) =>
        as.map((a) => ({ href: a.href, target: a.target, rel: a.rel })),
      );
    for (const link of links) {
      const own = new URL(link.href).hostname === "kakarla.in";
      if (own) expect(link.target, link.href).not.toBe("_blank");
      if (link.target === "_blank")
        expect(link.rel, link.href).toContain("noopener");
    }
  });
});
