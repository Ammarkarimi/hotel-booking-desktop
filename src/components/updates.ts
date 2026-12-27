// The state of automatic updates, kept up to date while a new version downloads.
import { useEffect, useState } from "react";
import { api, bridge } from "../api";
import type { UpdateStatus } from "../../shared/types";

export function useUpdates() {
  const [status, setStatus] = useState<UpdateStatus | null>(null);
  useEffect(() => {
    void api<UpdateStatus>("updates.status").then(setStatus);
    return bridge().onUpdateStatus(setStatus);
  }, []);
  return {
    status,
    check: () => void api<UpdateStatus>("updates.check").then(setStatus),
    install: () => void api("updates.install"),
  };
}
