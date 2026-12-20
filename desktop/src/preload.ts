import { contextBridge, ipcRenderer } from "electron";

export interface ExcelOpenResult {
  canceled: boolean;
  filePath?: string;
  fileName?: string;
  base64?: string;
}

export interface ExcelSaveRequest {
  filePath?: string | null;
  defaultName: string;
  base64: string;
  saveAs?: boolean;
}

export interface ExcelSaveResult {
  canceled: boolean;
  filePath?: string;
  fileName?: string;
}

contextBridge.exposeInMainWorld("equigenDesktop", {
  runtime: "desktop",
  platform: process.platform,
  versions: {
    electron: process.versions.electron,
    node: process.versions.node,
  },
  openExternal: (url: string): Promise<void> =>
    ipcRenderer.invoke("equigen:open-external", url),
  excel: {
    openFile: (): Promise<ExcelOpenResult> =>
      ipcRenderer.invoke("equigen:excel:open"),
    saveFile: (req: ExcelSaveRequest): Promise<ExcelSaveResult> =>
      ipcRenderer.invoke("equigen:excel:save", req),
    revealInFolder: (filePath: string): Promise<void> =>
      ipcRenderer.invoke("equigen:excel:reveal", filePath),
  },
});
