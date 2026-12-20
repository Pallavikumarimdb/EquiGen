"use client";

import { useEffect } from "react";
import { ByokSetupBanner } from "./ByokSetupBanner";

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

    window.addEventListener("dragenter", preventFileDropNavigation, true);
    window.addEventListener("dragover", preventFileDropNavigation, true);
    window.addEventListener("drop", preventFileDropNavigation, true);
    document.addEventListener("dragenter", preventFileDropNavigation, true);
    document.addEventListener("dragover", preventFileDropNavigation, true);
    document.addEventListener("drop", preventFileDropNavigation, true);

    return () => {
      window.removeEventListener("dragenter", preventFileDropNavigation, true);
      window.removeEventListener("dragover", preventFileDropNavigation, true);
      window.removeEventListener("drop", preventFileDropNavigation, true);
      document.removeEventListener("dragenter", preventFileDropNavigation, true);
      document.removeEventListener("dragover", preventFileDropNavigation, true);
      document.removeEventListener("drop", preventFileDropNavigation, true);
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
      <ByokSetupBanner />
    </>
  );
}
