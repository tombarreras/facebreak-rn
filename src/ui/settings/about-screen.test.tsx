// About FaceBreak (007 contracts/settings-ui.md § About; T092, T115; FR-060, FR-061).
import { EN } from "@facebreak/core";
import { fireEvent, render, screen } from "@testing-library/react-native";
import * as Application from "expo-application";
import { AboutScreen, versionText } from "./AboutScreen";

jest.mock("expo-application", () => ({
  nativeApplicationVersion: "1.0.0",
  nativeBuildVersion: "55",
}));

async function renderAbout() {
  const cb = {
    onBack: jest.fn(),
    onOpenPrivacy: jest.fn(),
    onOpenLicenses: jest.fn(),
  };
  await render(
    <AboutScreen
      messages={EN}
      version={Application.nativeApplicationVersion}
      build={Application.nativeBuildVersion}
      {...cb}
    />,
  );
  return cb;
}

describe("AboutScreen (007)", () => {
  it('shows FaceBreak and "Version 1.0.0 (55)" from expo-application (A-15)', async () => {
    await renderAbout();
    expect(screen.getByTestId("about-app-name").props.children).toBe(
      "FaceBreak",
    );
    expect(screen.getByTestId("about-version").props.children).toBe(
      "Version 1.0.0 (55)",
    );
  });

  it("shows 003's entertainment line, then the ancestry line (FR-060)", async () => {
    await renderAbout();
    const lines = screen
      .queryAllByTestId(/^about-disclaimer-/)
      .map((n) => n.props.children as string);
    expect(lines).toEqual([
      EN("framing.entertainment"),
      EN("framing.ancestry"),
    ]);
  });

  it("opens the privacy notice and the licences (FR-061)", async () => {
    const cb = await renderAbout();
    await fireEvent.press(screen.getByTestId("about-privacy"));
    await fireEvent.press(screen.getByTestId("about-licenses"));
    expect(cb.onOpenPrivacy).toHaveBeenCalledTimes(1);
    expect(cb.onOpenLicenses).toHaveBeenCalledTimes(1);
  });

  it("about-back calls onBack (T115)", async () => {
    const cb = await renderAbout();
    await fireEvent.press(screen.getByTestId("about-back"));
    expect(cb.onBack).toHaveBeenCalledTimes(1);
  });

  it("shows a placeholder when the version is unknown", () => {
    expect(versionText(EN, null, null)).toBe("Version ? (?)");
  });
});
