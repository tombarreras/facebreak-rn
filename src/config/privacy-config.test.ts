// 007 T049: the privacy values come from the app config's `extra` (contracts/privacy.md § Configuration).
import {
  PRIVACY_EMAIL_PLACEHOLDER,
  PRIVACY_POLICY_URL,
} from "../../app.config";
import { privacyConfig } from "./privacy-config";

const mockExtra: { current: Record<string, unknown> | undefined } = {
  current: undefined,
};

jest.mock("expo-constants", () => ({
  __esModule: true,
  default: {
    get expoConfig() {
      return mockExtra.current === undefined
        ? null
        : { extra: mockExtra.current };
    },
  },
}));

describe("privacyConfig (007)", () => {
  it("reads both values from Constants.expoConfig.extra", () => {
    mockExtra.current = {
      privacyPolicyUrl: "https://example.org/privacy/",
      privacyContactEmail: "someone@example.com",
    };
    expect(privacyConfig()).toEqual({
      policyUrl: "https://example.org/privacy/",
      contactEmail: "someone@example.com",
    });
  });

  it("falls back to the app.config.ts constants when extra is missing", () => {
    mockExtra.current = undefined;
    expect(privacyConfig()).toEqual({
      policyUrl: PRIVACY_POLICY_URL,
      contactEmail: PRIVACY_EMAIL_PLACEHOLDER,
    });
  });
});
