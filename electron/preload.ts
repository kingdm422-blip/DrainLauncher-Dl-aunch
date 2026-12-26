import { contextBridge, ipcRenderer } from "electron";
contextBridge.exposeInMainWorld("drain", {
  platform: process.platform, version: "0.3.5",
  window: { minimize: () => ipcRenderer.send("window:minimize"), toggleMaximize: () => ipcRenderer.send("window:toggle-maximize"), close: () => ipcRenderer.send("window:close") },
  modrinth: {
    search: (query: string, type: any) => ipcRenderer.invoke("modrinth:search", { query, type }),
    install: (projectId: string, type: any, gameDirectory?: string, opts?: any) => ipcRenderer.invoke("modrinth:install", { projectId, type, gameDirectory, ...opts })
  },
  game: {
    chooseFolder: () => ipcRenderer.invoke("game:choose-folder"),
    installed: (gameDirectory?: string) => ipcRenderer.invoke("game:installed", { gameDirectory }),
    versions: () => ipcRenderer.invoke("game:versions"),
    installVersion: (id: string, gameDirectory?: string) => ipcRenderer.invoke("game:install-version", { id, gameDirectory }),
    play: (input: any) => ipcRenderer.invoke("game:play", input)
  },
  modpacks: {
    list: () => ipcRenderer.invoke("modpacks:list"),
    create: (input: any) => ipcRenderer.invoke("modpacks:create", input),
    files: (instancePath: string) => ipcRenderer.invoke("modpacks:files", { instancePath }),
    removeFile: (instancePath: string, folder: string, fileName: string) => ipcRenderer.invoke("modpacks:remove-file", { instancePath, folder, fileName }),
    delete: (profileDir: string) => ipcRenderer.invoke("modpacks:delete", { profileDir }),
    openFolder: (instancePath: string) => ipcRenderer.invoke("modpacks:open-folder", { instancePath }),
    play: (input: any) => ipcRenderer.invoke("modpacks:play", input)
  }
});
