export interface UmamiAnalyticsConfig {
  enabled: boolean;
  websiteId: string;
  scriptUrl: string;
  domains: readonly string[];
}

export interface UmamiScriptAttributes {
  src: string;
  websiteId: string;
  domains: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const ANALYTICS_CONFIG: UmamiAnalyticsConfig = {
  // Cookieless, GDPR-compliant pageview & interaction telemetry via Umami Cloud.
  // Shares the same website ID and domain with turan-dock (devenes.github.io/turan-dock/).
  enabled: true,
  websiteId: '8eaa5053-0b42-46dd-b582-fd6fd47691db',
  scriptUrl: 'https://cloud.umami.is/script.js',
  domains: ['devenes.github.io'],
};

function validateHttpsUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' || !parsed.hostname.includes('.')) {
      return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
}

export function getUmamiScriptAttributes(
  config: UmamiAnalyticsConfig = ANALYTICS_CONFIG
): UmamiScriptAttributes | null {
  if (!config.enabled) {
    return null;
  }

  const websiteId = config.websiteId.trim();
  if (!UUID_RE.test(websiteId)) {
    return null;
  }

  const src = validateHttpsUrl(config.scriptUrl);
  if (!src) {
    return null;
  }

  const domains = config.domains
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean)
    .join(',');

  if (!domains) {
    return null;
  }

  return { src, websiteId, domains };
}
