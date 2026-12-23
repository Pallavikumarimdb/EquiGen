"use client";

import { useEffect } from "react";
import { ByokSetupBanner } from "./ByokSetupBanner";
import { DesktopUpdateBanner } from "./DesktopUpdateBanner";

/**
 * Global client listener to prevent default browser behavior for accidental file drops.
 *
 * When a user drags or drops a file outside a designated upload drop zone,
 * browsers attempt to navigate the tab to `file:///...`, triggering:
 * "Security Error: Content at http://... may not load or link to file:///."
 *
 * This component cancels unhandled file drop navigation globally across all routes.
 */
export function GlobalClientListeners() {
  useEffect(() => {
    const preventFileDropNavigation = (e: DragEvent) => {
      // Allow internal HTML5 drag-and-drop (e.g. moving files/folders in Workspace Explorer)
      const types = Array.from(e.dataTransfer?.types || []);
      const isExternalFileDrag = types.includes("Files");
      if (!isExternalFileDrag) {
        return;
      }

      // Check if event targets an input element or an explicit dropzone
      const target = e.target as HTMLElement | null;
      const isInsideDropzone = target?.closest(
        'input[type="file"], [data-dropzone="true"]'
      );

      // If dropped or dragged outside a valid drop area, suppress native navigation to file:///
      if (!isInsideDropzone) {
        e.preventDefault();
        e.stopPropagation();
        if (e.dataTransfer) {
          e.dataTransfer.dropEffect = "none";
        }
      }
    };

    const isDesktop = process.env.NEXT_PUBLIC_EQUIGEN_RUNTIME === "desktop";
    const webBaseUrl = (
      process.env.NEXT_PUBLIC_EQUIGEN_WEB_URL ||
      process.env.NEXT_PUBLIC_APP_URL ||
      "https://equigen.ai"
    ).replace(/\/+$/, "");

    const handleDesktopWebRedirect = (e: MouseEvent) => {
      if (!isDesktop) return;
      const anchor = (e.target as HTMLElement | null)?.closest("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;

      const rawHref = anchor.getAttribute("href") || "";
      const isCompanyOrPlanRoute =
        rawHref.startsWith("/billing") ||
        rawHref.startsWith("/contact-sales") ||
        rawHref.startsWith("/terms") ||
        rawHref.startsWith("/privacy");

      if (!isCompanyOrPlanRoute) return;

      e.preventDefault();
      e.stopPropagation();
      const targetUrl = `${webBaseUrl}${rawHref}`;
      if (window.equigenDesktop?.openExternal) {
        void window.equigenDesktop.openExternal(targetUrl);
      } else {
        window.open(targetUrl, "_blank", "noopener,noreferrer");
      }
    };

    window.addEventListener("dragenter", preventFileDropNavigation, true);
    window.addEventListener("dragover", preventFileDropNavigation, true);
    window.addEventListener("drop", preventFileDropNavigation, true);
    document.addEventListener("dragenter", preventFileDropNavigation, true);
    document.addEventListener("dragover", preventFileDropNavigation, true);
    document.addEventListener("drop", preventFileDropNavigation, true);
    document.addEventListener("click", handleDesktopWebRedirect, true);

    return () => {
      window.removeEventListener("dragenter", preventFileDropNavigation, true);
      window.removeEventListener("dragover", preventFileDropNavigation, true);
      window.removeEventListener("drop", preventFileDropNavigation, true);
      document.removeEventListener("dragenter", preventFileDropNavigation, true);
      document.removeEventListener("dragover", preventFileDropNavigation, true);
      document.removeEventListener("drop", preventFileDropNavigation, true);
      document.removeEventListener("click", handleDesktopWebRedirect, true);
    };
  }, []);

  const isDesktop = process.env.NEXT_PUBLIC_EQUIGEN_RUNTIME === "desktop";

  return (
    <>
      {isDesktop && (
        <div
          className="h-8 w-full bg-white border-b border-[#F0EDE6] flex items-center justify-center text-[11px] font-semibold text-[#7A7569] select-none shrink-0"
          style={{ WebkitAppRegion: "drag" } as React.CSSProperties}
        >
          EquiGen
        </div>
      )}
      <DesktopUpdateBanner />
      <ByokSetupBanner />
    </>
  );
}
