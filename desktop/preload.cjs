const {contextBridge, ipcRenderer} = require("electron");

if (process.isMainFrame) {
  contextBridge.exposeInMainWorld("sessionScore", {
    available: source => ipcRenderer.invoke("score:available", source),
    jamAvailable: () => ipcRenderer.invoke("score:jam-available"),
    jam: data => ipcRenderer.invoke("score:jam", data),
    visualizer: () => ipcRenderer.invoke("score:visualizer"),
    link: source => ipcRenderer.invoke("score:link", source),
    read: () => ipcRenderer.invoke("score:read"),
    unlink: () => ipcRenderer.invoke("score:unlink")
  });
}
