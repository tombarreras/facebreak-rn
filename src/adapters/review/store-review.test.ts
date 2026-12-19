// The real review port (007 contracts/review.md § Adapter; T098; FR-074, A-13).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createStoreReview, REVIEW_REQUEST_DELAY_MS } from "./store-review";

jest.mock("expo-store-review", () => ({
  requestReview: jest.fn(() => Promise.resolve()),
  isAvailableAsync: jest.fn(() => Promise.resolve(true)),
  storeUrl: jest.fn(() => "https://store"),
}));

const mockStoreReview = jest.requireMock<{
  requestReview: jest.Mock;
  isAvailableAsync: jest.Mock;
  storeUrl: jest.Mock;
}>("expo-store-review");

beforeEach(() => jest.clearAllMocks());

describe("createStoreReview (007)", () => {
  it("waits 1000 ms, checks availability, then requests a review", async () => {
    const order: string[] = [];
    const port = createStoreReview({
      sleep: (ms) => (order.push(`sleep ${ms}`), Promise.resolve()),
      isAvailable: () => (order.push("available"), Promise.resolve(true)),
      requestReview: () => (order.push("request"), Promise.resolve()),
    });
    await port.request();
    expect(REVIEW_REQUEST_DELAY_MS).toBe(1000);
    expect(order).toEqual(["sleep 1000", "available", "request"]);
  });

  it("uses expo-store-review by default, after the real delay", async () => {
    jest.useFakeTimers();
    try {
      const pending = createStoreReview().request();
      await Promise.resolve();
      expect(mockStoreReview.isAvailableAsync).not.toHaveBeenCalled();
      await jest.advanceTimersByTimeAsync(1000);
      await pending;
      expect(mockStoreReview.isAvailableAsync).toHaveBeenCalledTimes(1);
      expect(mockStoreReview.requestReview).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it("does not request when the store is unavailable", async () => {
    const requestReview = jest.fn(() => Promise.resolve());
    await createStoreReview({
      delayMs: 0,
      isAvailable: () => Promise.resolve(false),
      requestReview,
    }).request();
    expect(requestReview).not.toHaveBeenCalled();
  });

  it.each([
    [
      "isAvailable rejects",
      { isAvailable: () => Promise.reject(new Error("x")) },
    ],
    [
      "requestReview rejects",
      { requestReview: () => Promise.reject(new Error("x")) },
    ],
    [
      "requestReview throws",
      {
        requestReview: () => {
          throw new Error("x");
        },
      },
    ],
  ])("never rejects: %s", async (_name, deps) => {
    await expect(
      createStoreReview({
        delayMs: 0,
        isAvailable: () => Promise.resolve(true),
        ...deps,
      }).request(),
    ).resolves.toBeUndefined();
  });

  it("never uses storeUrl or opens the store page (FR-074)", async () => {
    await createStoreReview({ delayMs: 0 }).request();
    expect(mockStoreReview.storeUrl).not.toHaveBeenCalled();
    const source = readFileSync(join(__dirname, "store-review.ts"), "utf8");
    expect(source).not.toMatch(/storeUrl\(|openURL|Linking/);
  });
});
