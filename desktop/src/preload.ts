import { contextBridge } from "electron";

contextBridge.exposeInMainWorld("equigenDesktop", {
  runtime: "desktop",
  platform: process.platform,
  versions: {
    electron: process.versions.electron,
    node: process.versions.node,
  },
});
