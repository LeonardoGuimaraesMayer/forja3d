// Ponte mínima: avisa o processo principal qual 3D o usuário abriu no site ("modelo atual").
const { contextBridge, ipcRenderer, webUtils } = require("electron");

document.addEventListener("change", (e) => {
  if (e.target.id !== "arquivo3d" || !e.target.files[0]) return;
  ipcRenderer.send("modelo-atual", webUtils.getPathForFile(e.target.files[0]));
});

contextBridge.exposeInMainWorld("forja3dDesktop", true);
