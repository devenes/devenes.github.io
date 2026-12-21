import { withBase } from '../utils/paths';

export interface StageDeckCard {
  id: string;
  eventId: string | null;
  cityId: string;
  title: string;
  subtitle: string;
  cityLabel: string;
  lat: number;
  lon: number;
  src: string;
  alt: string;
  objectPosition: string;
}

export interface HorizonCityPoint {
  id: string;
  city: string;
  lat: number;
  lon: number;
  isBaseHub: boolean;
}

interface GeoRing {
  coords: Array<[number, number]>;
}

const DEG2RAD = Math.PI / 180;
const ISTANBUL = { lat: 41.0082, lon: 28.9784 };

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  );
}

function latLonToUnit(latDeg: number, lonDeg: number): [number, number, number] {
  const lat = latDeg * DEG2RAD;
  const lon = lonDeg * DEG2RAD;
  return [
    Math.cos(lat) * Math.sin(lon),
    Math.sin(lat),
    Math.cos(lat) * Math.cos(lon),
  ];
}

function rotatePoint(
  p: [number, number, number],
  centerLonRad: number,
  centerLatRad: number
): [number, number, number] {
  // Rotate around Y by -centerLon, then around X by +centerLat
  const cosLon = Math.cos(-centerLonRad);
  const sinLon = Math.sin(-centerLonRad);
  const x1 = p[0] * cosLon + p[2] * sinLon;
  const z1 = -p[0] * sinLon + p[2] * cosLon;
  const y1 = p[1];

  const cosLat = Math.cos(centerLatRad);
  const sinLat = Math.sin(centerLatRad);
  const y2 = y1 * cosLat - z1 * sinLat;
  const z2 = y1 * sinLat + z1 * cosLat;
  return [x1, y2, z2];
}

function slerpPoints(
  a: [number, number, number],
  b: [number, number, number],
  steps: number,
  liftPeak: number
): Array<[number, number, number]> {
  const dot = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
  const omega = Math.acos(dot);
  const out: Array<[number, number, number]> = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    let x: number;
    let y: number;
    let z: number;
    if (omega < 0.0001) {
      x = a[0];
      y = a[1];
      z = a[2];
    } else {
      const sinO = Math.sin(omega);
      const w1 = Math.sin((1 - t) * omega) / sinO;
      const w2 = Math.sin(t * omega) / sinO;
      x = w1 * a[0] + w2 * b[0];
      y = w1 * a[1] + w2 * b[1];
      z = w1 * a[2] + w2 * b[2];
    }
    const alt = 1 + Math.sin(Math.PI * t) * liftPeak;
    out.push([x * alt, y * alt, z * alt]);
  }
  return out;
}

function extractLandRings(geo: unknown): GeoRing[] {
  const rings: GeoRing[] = [];
  if (!geo || typeof geo !== 'object') return rings;
  const features = (geo as { features?: Array<{ geometry?: { type?: string; coordinates?: unknown } }> })
    .features;
  if (!Array.isArray(features)) return rings;

  for (const feature of features) {
    const geom = feature.geometry;
    if (!geom || !geom.coordinates) continue;
    if (geom.type === 'Polygon') {
      const polys = geom.coordinates as Array<Array<[number, number]>>;
      if (Array.isArray(polys[0])) rings.push({ coords: polys[0] });
    } else if (geom.type === 'MultiPolygon') {
      const multi = geom.coordinates as Array<Array<Array<[number, number]>>>;
      for (const poly of multi) {
        if (Array.isArray(poly[0])) rings.push({ coords: poly[0] });
      }
    }
  }
  return rings;
}

class SculpturalHorizonGlobe {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private rings: GeoRing[] = [];
  private unitCities: Array<HorizonCityPoint & { unit: [number, number, number] }> = [];
  private arcs: Array<{ cityId: string; points: Array<[number, number, number]> }> = [];

  private centerLon = 36;
  private centerLat = 34;
  private targetLon = 36;
  private targetLat = 34;
  private highlightedCityId = 'istanbul-tr';

  private isPaused = prefersReducedMotion();
  private isInView = true;
  private rafId: number | null = null;
  private lastTs = 0;
  private pulsePhase = 0;

  constructor(canvas: HTMLCanvasElement, cities: HorizonCityPoint[]) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');

    const istUnit = latLonToUnit(ISTANBUL.lat, ISTANBUL.lon);
    this.unitCities = cities.map((c) => ({
      ...c,
      unit: latLonToUnit(c.lat, c.lon),
    }));

    this.arcs = this.unitCities
      .filter((c) => !c.isBaseHub)
      .map((c) => ({
        cityId: c.id,
        points: slerpPoints(istUnit, c.unit, 26, 0.14),
      }));

    this.resize();
    window.addEventListener('resize', () => this.resize());

    if ('IntersectionObserver' in window) {
      const obs = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            this.isInView = entry.isIntersecting;
            this.syncLoop();
          }
        },
        { threshold: 0.05 }
      );
      obs.observe(canvas);
    }

    document.addEventListener('visibilitychange', () => this.syncLoop());

    this.loadCoastlines();
    this.renderFrame(0);
    this.syncLoop();
  }

  private async loadCoastlines(): Promise<void> {
    try {
      const res = await fetch(withBase('data/land.json'));
      if (!res.ok) return;
      const json = await res.json();
      this.rings = extractLandRings(json);
      this.renderFrame(0);
    } catch {
      // Keep clean graticule + arcs fallback
    }
  }

  public focusCity(cityId: string, lat: number, lon: number): void {
    this.highlightedCityId = cityId;
    this.targetLon = lon;
    this.targetLat = Math.max(12, Math.min(54, lat * 0.72 + 10));
    if (this.isPaused) {
      this.centerLon = this.targetLon;
      this.centerLat = this.targetLat;
      this.renderFrame(0);
    }
  }

  public setPaused(paused: boolean): void {
    this.isPaused = paused;
    this.syncLoop();
    if (paused) {
      this.renderFrame(0);
    }
  }

  public getPaused(): boolean {
    return this.isPaused;
  }

  private resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(rect.width * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.renderFrame(0);
  }

  private syncLoop(): void {
    const shouldRun = !this.isPaused && this.isInView && !document.hidden;
    if (!shouldRun) {
      if (this.rafId !== null) {
        window.cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      this.lastTs = 0;
      return;
    }
    if (this.rafId === null) {
      this.rafId = window.requestAnimationFrame((ts) => this.tick(ts));
    }
  }

  private tick(ts: number): void {
    this.rafId = null;
    if (this.isPaused || !this.isInView || document.hidden) return;

    const dt = this.lastTs ? Math.min(0.05, (ts - this.lastTs) / 1000) : 0.016;
    this.lastTs = ts;

    // Gentle drift around target focus
    this.targetLon += dt * 1.45;
    this.centerLon += (this.targetLon - this.centerLon) * Math.min(1, dt * 3.2);
    this.centerLat += (this.targetLat - this.centerLat) * Math.min(1, dt * 3.2);
    this.pulsePhase = (this.pulsePhase + dt * 0.34) % 1;

    this.renderFrame(dt);
    this.rafId = window.requestAnimationFrame((next) => this.tick(next));
  }

  private renderFrame(_dt: number): void {
    const ctx = this.ctx;
    if (!ctx) return;

    const w = this.canvas.width;
    const h = this.canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Position sphere sculpturally along the lower-right / center horizon
    const cx = w * 0.64;
    const cy = h * 0.72;
    const radius = Math.min(w, h) * 0.62;

    const lonRad = this.centerLon * DEG2RAD;
    const latRad = this.centerLat * DEG2RAD;

    // Subtle atmospheric horizon glow (deep sapphire/cobalt — no purple)
    const halo = ctx.createRadialGradient(cx, cy, radius * 0.88, cx, cy, radius * 1.24);
    halo.addColorStop(0, 'rgba(37, 99, 235, 0.22)');
    halo.addColorStop(0.5, 'rgba(29, 78, 216, 0.09)');
    halo.addColorStop(1, 'rgba(7, 11, 20, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 1.24, 0, Math.PI * 2);
    ctx.fill();

    // Base dark ocean sphere body
    const sphereGrad = ctx.createRadialGradient(
      cx - radius * 0.3,
      cy - radius * 0.35,
      radius * 0.1,
      cx,
      cy,
      radius
    );
    sphereGrad.addColorStop(0, '#12203A');
    sphereGrad.addColorStop(0.65, '#0B1324');
    sphereGrad.addColorStop(1, '#070B14');
    ctx.fillStyle = sphereGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();

    // Crisp rim outline
    ctx.strokeStyle = 'rgba(96, 165, 250, 0.26)';
    ctx.lineWidth = Math.max(1, radius * 0.003);
    ctx.stroke();

    // Subtle graticule meridians & parallels
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.075)';
    ctx.lineWidth = 1;
    for (let lat = -60; lat <= 60; lat += 30) {
      ctx.beginPath();
      let started = false;
      for (let lon = -180; lon <= 180; lon += 6) {
        const [rx, ry, rz] = rotatePoint(latLonToUnit(lat, lon), lonRad, latRad);
        if (rz > 0) {
          const sx = cx + rx * radius;
          const sy = cy - ry * radius;
          if (!started) {
            ctx.moveTo(sx, sy);
            started = true;
          } else {
            ctx.lineTo(sx, sy);
          }
        } else {
          started = false;
        }
      }
      ctx.stroke();
    }

    for (let lon = -180; lon < 180; lon += 30) {
      ctx.beginPath();
      let started = false;
      for (let lat = -84; lat <= 84; lat += 6) {
        const [rx, ry, rz] = rotatePoint(latLonToUnit(lat, lon), lonRad, latRad);
        if (rz > 0) {
          const sx = cx + rx * radius;
          const sy = cy - ry * radius;
          if (!started) {
            ctx.moveTo(sx, sy);
            started = true;
          } else {
            ctx.lineTo(sx, sy);
          }
        } else {
          started = false;
        }
      }
      ctx.stroke();
    }

    // Natural Earth 110m vector coastlines
    if (this.rings.length > 0) {
      ctx.strokeStyle = 'rgba(147, 197, 253, 0.24)';
      ctx.fillStyle = 'rgba(30, 58, 138, 0.14)';
      ctx.lineWidth = Math.max(1, radius * 0.0025);

      for (const ring of this.rings) {
        ctx.beginPath();
        let started = false;
        let visibleCount = 0;
        for (let i = 0; i < ring.coords.length; i++) {
          const [lon, lat] = ring.coords[i];
          const [rx, ry, rz] = rotatePoint(latLonToUnit(lat, lon), lonRad, latRad);
          if (rz > 0.02) {
            const sx = cx + rx * radius;
            const sy = cy - ry * radius;
            if (!started) {
              ctx.moveTo(sx, sy);
              started = true;
            } else {
              ctx.lineTo(sx, sy);
            }
            visibleCount++;
          } else {
            started = false;
          }
        }
        if (visibleCount > 2) {
          ctx.stroke();
        }
      }
    }

    // Geodesic arcs from Istanbul to speaking cities
    for (const arc of this.arcs) {
      const isHighlighted = arc.cityId === this.highlightedCityId;
      ctx.beginPath();
      let started = false;
      let pulseScreen: [number, number] | null = null;
      const pulseIndex = Math.floor(this.pulsePhase * (arc.points.length - 1));

      for (let i = 0; i < arc.points.length; i++) {
        const [rx, ry, rz] = rotatePoint(arc.points[i], lonRad, latRad);
        if (rz > -0.04) {
          const sx = cx + rx * radius;
          const sy = cy - ry * radius;
          if (!started) {
            ctx.moveTo(sx, sy);
            started = true;
          } else {
            ctx.lineTo(sx, sy);
          }
          if (isHighlighted && i === pulseIndex) {
            pulseScreen = [sx, sy];
          }
        } else {
          started = false;
        }
      }

      ctx.strokeStyle = isHighlighted
        ? 'rgba(251, 191, 36, 0.85)'
        : 'rgba(96, 165, 250, 0.22)';
      ctx.lineWidth = isHighlighted ? Math.max(2, radius * 0.0055) : 1;
      ctx.stroke();

      if (pulseScreen) {
        ctx.fillStyle = '#FEF3C7';
        ctx.beginPath();
        ctx.arc(pulseScreen[0], pulseScreen[1], Math.max(3, radius * 0.009), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // City markers
    for (const c of this.unitCities) {
      const [rx, ry, rz] = rotatePoint(c.unit, lonRad, latRad);
      if (rz <= 0.04) continue;
      const sx = cx + rx * radius;
      const sy = cy - ry * radius;
      const isFocus = c.id === this.highlightedCityId;
      const isHub = c.isBaseHub;

      ctx.beginPath();
      ctx.arc(
        sx,
        sy,
        isFocus ? Math.max(4.5, radius * 0.012) : isHub ? Math.max(4, radius * 0.01) : 2.5,
        0,
        Math.PI * 2
      );
      ctx.fillStyle = isFocus ? '#FBBF24' : isHub ? '#F8FAFC' : '#60A5FA';
      ctx.fill();

      if (isFocus || isHub) {
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(8, radius * 0.024), 0, Math.PI * 2);
        ctx.strokeStyle = isFocus
          ? 'rgba(251, 191, 36, 0.45)'
          : 'rgba(248, 250, 252, 0.35)';
        ctx.lineWidth = 1.25;
        ctx.stroke();
      }
    }
  }
}

export function initCinematicStageHero(
  cards: StageDeckCard[],
  cities: HorizonCityPoint[]
): void {
  const hero = document.getElementById('cinematic-stage-hero');
  const canvas = document.getElementById(
    'horizon-globe-canvas'
  ) as HTMLCanvasElement | null;
  const motionBtn = document.getElementById(
    'horizon-motion-toggle'
  ) as HTMLButtonElement | null;

  let globe: SculpturalHorizonGlobe | null = null;
  if (canvas && cities.length > 0) {
    globe = new SculpturalHorizonGlobe(canvas, cities);
  }

  if (motionBtn && globe) {
    const syncMotionLabel = () => {
      const paused = globe!.getPaused();
      motionBtn.textContent = paused ? 'Play globe' : 'Pause globe';
      motionBtn.setAttribute(
        'aria-label',
        paused ? 'Resume background globe rotation' : 'Pause background globe rotation'
      );
    };
    syncMotionLabel();
    motionBtn.addEventListener('click', () => {
      globe!.setPaused(!globe!.getPaused());
      syncMotionLabel();
    });
  }

  // Subtle volumetric keynote stage spotlight tracking pointer
  if (
    hero &&
    !prefersReducedMotion() &&
    window.matchMedia?.('(pointer: fine)').matches
  ) {
    hero.addEventListener('pointermove', (ev) => {
      const rect = hero.getBoundingClientRect();
      const px = ((ev.clientX - rect.left) / rect.width) * 100;
      const py = ((ev.clientY - rect.top) / rect.height) * 100;
      hero.style.setProperty('--spot-x', `${px.toFixed(1)}%`);
      hero.style.setProperty('--spot-y', `${py.toFixed(1)}%`);
    });
  }

  // Interactive Tactile Physics Photo Deck
  const deckEl = document.getElementById('stage-photo-deck');
  const cardEls = Array.from(
    document.querySelectorAll<HTMLElement>('[data-deck-card]')
  );
  const titleEl = document.getElementById('deck-active-title');
  const subtitleEl = document.getElementById('deck-active-subtitle');
  const counterEl = document.getElementById('deck-active-counter');
  const openTalkBtn = document.getElementById('deck-open-talk-btn');
  const prevBtn = document.getElementById('deck-prev-btn');
  const nextBtn = document.getElementById('deck-next-btn');
  const statusEl = document.getElementById('deck-live-status');
  const stopButtons = Array.from(
    document.querySelectorAll<HTMLButtonElement>('[data-stage-stop]')
  );

  if (!deckEl || cardEls.length === 0 || cards.length === 0) return;

  let activeIdx = 0;

  const renderDeck = (announce = false) => {
    const total = cards.length;
    cardEls.forEach((el, idx) => {
      const rel = (idx - activeIdx + total) % total;
      const isFront = rel === 0;
      el.dataset.stackPos = String(Math.min(rel, 3));
      el.setAttribute('aria-hidden', isFront ? 'false' : 'true');
      el.style.zIndex = String(total - rel);
      el.style.transform = '';
      if (isFront) {
        el.dataset.activeCard = 'true';
      } else {
        delete el.dataset.activeCard;
      }
    });

    const active = cards[activeIdx];
    if (active) {
      if (titleEl) titleEl.textContent = active.title;
      if (subtitleEl) subtitleEl.textContent = active.subtitle;
      if (counterEl) {
        counterEl.textContent = `${String(activeIdx + 1).padStart(2, '0')} / ${String(
          total
        ).padStart(2, '0')}`;
      }
      if (openTalkBtn) {
        if (active.eventId) {
          openTalkBtn.hidden = false;
          openTalkBtn.dataset.eventId = active.eventId;
        } else {
          openTalkBtn.hidden = true;
          delete openTalkBtn.dataset.eventId;
        }
      }
      if (globe) {
        globe.focusCity(active.cityId, active.lat, active.lon);
      }
      stopButtons.forEach((btn) => {
        const stopIdx = Number(btn.dataset.stageStop ?? '-1');
        btn.setAttribute('aria-pressed', stopIdx === activeIdx ? 'true' : 'false');
      });
      if (announce && statusEl) {
        statusEl.textContent = `Stage photo ${activeIdx + 1} of ${total}: ${active.title}`;
      }
    }
  };

  const stepDeck = (delta: 1 | -1) => {
    activeIdx = (activeIdx + delta + cards.length) % cards.length;
    renderDeck(true);
  };

  prevBtn?.addEventListener('click', () => stepDeck(-1));
  nextBtn?.addEventListener('click', () => stepDeck(1));

  stopButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.stageStop ?? '0');
      activeIdx = ((idx % cards.length) + cards.length) % cards.length;
      renderDeck(true);
    });
  });

  // Pointer drag / flick physics on front card
  let dragStartX = 0;
  let draggingCard: HTMLElement | null = null;
  let draggedDistance = 0;

  deckEl.addEventListener('pointerdown', (ev) => {
    const front = deckEl.querySelector<HTMLElement>('[data-active-card="true"]');
    if (!front || !front.contains(ev.target as Node)) return;
    draggingCard = front;
    dragStartX = ev.clientX;
    draggedDistance = 0;
    front.classList.add('is-dragging');
    front.setPointerCapture?.(ev.pointerId);
  });

  deckEl.addEventListener('pointermove', (ev) => {
    if (!draggingCard) return;
    draggedDistance = ev.clientX - dragStartX;
    const rot = Math.max(-14, Math.min(14, draggedDistance * 0.08));
    draggingCard.style.transform = `translate3d(${draggedDistance}px, ${Math.abs(
      draggedDistance
    ) * -0.08}px, 0) rotate(${rot.toFixed(1)}deg)`;
  });

  const endDrag = () => {
    if (!draggingCard) return;
    const card = draggingCard;
    draggingCard = null;
    card.classList.remove('is-dragging');
    if (Math.abs(draggedDistance) > 55) {
      stepDeck(draggedDistance < 0 ? 1 : -1);
    } else if (Math.abs(draggedDistance) < 6) {
      // Simple tap/click on the photo card advances cleanly to next stage photo
      stepDeck(1);
    } else {
      card.style.transform = '';
    }
  };

  deckEl.addEventListener('pointerup', endDrag);
  deckEl.addEventListener('pointercancel', () => {
    if (!draggingCard) return;
    draggingCard.classList.remove('is-dragging');
    draggingCard.style.transform = '';
    draggingCard = null;
  });

  renderDeck(false);
}
