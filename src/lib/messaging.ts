import type { BetterInfoSettings } from './storage';

export type BridgeMessage =
  | { source: 'better-info-frame'; type: 'FRAME_READY'; href: string; title: string }
  | { source: 'better-info-frame'; type: 'NAVIGATE_REQUEST'; href: string }
  | { source: 'better-info-shell'; type: 'SETTINGS_UPDATE'; settings: BetterInfoSettings }
  | { source: 'better-info-shell'; type: 'REFRESH_DATA' };

export function postToShell(msg: Extract<BridgeMessage, { source: 'better-info-frame' }>): void {
  if (window.parent && window.parent !== window) {
    window.parent.postMessage(msg, location.origin);
  }
}

export function postToFrame(
  iframe: HTMLIFrameElement | null,
  msg: Extract<BridgeMessage, { source: 'better-info-shell' }>
): void {
  if (iframe?.contentWindow) {
    iframe.contentWindow.postMessage(msg, location.origin);
  }
}

export function isTrustedBridgeEvent(
  e: MessageEvent,
  expectedSource?: MessageEventSource | null
): e is MessageEvent<BridgeMessage> {
  if (e.origin !== location.origin) return false;
  if (expectedSource && e.source !== expectedSource) return false;
  const data = e.data;
  if (!data || typeof data !== 'object') return false;
  return data.source === 'better-info-frame' || data.source === 'better-info-shell';
}
