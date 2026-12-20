export interface EquigenDesktopExcelBridge {
  openFile: () => Promise<{
    canceled: boolean;
    filePath?: string;
    fileName?: string;
    base64?: string;
  }>;
  saveFile: (req: {
    filePath?: string | null;
    defaultName: string;
    base64: string;
    saveAs?: boolean;
  }) => Promise<{
    canceled: boolean;
    filePath?: string;
    fileName?: string;
  }>;
  revealInFolder: (filePath: string) => Promise<void>;
}

export interface EquigenDesktopBridge {
  runtime: "desktop";
  platform: string;
  versions: {
    electron: string;
    node: string;
  };
  excel?: EquigenDesktopExcelBridge;
}

declare global {
  interface Window {
    equigenDesktop?: EquigenDesktopBridge;
  }
}

export {};
