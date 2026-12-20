import { NextRequest, NextResponse } from "next/server";

const GITHUB_RELEASES_API =
  "https://api.github.com/repos/Pallavikumarimdb/EquiGen/releases/latest";
const GITHUB_RELEASES_PAGE =
  "https://github.com/Pallavikumarimdb/EquiGen/releases";

interface GitHubAsset {
  name: string;
  browser_download_url: string;
}

interface GitHubReleaseResponse {
  assets?: GitHubAsset[];
}

export async function GET(request: NextRequest) {
  const platformParam = request.nextUrl.searchParams.get("platform")?.toLowerCase();
  const platform = platformParam === "mac" ? "mac" : "win";

  const configuredUrl =
    platform === "mac"
      ? process.env.NEXT_PUBLIC_DESKTOP_MAC_URL
      : process.env.NEXT_PUBLIC_DESKTOP_WIN_URL;

  if (configuredUrl) {
    return NextResponse.redirect(configuredUrl, 302);
  }

  try {
    const res = await fetch(GITHUB_RELEASES_API, {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "EquiGen-Web-Downloader",
      },
      next: { revalidate: 300 },
    });

    if (res.ok) {
      const data = (await res.json()) as GitHubReleaseResponse;
      const assets = data.assets ?? [];
      const asset =
        platform === "mac"
          ? assets.find((a) => a.name.endsWith("-arm64.dmg")) ??
            assets.find((a) => a.name.endsWith(".dmg"))
          : assets.find((a) => a.name.endsWith(".exe"));

      if (asset?.browser_download_url) {
        return NextResponse.redirect(asset.browser_download_url, 302);
      }
    }
  } catch {
    // Fall through to GitHub Releases page if GitHub API is unreachable.
  }

  return NextResponse.redirect(GITHUB_RELEASES_PAGE, 302);
}
