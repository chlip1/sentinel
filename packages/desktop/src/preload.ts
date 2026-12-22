import { contextBridge, ipcRenderer } from 'electron';

import type { DesktopBridge } from '@shared/protocol';

import { CHANNEL } from './channels';

const bridge: DesktopBridge = {
  onToggleTalk: handler => void ipcRenderer.on(CHANNEL.toggleTalk, () => handler()),
  talking: on => ipcRenderer.send(CHANNEL.talking, !!on),
  terminal: {
    touchIdWorks: () => ipcRenderer.invoke(CHANNEL.touchIdWorks),
    createKey: challenge => ipcRenderer.invoke(CHANNEL.createKey, challenge),
    sign: (key, challenge) => ipcRenderer.invoke(CHANNEL.sign, key, challenge),
    approve: (key, challenge, name) => ipcRenderer.invoke(CHANNEL.approve, key, challenge, name),
    remember: pass => ipcRenderer.send(CHANNEL.remember, pass),
    recall: () => ipcRenderer.invoke(CHANNEL.recall),
  },
};

contextBridge.exposeInMainWorld('sentinelDesktop', bridge);

window.addEventListener('DOMContentLoaded', () => ipcRenderer.send(CHANNEL.language, document.documentElement.lang));
