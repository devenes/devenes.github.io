import {
  computeGreatCircleArcPoints,
  GLOBE_RADIUS,
  latLonToVector3,
  type SpeakingAtlasData,
} from '../utils/atlasClient';
import { withBase } from '../utils/paths';

interface ProjectedPoint {
  sx: number;
  sy: number;
  visible: boolean;
}

interface PreparedRoute {
  kind: 'hub' | 'chronological';
  isInternationalHub: boolean;
  points: Array<[number, number, number]>;
  pulseSpeed: number;
  pulseOffset: number;
}

interface LandRing {
  /** Interleaved [x, y, z, ...] on sphere of radius GLOBE_RADIUS */
  coords: Float32Array;
}

const FRAME_INTERVAL_MS = 36; // ~28 fps: smooth orbital drift with minimal CPU/GPU wakeups

export class AmbientGlobeBackground {
  private container: HTMLElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private atlas: SpeakingAtlasData;

  private routes: PreparedRoute[] = [];
  private landRings: LandRing[] = [];
  private stars: Array<{ u: number; v: number; r: number; alpha: number; warm: boolean }> = [];

  private cssWidth = 1280;
  private cssHeight = 800;
  private renderScale = 0.8;

  private isMotionReduced = false;
  private isUserPaused = false;
  private isDialogPaused = false;
  private isDocumentHidden = false;
  private rafId: number | null = null;
  private lastFrameTime = 0;
  private elapsedSeconds = 0;
  private lastTickTimestamp = 0;

  private boundResize = () => {
    this.updateCanvasDimensions();
    this.renderSingleFrame();
  };

  private boundVisibility = () => {
    this.isDocumentHidden = document.hidden;
    this.syncAnimationLoop();
  };

  constructor(container: HTMLElement, atlas: SpeakingAtlasData) {
    this.container = container;
    this.atlas = atlas;

    this.canvas = document.createElement('canvas');
    this.canvas.className = 'w-full h-full block pointer-events-none select-none';
    this.canvas.setAttribute('aria-hidden', 'true');
    this.ctx = this.canvas.getContext('2d', { alpha: true });

    this.container.innerHTML = '';
    this.container.appendChild(this.canvas);

    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      this.isMotionReduced = true;
    }

    this.prepareStars();
    this.prepareRoutes();
    this.updateCanvasDimensions();
    this.renderSingleFrame();

    window.addEventListener('resize', this.boundResize, { passive: true });
    document.addEventListener('visibilitychange', this.boundVisibility);

    this.syncAnimationLoop();
    void this.fetchCoastlines();
  }

  private prepareStars(): void {
    const count = 95;
    for (let i = 0; i < count; i++) {
      const u = ((i * 97 + 13) % 997) / 997;
      const v = ((i * 151 + 29) % 991) / 991;
      this.stars.push({
        u,
        v,
        r: i % 6 === 0 ? 1.35 : 0.9,
        alpha: 0.16 + (i % 7) * 0.03,
        warm: i % 4 === 0,
      });
    }
  }

  private prepareRoutes(): void {
    this.routes = this.atlas.routes.map((route, idx) => ({
      kind: route.kind,
      isInternationalHub: route.color === '#E2A84B',
      points: computeGreatCircleArcPoints(
        route.fromCoords[0],
        route.fromCoords[1],
        route.toCoords[0],
        route.toCoords[1],
        GLOBE_RADIUS,
        32
      ),
      pulseSpeed: 0.14 + (idx % 5) * 0.025,
      pulseOffset: (idx * 0.19) % 1,
    }));
  }

  private async fetchCoastlines(): Promise<void> {
    try {
      const res = await fetch(withBase('data/land.json'));
      if (!res.ok) return;
      const fc = (await res.json()) as {
        features?: Array<{
          geometry?: {
            type: string;
            coordinates: number[][][] | number[][][][];
          };
        }>;
      };
      if (!fc?.features) return;

      const rings: LandRing[] = [];
      const ingestRing = (ring: number[][]) => {
        if (ring.length < 4) return;
        const pts: number[] = [];
        for (let i = 0; i < ring.length; i++) {
          const [lon, lat] = ring[i];
          if (i > 0 && Math.abs(lon - ring[i - 1][0]) > 170) continue;
          const [x, y, z] = latLonToVector3(lat, lon, GLOBE_RADIUS);
          pts.push(x, y, z);
        }
        if (pts.length >= 9) {
          rings.push({ coords: new Float32Array(pts) });
        }
      };

      for (const feat of fc.features) {
        const geom = feat.geometry;
        if (!geom) continue;
        if (geom.type === 'Polygon') {
          for (const ring of geom.coordinates as number[][][]) {
            ingestRing(ring);
          }
        } else if (geom.type === 'MultiPolygon') {
          for (const poly of geom.coordinates as number[][][][]) {
            for (const ring of poly) {
              ingestRing(ring);
            }
          }
        }
      }

      this.landRings = rings;
      this.renderSingleFrame();
    } catch {
      // Progressive enhancement
    }
  }

  private updateCanvasDimensions(): void {
    this.cssWidth = this.container.clientWidth || window.innerWidth || 1280;
    this.cssHeight = this.container.clientHeight || window.innerHeight || 800;

    const maxDim = Math.max(this.cssWidth, this.cssHeight, 1);
    this.renderScale = Math.min(0.88, Math.max(0.6, 1180 / maxDim));

    this.canvas.width = Math.max(1, Math.round(this.cssWidth * this.renderScale));
    this.canvas.height = Math.max(1, Math.round(this.cssHeight * this.renderScale));
  }

  public isPaused(): boolean {
    return this.isMotionReduced || this.isUserPaused;
  }

  public setUserPaused(paused: boolean): void {
    this.isUserPaused = paused;
    if (!paused && this.isMotionReduced) {
      this.isMotionReduced = false;
    }
    this.syncAnimationLoop();
    if (this.isPaused()) {
      this.renderSingleFrame();
    }
  }

  public setDialogPaused(paused: boolean): void {
    this.isDialogPaused = paused;
    this.syncAnimationLoop();
  }

  private shouldAnimate(): boolean {
    return (
      Boolean(this.ctx) &&
      !this.isMotionReduced &&
      !this.isUserPaused &&
      !this.isDialogPaused &&
      !this.isDocumentHidden
    );
  }

  private syncAnimationLoop(): void {
    if (this.shouldAnimate()) {
      if (this.rafId === null) {
        this.lastTickTimestamp = performance.now();
        this.lastFrameTime = 0;
        const tick = (now: number) => {
          if (!this.shouldAnimate()) {
            this.rafId = null;
            return;
          }
          this.rafId = requestAnimationFrame(tick);
          if (now - this.lastFrameTime < FRAME_INTERVAL_MS) return;

          const dt = Math.min(0.1, Math.max(0, (now - this.lastTickTimestamp) * 0.001));
          this.lastTickTimestamp = now;
          this.lastFrameTime = now;
          this.elapsedSeconds += dt;
          this.drawFrame(this.elapsedSeconds);
        };
        this.rafId = requestAnimationFrame(tick);
      }
    } else if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public renderSingleFrame(): void {
    this.drawFrame(this.elapsedSeconds);
  }

  private drawFrame(t: number): void {
    const ctx = this.ctx;
    if (!ctx) return;

    const w = this.canvas.width;
    const h = this.canvas.height;
    ctx.clearRect(0, 0, w, h);

    const isDesktop = this.cssWidth >= 1024;
    // Frame the globe so Istanbul & speaking routes sit prominently in the open right-center window on desktop
    // and frame the dark smoked-glass cards cleanly on mobile
    const cx = isDesktop ? w * 0.66 : w * 0.52;
    const cy = isDesktop ? h * 0.43 : h * 0.36;
    const globeScreenR = isDesktop
      ? Math.min(w * 0.42, h * 0.48)
      : Math.min(w * 0.72, h * 0.42);

    // 1. Subtle deep-space starfield
    for (const star of this.stars) {
      const sx = star.u * w;
      const sy = star.v * h;
      ctx.fillStyle = star.warm
        ? `rgba(226, 199, 153, ${star.alpha})`
        : `rgba(168, 178, 196, ${star.alpha})`;
      ctx.beginPath();
      ctx.arc(sx, sy, star.r * this.renderScale, 0, Math.PI * 2);
      ctx.fill();
    }

    // Gentle orbital sway centered on Europe, Türkiye, MENA & Central Asia (~22°E to ~56°E)
    const camLat = 33.5 + Math.sin(t * 0.13) * 2.8;
    const camLon = 39.0 + Math.sin(t * 0.17) * 17.0;
    const camDist = 9.6;
    const camPos = latLonToVector3(camLat, camLon, camDist);

    const fx = -camPos[0] / camDist;
    const fy = -camPos[1] / camDist;
    const fz = -camPos[2] / camDist;

    const rLen = Math.hypot(fx, fz) || 1;
    const rx = -fz / rLen;
    const ry = 0;
    const rz = fx / rLen;

    const ux = ry * fz - rz * fy;
    const uy = rz * fx - rx * fz;
    const uz = rx * fy - ry * fx;

    const sinHalfLimb = GLOBE_RADIUS / camDist;
    const tanHalfLimb = sinHalfLimb / Math.sqrt(Math.max(0.01, 1 - sinHalfLimb * sinHalfLimb));
    const focal = globeScreenR / tanHalfLimb;
    const limbBackCutoffDot = GLOBE_RADIUS / camDist;

    const project = (
      px: number,
      py: number,
      pz: number,
      surfaceRadius = GLOBE_RADIUS
    ): ProjectedPoint => {
      const dx = px - camPos[0];
      const dy = py - camPos[1];
      const dz = pz - camPos[2];
      const zCam = dx * fx + dy * fy + dz * fz;
      if (zCam <= 0.2) {
        return { sx: 0, sy: 0, visible: false };
      }
      const xCam = dx * rx + dy * ry + dz * rz;
      const yCam = dx * ux + dy * uy + dz * uz;
      const scale = focal / zCam;

      const invR = 1 / (surfaceRadius || GLOBE_RADIUS);
      const camDirDot = px * invR * -fx + py * invR * -fy + pz * invR * -fz;
      const sx = cx + xCam * scale;
      const sy = cy - yCam * scale;
      const radialSq = (sx - cx) * (sx - cx) + (sy - cy) * (sy - cy);
      const visible =
        camDirDot >= limbBackCutoffDot - 0.02 ||
        (surfaceRadius > GLOBE_RADIUS && radialSq >= globeScreenR * globeScreenR * 0.97);

      return { sx, sy, visible };
    };

    // 2. Outer planetary atmospheric corona
    const coronaGrad = ctx.createRadialGradient(
      cx,
      cy,
      globeScreenR * 0.94,
      cx,
      cy,
      globeScreenR * 1.2
    );
    coronaGrad.addColorStop(0, 'rgba(84, 126, 188, 0.34)');
    coronaGrad.addColorStop(0.45, 'rgba(52, 84, 134, 0.14)');
    coronaGrad.addColorStop(1, 'rgba(11, 12, 14, 0)');
    ctx.fillStyle = coronaGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, globeScreenR * 1.2, 0, Math.PI * 2);
    ctx.fill();

    // 3. Deep midnight-sapphire ocean sphere
    const oceanGrad = ctx.createRadialGradient(
      cx - globeScreenR * 0.22,
      cy - globeScreenR * 0.22,
      globeScreenR * 0.06,
      cx,
      cy,
      globeScreenR
    );
    oceanGrad.addColorStop(0, '#101D36');
    oceanGrad.addColorStop(0.65, '#091224');
    oceanGrad.addColorStop(1, '#060C18');
    ctx.fillStyle = oceanGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, globeScreenR, 0, Math.PI * 2);
    ctx.fill();

    // 4. Clipped sphere interior: graticule, sapphire continents, and Fresnel inner limb glow
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, globeScreenR, 0, Math.PI * 2);
    ctx.clip();

    // Subtle spherical graticule
    ctx.strokeStyle = 'rgba(138, 168, 212, 0.075)';
    ctx.lineWidth = Math.max(0.75, 0.95 * this.renderScale);

    for (let lat = -40; lat <= 70; lat += 20) {
      ctx.beginPath();
      let penDown = false;
      for (let lon = -30; lon <= 130; lon += 5) {
        const [px, py, pz] = latLonToVector3(lat, lon, GLOBE_RADIUS);
        const p = project(px, py, pz);
        if (p.visible) {
          if (!penDown) {
            ctx.moveTo(p.sx, p.sy);
            penDown = true;
          } else {
            ctx.lineTo(p.sx, p.sy);
          }
        } else {
          penDown = false;
        }
      }
      ctx.stroke();
    }

    for (let lon = -20; lon <= 120; lon += 20) {
      ctx.beginPath();
      let penDown = false;
      for (let lat = -45; lat <= 75; lat += 5) {
        const [px, py, pz] = latLonToVector3(lat, lon, GLOBE_RADIUS);
        const p = project(px, py, pz);
        if (p.visible) {
          if (!penDown) {
            ctx.moveTo(p.sx, p.sy);
            penDown = true;
          } else {
            ctx.lineTo(p.sx, p.sy);
          }
        } else {
          penDown = false;
        }
      }
      ctx.stroke();
    }

    // Continents from data/land.json: clamp back-hemisphere vertices onto the horizon rim
    // so filled continents meet the curved planet edge cleanly without straight-chord artifacts
    if (this.landRings.length > 0) {
      ctx.fillStyle = 'rgba(34, 58, 98, 0.78)';
      ctx.strokeStyle = 'rgba(130, 168, 218, 0.44)';
      ctx.lineWidth = Math.max(0.9, 1.15 * this.renderScale);

      for (const ring of this.landRings) {
        const pts = ring.coords;
        let frontCount = 0;

        ctx.beginPath();
        for (let i = 0; i < pts.length; i += 3) {
          const px = pts[i];
          const py = pts[i + 1];
          const pz = pts[i + 2];

          const invR = 1 / GLOBE_RADIUS;
          const camDirDot = px * invR * -fx + py * invR * -fy + pz * invR * -fz;

          let sx: number;
          let sy: number;

          if (camDirDot >= limbBackCutoffDot) {
            frontCount += 1;
            const dx = px - camPos[0];
            const dy = py - camPos[1];
            const dz = pz - camPos[2];
            const zCam = dx * fx + dy * fy + dz * fz;
            const scale = focal / Math.max(0.2, zCam);
            sx = cx + (dx * rx + dy * ry + dz * rz) * scale;
            sy = cy - (dx * ux + dy * uy + dz * uz) * scale;
          } else {
            // Project tangent direction onto horizon rim so polygon wraps cleanly along limb
            const tx = px * rx + py * ry + pz * rz;
            const ty = px * ux + py * uy + pz * uz;
            const tLen = Math.hypot(tx, ty) || 1;
            sx = cx + (tx / tLen) * (globeScreenR * 1.004);
            sy = cy - (ty / tLen) * (globeScreenR * 1.004);
          }

          if (i === 0) {
            ctx.moveTo(sx, sy);
          } else {
            ctx.lineTo(sx, sy);
          }
        }

        if (frontCount >= 2) {
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      }
    }

    // Inner Fresnel atmospheric horizon glow (matching /map/ GLSL limb shader)
    const fresnelGrad = ctx.createRadialGradient(
      cx,
      cy,
      globeScreenR * 0.72,
      cx,
      cy,
      globeScreenR
    );
    fresnelGrad.addColorStop(0, 'rgba(70, 112, 176, 0)');
    fresnelGrad.addColorStop(0.72, 'rgba(82, 126, 190, 0.08)');
    fresnelGrad.addColorStop(0.92, 'rgba(116, 158, 218, 0.26)');
    fresnelGrad.addColorStop(1, 'rgba(164, 196, 238, 0.48)');
    ctx.fillStyle = fresnelGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, globeScreenR, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // Crisp outer horizon ring
    ctx.strokeStyle = 'rgba(148, 184, 232, 0.42)';
    ctx.lineWidth = Math.max(1.1, 1.5 * this.renderScale);
    ctx.beginPath();
    ctx.arc(cx, cy, globeScreenR, 0, Math.PI * 2);
    ctx.stroke();

    // 5. Crisp great-circle speaking routes & traveling light pulses (no additive center white-out)
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const showPulses = !this.isPaused();

    for (const route of this.routes) {
      const projectedArc: ProjectedPoint[] = [];
      let anyVisible = false;

      for (const [px, py, pz] of route.points) {
        const r = Math.hypot(px, py, pz);
        const proj = project(px, py, pz, r);
        projectedArc.push(proj);
        if (proj.visible) anyVisible = true;
      }

      if (!anyVisible) continue;

      ctx.strokeStyle =
        route.kind === 'hub'
          ? route.isInternationalHub
            ? 'rgba(238, 186, 96, 0.72)'
            : 'rgba(214, 172, 138, 0.56)'
          : 'rgba(150, 180, 216, 0.44)';
      ctx.lineWidth =
        route.kind === 'hub'
          ? Math.max(1.2, 1.65 * this.renderScale)
          : Math.max(0.95, 1.25 * this.renderScale);

      ctx.beginPath();
      let penDown = false;
      for (const pt of projectedArc) {
        if (pt.visible) {
          if (!penDown) {
            ctx.moveTo(pt.sx, pt.sy);
            penDown = true;
          } else {
            ctx.lineTo(pt.sx, pt.sy);
          }
        } else {
          penDown = false;
        }
      }
      ctx.stroke();

      // Traveling light packet along the route arc
      if (showPulses && projectedArc.length >= 4) {
        const progress = (t * route.pulseSpeed + route.pulseOffset) % 1;
        const headFloat = progress * (projectedArc.length - 1);
        const headIdx = Math.floor(headFloat);
        const frac = headFloat - headIdx;
        const p0 = projectedArc[headIdx];
        const p1 = projectedArc[Math.min(projectedArc.length - 1, headIdx + 1)];

        if (p0.visible && p1.visible) {
          const hx = p0.sx + (p1.sx - p0.sx) * frac;
          const hy = p0.sy + (p1.sy - p0.sy) * frac;

          const tailIdx = Math.max(0, headIdx - 3);
          const tailPt = projectedArc[tailIdx];
          if (tailPt.visible) {
            const tailGrad = ctx.createLinearGradient(tailPt.sx, tailPt.sy, hx, hy);
            tailGrad.addColorStop(0, 'rgba(226, 168, 75, 0)');
            tailGrad.addColorStop(1, 'rgba(255, 246, 220, 0.85)');
            ctx.strokeStyle = tailGrad;
            ctx.lineWidth = Math.max(1.4, 2.0 * this.renderScale);
            ctx.beginPath();
            ctx.moveTo(tailPt.sx, tailPt.sy);
            for (let k = tailIdx + 1; k <= headIdx; k++) {
              if (projectedArc[k].visible) {
                ctx.lineTo(projectedArc[k].sx, projectedArc[k].sy);
              }
            }
            ctx.lineTo(hx, hy);
            ctx.stroke();
          }

          const pulseR = Math.max(1.8, 2.6 * this.renderScale);
          ctx.fillStyle = 'rgba(255, 250, 235, 0.92)';
          ctx.beginPath();
          ctx.arc(hx, hy, pulseR, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // 6. Speaking city markers (distinct golden constellation points without overdraw washout)
    for (const city of this.atlas.cities) {
      const [px, py, pz] = city.position3D;
      const proj = project(px, py, pz, GLOBE_RADIUS);
      if (!proj.visible) continue;

      const isHub = city.isBaseHub || city.eventsCount >= 2;
      const coreR = (city.isBaseHub ? 3.2 : isHub ? 2.4 : 1.8) * this.renderScale;
      const haloR = coreR * 2.8;

      const cityGrad = ctx.createRadialGradient(proj.sx, proj.sy, 0, proj.sx, proj.sy, haloR);
      cityGrad.addColorStop(
        0,
        city.isBaseHub ? 'rgba(226, 168, 75, 0.65)' : 'rgba(243, 208, 138, 0.42)'
      );
      cityGrad.addColorStop(1, 'rgba(226, 168, 75, 0)');
      ctx.fillStyle = cityGrad;
      ctx.beginPath();
      ctx.arc(proj.sx, proj.sy, haloR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = city.isBaseHub ? '#FFE8B0' : '#FFFBEB';
      ctx.beginPath();
      ctx.arc(proj.sx, proj.sy, Math.max(1.2, coreR), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  public dispose(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener('resize', this.boundResize);
    document.removeEventListener('visibilitychange', this.boundVisibility);
  }
}
