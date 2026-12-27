// Automatic updates of the installed Windows software. New versions are published as GitHub
// Releases; this looks for one, downloads it quietly and installs it when the software closes.
// Nothing about the hotel is sent: it only reads the public list of versions. Without internet it
// simply tries again later.
import { app } from "electron";
import { autoUpdater } from "electron-updater";
import type { UpdateStatus } from "../shared/types";
import { getSettings } from "./api/settings";

let status: UpdateStatus = { state: "idle" };
let notify: (s: UpdateStatus) => void = () => {};
let started = false;

function set(s: UpdateStatus) {
  status = { ...s, checkedAt: s.checkedAt ?? status.checkedAt };
  notify(status);
}

/** Why this copy cannot update itself, or null when it can. */
function unsupported(): string | null {
  if (!app.isPackaged) return "This is a development copy.";
  if (process.platform !== "win32") return "Automatic updates work in the installed Windows software.";
  if (process.env.PORTABLE_EXECUTABLE_DIR) return "The portable copy cannot update itself. Install the software with the Setup file to get updates automatically.";
  return null;
}

export function updateStatus(): UpdateStatus {
  const why = unsupported();
  return why ? { state: "off", message: why } : status;
}

function start() {
  if (started) return;
  started = true;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowDowngrade = false;
  autoUpdater.logger = null;
  autoUpdater.on("update-available", (i) => set({ state: "downloading", version: i.version, percent: 0 }));
  autoUpdater.on("update-not-available", () => set({ state: "latest", checkedAt: new Date().toISOString() }));
  autoUpdater.on("download-progress", (p) => set({ state: "downloading", version: status.version, percent: Math.round(p.percent) }));
  autoUpdater.on("update-downloaded", (i) => set({ state: "ready", version: i.version, checkedAt: new Date().toISOString() }));
  autoUpdater.on("error", () => set({ state: "error", message: "Could not check for a new version. Please check the internet connection." }));
}

export async function checkForUpdates(byHand = false): Promise<UpdateStatus> {
  if (unsupported()) return updateStatus();
  if (!byHand && !getSettings().autoUpdate) return status;
  if (status.state === "downloading" || status.state === "ready" || status.state === "checking") return status;
  start();
  set({ state: "checking" });
  try {
    await autoUpdater.checkForUpdates();
  } catch {
    // The "error" event above has set the message.
  }
  return status;
}

/** Closes the software, installs the downloaded version and opens it again. */
export function installUpdate() {
  if (status.state !== "ready") return false;
  setImmediate(() => autoUpdater.quitAndInstall(true, true));
  return true;
}

/** Looks for a new version shortly after opening, then every 6 hours. */
export function scheduleUpdates(send: (s: UpdateStatus) => void) {
  notify = send;
  if (unsupported()) return;
  setTimeout(() => void checkForUpdates(), 30_000);
  setInterval(() => void checkForUpdates(), 6 * 3600_000);
}
