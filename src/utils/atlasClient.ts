export type TopicCategoryId = 'ai' | 'kubernetes' | 'cloud' | 'mlops';
export type SessionFormatType = 'keynote' | 'workshop' | 'conference' | 'mentor-judge';

export function formatSessionTypeLabel(
  sessionType: SessionFormatType,
  style: 'short' | 'full' = 'short'
): string {
  switch (sessionType) {
    case 'keynote':
      return 'Keynote';
    case 'workshop':
      return 'Workshop';
    case 'mentor-judge':
      return 'Mentor / Judge';
    case 'conference':
      return style === 'full' ? 'Conference' : 'Talk';
  }
}

export interface RawSpeakingEvent {
  id: string;
  date: string;
  event: string;
  city: string;
  talk: string;
  format?: SessionFormatType;
  photos: string[];
  description: string;
  topics: string[];
  slidesUrl?: string;
  recordingUrl?: string;
  eventUrl?: string;
  linkedinUrl?: string;
}

export interface VerifiedLocation {
  id: string;
  cityKey: string;
  city: string;
  country: string;
  countryCode: string;
  flag: string;
  regionId: 'turkiye' | 'central-asia' | 'mena' | 'balkans-caucasus';
  regionName: string;
  lat: number;
  lon: number;
  isBaseHub: boolean;
  note?: string;
}

export interface EnrichedSpeakingEvent extends RawSpeakingEvent {
  isOnline: boolean;
  locationId: string | null;
  cityName: string;
  countryName: string;
  countryCode: string;
  flag: string;
  regionId: string;
  regionName: string;
  lat: number | null;
  lon: number | null;
  year: string;
  sessionType: SessionFormatType;
  topicCategories: TopicCategoryId[];
  primaryCategory: TopicCategoryId;
}

export interface CityDestination extends VerifiedLocation {
  eventsCount: number;
  events: EnrichedSpeakingEvent[];
  latestDate: string;
  years: string[];
  topicCategories: TopicCategoryId[];
  position3D: [number, number, number];
}

export interface TravelRouteArc {
  id: string;
  fromCityId: string;
  toCityId: string;
  fromCity: string;
  toCity: string;
  fromCoords: [number, number]; // [lat, lon]
  toCoords: [number, number]; // [lat, lon]
  distanceKm: number;
  kind: 'hub' | 'chronological';
  year: string;
  color: string;
  points3D: Array<[number, number, number]>;
}

export interface RegionSummary {
  id: string;
  name: string;
  color: string;
  talksCount: number;
  citiesCount: number;
  countriesCount: number;
  cities: CityDestination[];
}

export interface TopicCategorySummary {
  id: TopicCategoryId;
  label: string;
  shortLabel: string;
  subLabel: string;
  color: string;
  talksCount: number;
  citiesCount: number;
  countriesCount: number;
}

export interface UnverifiedLocationFinding {
  eventId: string;
  cityString: string;
  reason: string;
}

export interface SameDateFinding {
  date: string;
  eventIds: string[];
  descriptions: string[];
}

export interface SpeakingAtlasData {
  metrics: {
    totalTalks: number;
    physicalTalks: number;
    onlineTalks: number;
    uniqueCountries: number;
    uniqueCities: number;
    uniqueRegions: number;
    keynotesCount: number;
    workshopsCount: number;
    conferencesCount: number;
    mentorJudgeCount: number;
  };
  events: EnrichedSpeakingEvent[];
  cities: CityDestination[];
  regions: RegionSummary[];
  topics: TopicCategorySummary[];
  years: Array<{ year: string; talksCount: number; citiesCount: number }>;
  routes: TravelRouteArc[];
  unverifiedLocations: UnverifiedLocationFinding[];
  sameDateFindings: SameDateFinding[];
}

export const GLOBE_RADIUS = 2.65;

/**
 * Converts geographic (latitude, longitude) in degrees to 3D Cartesian coordinates
 * on a sphere of radius R (where +Y is North Pole, +Z faces lon=0, +X faces lon=90E).
 */
export function latLonToVector3(
  lat: number,
  lon: number,
  radius = GLOBE_RADIUS
): [number, number, number] {
  const phi = ((90 - lat) * Math.PI) / 180;
  const theta = ((lon + 90) * Math.PI) / 180;

  const x = -radius * Math.sin(phi) * Math.cos(theta);
  const y = radius * Math.cos(phi);
  const z = radius * Math.sin(phi) * Math.sin(theta);

  const round = (v: number) => Math.round(v * 1e6) / 1e6;
  return [round(x), round(y), round(z)];
}

/**
 * Computes real-world Haversine great-circle distance in kilometers between two coordinates.
 */
export function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

/**
 * Generates 3D points along a true spherical Great-Circle arc (via spherical linear interpolation)
 * between two [lat, lon] endpoints, elevated smoothly above the sphere surface.
 */
export function computeGreatCircleArcPoints(
  startLat: number,
  startLon: number,
  endLat: number,
  endLon: number,
  radius = GLOBE_RADIUS,
  segments = 44
): Array<[number, number, number]> {
  const p0 = latLonToVector3(startLat, startLon, 1);
  const p1 = latLonToVector3(endLat, endLon, 1);

  const dot = Math.min(
    1,
    Math.max(-1, p0[0] * p1[0] + p0[1] * p1[1] + p0[2] * p1[2])
  );
  const omega = Math.acos(dot);
  const sinOmega = Math.sin(omega);

  // Arc peak elevation scales proportionally with angular distance so short routes stay low and inter-regional routes arch gracefully
  const maxLift = radius * Math.min(0.26, Math.max(0.035, (omega / Math.PI) * 0.48));

  const points: Array<[number, number, number]> = [];
  const round = (v: number) => Math.round(v * 1e6) / 1e6;

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    let ux: number;
    let uy: number;
    let uz: number;

    if (sinOmega < 1e-5) {
      ux = p0[0] + (p1[0] - p0[0]) * t;
      uy = p0[1] + (p1[1] - p0[1]) * t;
      uz = p0[2] + (p1[2] - p0[2]) * t;
    } else {
      const w0 = Math.sin((1 - t) * omega) / sinOmega;
      const w1 = Math.sin(t * omega) / sinOmega;
      ux = p0[0] * w0 + p1[0] * w1;
      uy = p0[1] * w0 + p1[1] * w1;
      uz = p0[2] * w0 + p1[2] * w1;
    }

    const len = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1;
    const altitude = radius + Math.sin(t * Math.PI) * maxLift;

    points.push([
      round((ux / len) * altitude),
      round((uy / len) * altitude),
      round((uz / len) * altitude),
    ]);
  }

  return points;
}

export interface ClientSpeakingAtlasPayload {
  metrics: SpeakingAtlasData['metrics'];
  events: EnrichedSpeakingEvent[];
  cities: Array<Omit<CityDestination, 'events'>>;
  topics: TopicCategorySummary[];
  years: SpeakingAtlasData['years'];
  routes: Array<Omit<TravelRouteArc, 'points3D'>>;
}

/**
 * Strips duplicated nested event arrays, unused build-time audit structures,
 * and pre-baked 45-segment 3D arc coordinate arrays before embedding JSON in HTML.
 */
export function serializeClientAtlas(atlas: SpeakingAtlasData): ClientSpeakingAtlasPayload {
  return {
    metrics: atlas.metrics,
    events: atlas.events,
    cities: atlas.cities.map(({ events: _events, ...cityRest }) => cityRest),
    topics: atlas.topics,
    years: atlas.years,
    routes: atlas.routes.map(({ points3D: _points3D, ...routeRest }) => routeRest),
  };
}

/**
 * Reconstructs full SpeakingAtlasData on the client in <1ms without duplicating JSON over the wire.
 */
export function hydrateClientAtlas(payload: ClientSpeakingAtlasPayload): SpeakingAtlasData {
  const eventsByCity = new Map<string, EnrichedSpeakingEvent[]>();
  for (const ev of payload.events) {
    if (!ev.locationId) continue;
    const list = eventsByCity.get(ev.locationId) ?? [];
    list.push(ev);
    eventsByCity.set(ev.locationId, list);
  }

  const cities: CityDestination[] = payload.cities.map((c) => ({
    ...c,
    events: eventsByCity.get(c.id) ?? [],
  }));

  const routes: TravelRouteArc[] = payload.routes.map((r) => ({
    ...r,
    points3D: computeGreatCircleArcPoints(
      r.fromCoords[0],
      r.fromCoords[1],
      r.toCoords[0],
      r.toCoords[1],
      GLOBE_RADIUS
    ),
  }));

  return {
    metrics: payload.metrics,
    events: payload.events,
    cities,
    regions: [],
    topics: payload.topics,
    years: payload.years,
    routes,
    unverifiedLocations: [],
    sameDateFindings: [],
  };
}
