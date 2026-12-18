import { Menu, type BrowserWindow, type Session, type WebContents } from "electron";
import { MUSE } from "./adapter/muse/selectors";

// The same account session serves user windows and hidden workers. Check the
// current window/tab on each event as a takeover can end without closing it.
const owners = new WeakMap<WebContents, () => BrowserWindow | null>();
const shortcuts = new Map<string, "selectAll" | "copy" | "paste" | "cut">([
  ["KeyA", "selectAll"], ["KeyC", "copy"], ["KeyV", "paste"], ["KeyX", "cut"],
]);

function visibleOwner(page: WebContents | null) {
  return page && !page.isDestroyed() ? owners.get(page)?.() : null;
}

function allowClipboardWrite(page: WebContents | null, permission: string, mainFrame: boolean, url?: string) {
  return permission === "clipboard-sanitized-write" && mainFrame && !!visibleOwner(page) &&
    !!page?.isFocused() && !!url && URL.parse(url)?.origin === MUSE.origin &&
    URL.parse(page.getURL())?.origin === MUSE.origin;
}

export function configureMuseSession(session: Session) {
  session.setPermissionCheckHandler((page, permission, origin, details) =>
    allowClipboardWrite(page, permission, details.isMainFrame, details.requestingUrl || origin));
  session.setPermissionRequestHandler((page, permission, respond, details) =>
    respond(allowClipboardWrite(page, permission, details.isMainFrame, details.requestingUrl)));
  session.on("will-download", (event, item, page) => {
    if (!visibleOwner(page)) return event.preventDefault();
    // Leave the path unset so Electron asks the user where to save each file.
    item.setSaveDialogOptions({ properties: ["showOverwriteConfirmation", "createDirectory"] });
  });
}

export function attachMuseInteraction(page: WebContents, owner: () => BrowserWindow | null) {
  owners.set(page, owner);
  page.on("context-menu", (_event, { editFlags, isEditable, selectionText }) => {
    const window = visibleOwner(page);
    if (!window || (!isEditable && !selectionText)) return;
    const menu = Menu.buildFromTemplate([
      { role: "cut", visible: isEditable, enabled: editFlags.canCut },
      { role: "copy", enabled: editFlags.canCopy },
      { role: "paste", visible: isEditable, enabled: editFlags.canPaste },
      { type: "separator" },
      { role: "selectAll", enabled: editFlags.canSelectAll },
    ]);
    menu.popup({ window });
  });
  page.on("before-input-event", (event, input) => {
    const modifier = process.platform === "darwin" ? input.meta && !input.control : input.control && !input.meta;
    if (input.type !== "keyDown" || !modifier || input.alt || input.shift || input.isComposing || !visibleOwner(page)) return;
    const action = shortcuts.get(input.code);
    if (!action) return;
    event.preventDefault();
    page[action]();
  });
}
