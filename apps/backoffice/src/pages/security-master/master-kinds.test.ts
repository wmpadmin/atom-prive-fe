import { describe, expect, it } from "vitest";
import { counted, SECURITIES, STRUCTURED_PRODUCTS } from "./master-kinds";
import { cellText } from "./security-master-format";

describe("the two masters", () => {
  it("ask for their own files and nothing of the other's", () => {
    expect(SECURITIES.checkUrl()).toBe("/api/backoffice/security-master/check");
    expect(SECURITIES.uploadUrl(true)).toBe("/api/backoffice/security-master/uploads?replace=true");
    expect(STRUCTURED_PRODUCTS.checkUrl()).toBe("/api/backoffice/structured-product-master/check");
    expect(STRUCTURED_PRODUCTS.uploadUrl(false)).toBe("/api/backoffice/structured-product-master/uploads?replace=false");
    expect(STRUCTURED_PRODUCTS.templateUrl()).toBe("/api/backoffice/structured-product-master/template");
    expect(SECURITIES.masterKey()).not.toEqual(STRUCTURED_PRODUCTS.masterKey());
  });

  it("count what each lists", () => {
    expect(counted(SECURITIES, 1)).toBe("1 security");
    expect(counted(SECURITIES, 1204)).toBe("1,204 securities");
    expect(counted(STRUCTURED_PRODUCTS, 8)).toBe("8 products");
  });

  it("name a product's type and show its figures as the mockup does", () => {
    const day = (iso: string) => iso;
    expect(cellText({ key: "product_type", type: "TEXT", decimals: null }, "ALTERNATIVE", day)).toBe("Alternative");
    expect(cellText({ key: "bid_price", type: "PERCENT", decimals: 3 }, "104.2", day)).toBe("104.200");
    expect(cellText({ key: "min_size", type: "NUMBER", decimals: 0 }, "10000", day)).toBe("10,000");
  });
});
