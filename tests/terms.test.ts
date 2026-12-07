import { afterEach, describe, expect, it } from "vitest";
import {
  TERMS_STORAGE_KEY,
  TERMS_VERSION,
  acceptTerms,
  termsAccepted,
} from "../src/terms";

afterEach(() => localStorage.clear());
describe("terms agreement", () => {
  it("is remembered on this device for the current version", () => {
    expect(termsAccepted()).toBe(false);
    acceptTerms();
    expect(termsAccepted()).toBe(true);
    expect(JSON.parse(localStorage.getItem(TERMS_STORAGE_KEY)!).version).toBe(
      TERMS_VERSION,
    );
  });
  it("asks again when the terms change or the saved value is unreadable", () => {
    localStorage.setItem(
      TERMS_STORAGE_KEY,
      JSON.stringify({ version: "2000-01-01" }),
    );
    expect(termsAccepted()).toBe(false);
    localStorage.setItem(TERMS_STORAGE_KEY, "{not json");
    expect(termsAccepted()).toBe(false);
  });
});
