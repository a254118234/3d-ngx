import { useSyncExternalStore } from "react";

let preview = false;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

export function subscribePreview(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getPreviewSnapshot(): boolean {
  return preview;
}

export function getPreviewServerSnapshot(): boolean {
  return false;
}

export function setPreview(next: boolean): void {
  if (preview === next) return;
  preview = next;
  emit();
}

/** Read-only view of the flag — safe to call from any number of components. */
export function useSguePreviewFlag(): boolean {
  return useSyncExternalStore(subscribePreview, getPreviewSnapshot, getPreviewServerSnapshot);
}

/** The canvas-heading text the live page prints for each state (@497962). */
export function sguePreviewHeading(previewing: boolean): string {
  return previewing ? "预览模式 · Esc 返回设计" : "UI 与工艺共用画布";
}
