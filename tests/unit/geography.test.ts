import { describe, expect, it } from 'vitest';
import rawEvents from '../../data/events.json';
import rawLocations from '../../data/locations.json';
import {
  buildSpeakingAtlas,
  computeGreatCircleArcPoints,
  GLOBE_RADIUS,
  haversineDistanceKm,
  hydrateClientAtlas,
  latLonToVector3,
  serializeClientAtlas,
} from '../../src/utils/geography';

describe('Global Speaking Atlas Geographic & Aggregation Engine', () => {
  it('computes exact metrics from authoritative data/events.json and data/locations.json', () => {
    const atlas = buildSpeakingAtlas(rawEvents, rawLocations);

    expect(atlas.metrics.totalTalks).toBe(69);
    expect(atlas.metrics.physicalTalks).toBe(58);
    expect(atlas.metrics.onlineTalks).toBe(11);
    expect(atlas.metrics.uniqueCountries).toBe(14);
    expect(atlas.metrics.uniqueCities).toBe(33);
    expect(atlas.metrics.mentorJudgeCount).toBe(3);
    expect(atlas.unverifiedLocations).toHaveLength(0);

    const vibeLounge = atlas.events.find((e) => e.id === 'devfest-skopje-vibe-lounge-2026');
    expect(vibeLounge?.sessionType).toBe('mentor-judge');
    const prishtina = atlas.events.find((e) => e.id === 'build-with-ai-prishtina-hackathon-2026');
    expect(prishtina?.sessionType).toBe('mentor-judge');
    const tashkentJury = atlas.events.find((e) => e.id === 'president-tech-award-jury-tashkent-2023');
    expect(tashkentJury?.sessionType).toBe('mentor-judge');
    const caucasusKeynote = atlas.events.find((e) => e.id === 'build-with-ai-hackathon-caucasus-2024');
    expect(caucasusKeynote?.sessionType).toBe('keynote');
  });

  it('aggregates multiple appearances in the same city into a single CityDestination without duplicating markers', () => {
    const atlas = buildSpeakingAtlas(rawEvents, rawLocations);

    const istanbul = atlas.cities.find((c) => c.id === 'istanbul-tr');
    expect(istanbul).toBeDefined();
    expect(istanbul!.eventsCount).toBe(8);
    expect(istanbul!.events).toHaveLength(8);

    const sarajevo = atlas.cities.find((c) => c.id === 'sarajevo-ba');
    expect(sarajevo).toBeDefined();
    expect(sarajevo!.eventsCount).toBe(3);

    const almaty = atlas.cities.find((c) => c.id === 'almaty-kz');
    expect(almaty).toBeDefined();
    expect(almaty!.eventsCount).toBe(2);
  });

  it('never plots Online events as physical city destinations or route endpoints', () => {
    const atlas = buildSpeakingAtlas(rawEvents, rawLocations);

    const onlineCity = atlas.cities.find(
      (c) => c.city.toLowerCase() === 'online' || c.id === 'online'
    );
    expect(onlineCity).toBeUndefined();

    const onlineEvents = atlas.events.filter((e) => e.isOnline);
    expect(onlineEvents).toHaveLength(11);
    for (const ev of onlineEvents) {
      expect(ev.locationId).toBeNull();
      expect(ev.lat).toBeNull();
      expect(ev.lon).toBeNull();
    }

    for (const route of atlas.routes) {
      expect(route.fromCityId).not.toBe('online');
      expect(route.toCityId).not.toBe('online');
    }
  });

  it('flags unverified physical locations for review instead of silently plotting or guessing coordinates', () => {
    const mockEvents = [
      ...rawEvents,
      {
        id: 'mystery-conf-atlantis-2026',
        date: '2026-11-01',
        event: 'Atlantis Cloud Summit',
        city: 'Atlantis, Ocean',
        talk: 'Subsea Kubernetes Clusters',
        photos: [],
        description: 'Test unverified location handling.',
        topics: ['Kubernetes'],
      },
    ];

    const atlas = buildSpeakingAtlas(mockEvents, rawLocations);
    expect(atlas.unverifiedLocations).toHaveLength(1);
    expect(atlas.unverifiedLocations[0].eventId).toBe('mystery-conf-atlantis-2026');
    expect(atlas.unverifiedLocations[0].cityString).toBe('Atlantis, Ocean');
    // Physical cities count remains 33 (never silently plotted)
    expect(atlas.metrics.uniqueCities).toBe(33);
  });

  it('generates valid spherical 3D coordinates and elevated great-circle route arcs', () => {
    const istanbul3D = latLonToVector3(41.0082, 28.9784, GLOBE_RADIUS);
    const radiusCheck = Math.hypot(istanbul3D[0], istanbul3D[1], istanbul3D[2]);
    expect(radiusCheck).toBeCloseTo(GLOBE_RADIUS, 3);

    const arc = computeGreatCircleArcPoints(
      41.0082,
      28.9784,
      43.222,
      76.8512,
      GLOBE_RADIUS,
      20
    );
    expect(arc).toHaveLength(21);

    // Start and end points lie on the sphere surface, midpoint is elevated above GLOBE_RADIUS
    const startR = Math.hypot(arc[0][0], arc[0][1], arc[0][2]);
    const midR = Math.hypot(arc[10][0], arc[10][1], arc[10][2]);
    const endR = Math.hypot(arc[20][0], arc[20][1], arc[20][2]);

    expect(startR).toBeCloseTo(GLOBE_RADIUS, 3);
    expect(endR).toBeCloseTo(GLOBE_RADIUS, 3);
    expect(midR).toBeGreaterThan(GLOBE_RADIUS);

    const distIstanbulAlmaty = haversineDistanceKm(41.0082, 28.9784, 43.222, 76.8512);
    expect(distIstanbulAlmaty).toBeGreaterThan(3800);
    expect(distIstanbulAlmaty).toBeLessThan(4100);
  });

  it('slim-serializes client atlas payload by >65% and hydrates city events and 3D routes losslessly', () => {
    const fullAtlas = buildSpeakingAtlas(rawEvents, rawLocations);
    const fullJsonBytes = JSON.stringify(fullAtlas).length;

    const slimPayload = serializeClientAtlas(fullAtlas);
    const slimJsonBytes = JSON.stringify(slimPayload).length;

    expect(slimJsonBytes).toBeLessThan(fullJsonBytes * 0.35);

    const hydrated = hydrateClientAtlas(slimPayload);
    expect(hydrated.metrics).toEqual(fullAtlas.metrics);
    expect(hydrated.events).toHaveLength(69);
    expect(hydrated.cities).toHaveLength(33);

    const istanbul = hydrated.cities.find((c) => c.id === 'istanbul-tr');
    expect(istanbul?.events).toHaveLength(8);
    expect(hydrated.routes.length).toBe(fullAtlas.routes.length);
    expect(hydrated.routes[0].points3D.length).toBeGreaterThan(20);
  });
});
