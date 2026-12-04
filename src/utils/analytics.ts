export type UmamiEventData = Record<string, string | number | boolean>;

declare global {
  interface Window {
    umami?: {
      track: (eventName: string, eventData?: UmamiEventData) => void;
    };
  }
}

const MAX_UMAMI_EVENT_NAME_LENGTH = 50;

export function trackUmamiEvent(eventName: string, eventData?: UmamiEventData): void {
  if (typeof window === 'undefined') return;
  const trimmed = eventName.trim().slice(0, MAX_UMAMI_EVENT_NAME_LENGTH);
  if (!trimmed) return;

  try {
    if (typeof window.umami?.track === 'function') {
      if (eventData && Object.keys(eventData).length > 0) {
        window.umami.track(trimmed, eventData);
      } else {
        window.umami.track(trimmed);
      }
    }
  } catch {
    // Telemetry must never interrupt user interactions.
  }
}
