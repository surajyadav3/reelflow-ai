import { describe, expect, it } from "vitest";
import {
  catalogPath,
  htmlToText,
  isPublicHttpsUrl,
  normaliseStoreUrl,
  parseShopifyProducts,
  parseWooProducts,
  robotsAllows,
} from "@/lib/catalog/sources";

describe("normaliseStoreUrl", () => {
  it.each([
    ["shop.example.com", "https://shop.example.com"],
    ["https://Shop.Example.com/collections/all?x=1", "https://shop.example.com"],
    ["  my-store.myshopify.com/ ", "https://my-store.myshopify.com"],
  ])("%s → %s", (input, origin) => {
    expect(normaliseStoreUrl(input)).toEqual({ ok: true, origin });
  });

  it.each(["", "http://shop.example.com", "https://localhost", "https://127.0.0.1", "https://printer.local", "https://intranet", "https://a.example.com:8443", "https://u:p@a.example.com", "ftp://a.example.com"])(
    "rejects %j",
    (input) => {
      expect(normaliseStoreUrl(input).ok).toBe(false);
    },
  );

  it("checks redirect targets", () => {
    expect(isPublicHttpsUrl("https://shop.example.com/products.json")).toBe(true);
    expect(isPublicHttpsUrl("http://shop.example.com/")).toBe(false);
    expect(isPublicHttpsUrl("https://10.0.0.5/")).toBe(false);
  });
});

describe("catalog parsing", () => {
  it("builds paths", () => {
    expect(catalogPath("shopify", 2)).toBe("/products.json?limit=250&page=2");
    expect(catalogPath("woocommerce", 1)).toBe("/wp-json/wc/store/v1/products?per_page=100&page=1");
  });

  it("parses Shopify products", () => {
    const [p] = parseShopifyProducts(
      {
        products: [
          {
            id: 123,
            title: "Red Sneakers",
            handle: "red-sneakers",
            vendor: "Acme",
            product_type: "Shoes",
            body_html: "<p>Comfy &amp; light</p><script>x()</script>",
            variants: [{ price: "59.00", available: false }, { price: "49.50", available: true }],
            images: [{ src: "//cdn.shopify.com/a.jpg" }],
          },
          { id: 1, title: "", handle: "x" },
        ],
      },
      "https://shop.example.com",
      "inr",
    );
    expect(p).toEqual({
      externalId: "123",
      name: "Red Sneakers",
      url: "https://shop.example.com/products/red-sneakers",
      brand: "Acme",
      category: "Shoes",
      description: "Comfy & light",
      price: 49.5,
      currency: "INR",
      imageUrl: "https://cdn.shopify.com/a.jpg",
      available: true,
    });
  });

  it("rejects a non-Shopify response", () => {
    expect(() => parseShopifyProducts("<html>", "https://a.example", null)).toThrow();
  });

  it("parses WooCommerce Store API products", () => {
    const [p] = parseWooProducts([
      {
        id: 9,
        name: "Blue Mug &amp; Lid",
        permalink: "https://shop.example.com/product/blue-mug/",
        short_description: "<p>Keeps tea hot</p>",
        prices: { price: "1999", currency_code: "EUR", currency_minor_unit: 2 },
        images: [{ src: "https://shop.example.com/m.jpg" }],
        categories: [{ name: "Kitchen" }],
        is_in_stock: true,
      },
    ]);
    expect(p).toMatchObject({ externalId: "9", name: "Blue Mug & Lid", price: 19.99, currency: "EUR", category: "Kitchen", available: true });
  });

  it("htmlToText truncates", () => {
    expect(htmlToText("<b>a</b> " + "x".repeat(50), 10)).toHaveLength(10);
    expect(htmlToText(null)).toBeNull();
  });
});

describe("robotsAllows", () => {
  const robots = `
User-agent: *
Disallow: /admin
Disallow: /*.json$
Allow: /products.json

User-agent: BadBot
Disallow: /
`;
  it("applies the * group with longest match", () => {
    expect(robotsAllows(robots, "/products.json?limit=250&page=1", "ReelFlowBot/1.0")).toBe(true);
    expect(robotsAllows(robots, "/collections.json", "ReelFlowBot/1.0")).toBe(false);
    expect(robotsAllows(robots, "/admin/x", "ReelFlowBot/1.0")).toBe(false);
    expect(robotsAllows(robots, "/wp-json/wc/store/v1/products", "ReelFlowBot/1.0")).toBe(true);
  });
  it("uses the agent's own group", () => {
    expect(robotsAllows(robots, "/products.json", "BadBot/2")).toBe(false);
  });
  it("allows everything without rules", () => {
    expect(robotsAllows("", "/anything", "x")).toBe(true);
  });
});
