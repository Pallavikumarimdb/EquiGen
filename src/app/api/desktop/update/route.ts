import { NextResponse } from "next/server";
import { isDesktopRuntime } from "@/lib/runtime";

export const dynamic = "force-dynamic";

const GITHUB_RELEASES_API =
  "https://api.github.com/repos/Pallavikumarimdb/EquiGen/releases/latest";
const GITHUB_RELEASES_PAGE =
  "https://github.com/Pallavikumarimdb/EquiGen/releases/latest";

interface GitHubAsset {
  name: string;
  browser_download_url: string;
}

interface GitHubRelease {
  tag_name?: string;
  html_url?: string;
  assets?: GitHubAsset[];
}

function parseSemver(raw: string): [number, number, number] {
  const cleaned = raw.trim().replace(/^v/i, "").split("-")[0];
  const [maj = "0", min = "0", pat = "0"] = cleaned.split(".");
  return [Number(maj) || 0, Number(min) || 0, Number(pat) || 0];
}

function isNewerVersion(latest: string, current: string): boolean {
  const [lMaj, lMin, lPat] = parseSemver(latest);
  const [cMaj, cMin, cPat] = parseSemver(current);
  if (lMaj !== cMaj) return lMaj > cMaj;
  if (lMin !== cMin) return lMin > cMin;
  return lPat > cPat;
}

export async function GET() {
  if (!isDesktopRuntime()) {
    return NextResponse.json({ updateAvailable: false });
  }

  const currentVersion = process.env.EQUIGEN_DESKTOP_VERSION || "0.1.0";

  try {
    const res = await fetch(GITHUB_RELEASES_API, {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "EquiGen-Desktop-Updater",
      },
      next: { revalidate: 900 },
    });

    if (!res.ok) {
      return NextResponse.json({ updateAvailable: false, currentVersion });
    }

    const release = (await res.json()) as GitHubRelease;
    const latestTag = release.tag_name || "";
    const latestVersion = latestTag.replace(/^v/i, "");

    if (!latestVersion || !isNewerVersion(latestVersion, currentVersion)) {
      return NextResponse.json({
        updateAvailable: false,
        currentVersion,
        latestVersion: latestVersion || currentVersion,
      });
    }

    const assets = release.assets ?? [];
    const isMac = process.platform === "darwin";
    const asset = isMac
      ? assets.find((a) => a.name.endsWith("-arm64.dmg")) ??
        assets.find((a) => a.name.endsWith(".dmg"))
      : assets.find((a) => a.name.endsWith(".exe"));

    return NextResponse.json({
      updateAvailable: true,
      currentVersion,
      latestVersion,
      downloadUrl: asset?.browser_download_url || release.html_url || GITHUB_RELEASES_PAGE,
      releaseUrl: release.html_url || GITHUB_RELEASES_PAGE,
    });
  } catch {
    return NextResponse.json({ updateAvailable: false, currentVersion });
  }
}
