import { app, shell } from 'electron';
import type { Session } from 'electron';

import { needsAppKey, readAppKey, withAppKey } from './app-key';
import { isAllowed, isOwnOrigin, isWebLink } from './security';

export interface HardenOptions {
  /** The server's origin, or `null` until it is known. */
  origin: () => string | null;
  /** Asks the system for the microphone; resolves to `false` when the user refused. */
  askForMicrophone: () => Promise<boolean>;
}

/** Keeps every page of the app on the server's origin, and gives permissions to that origin only. */
export function harden(session: Session, o: HardenOptions): void {
  session.setPermissionCheckHandler((_contents, permission, requestingOrigin, details) =>
    isAllowed(
      { permission, from: requestingOrigin, mainFrame: details.isMainFrame, media: [details.mediaType] },
      o.origin()
    )
  );
  session.setPermissionRequestHandler((_contents, permission, callback, details) => {
    const media = 'mediaTypes' in details ? details.mediaTypes : undefined;
    const question = { permission, from: details.requestingUrl, mainFrame: details.isMainFrame, media };
    if (!isAllowed(question, o.origin())) return callback(false);
    if (permission !== 'media') return callback(true);
    o.askForMicrophone().then(callback, () => callback(false));
  });
  session.setDevicePermissionHandler(() => false);

  app.on('web-contents-created', (_event, contents) => {
    const stayHome = (event: { preventDefault(): void }, url: string) => {
      if (isOwnOrigin(url, o.origin())) return;
      event.preventDefault();
      if (isWebLink(url)) void shell.openExternal(url);
    };
    contents.on('will-frame-navigate', event => stayHome(event, event.url));
    contents.on('will-redirect', event => stayHome(event, event.url));
    contents.on('will-attach-webview', event => event.preventDefault());
    contents.setWindowOpenHandler(({ url }) => {
      if (isWebLink(url)) void shell.openExternal(url);
      return { action: 'deny' };
    });
  });
}

/**
 * Proves to the server that the window is the app: the key goes into the requests here, where the page cannot read it. It
 * is read each time, because every start of the server makes another one.
 */
export function showAppKey(session: Session, o: { origin: () => string | null; dataDir: () => string | null }): void {
  session.webRequest.onBeforeSendHeaders((details, callback) =>
    callback(
      needsAppKey(details.url, o.origin())
        ? { requestHeaders: withAppKey(details.requestHeaders, readAppKey(o.dataDir())) }
        : {}
    )
  );
}
