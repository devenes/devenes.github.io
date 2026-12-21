import { withBase } from '../utils/paths';

export interface DepartureStop {
  eventId: string;
  cityId: string;
  iata: string;
  city: string;
  country: string;
  dateLabel: string;
  event: string;
  talk: string;
  distanceKm: number;
  photoSrc: string;
  photoAlt: string;
  lat: number;
  lon: number;
}

const FLAP_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789·- ';

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  );
}

function animateSplitFlapSlot(
  slot: HTMLElement,
  targetChar: string,
  staggerMs: number,
  immediate: boolean
): void {
  const normalized = (targetChar || ' ').toUpperCase();
  const prev = slot.dataset.char || ' ';

  if (immediate || prefersReducedMotion() || prev === normalized) {
    slot.textContent = normalized === ' ' ? '\u00A0' : normalized;
    slot.dataset.char = normalized;
    return;
  }

  const prevTimer = slot.dataset.timerId;
  if (prevTimer) {
    window.clearTimeout(Number(prevTimer));
  }

  const timerId = window.setTimeout(() => {
    const midChar =
      FLAP_ALPHABET[Math.floor(Math.random() * (FLAP_ALPHABET.length - 3))];
    slot.classList.remove('is-flipping');
    // Force single frame reflow for crisp flip pulse
    void slot.offsetWidth;
    slot.classList.add('is-flipping');
    slot.textContent = midChar;

    const settleId = window.setTimeout(() => {
      slot.textContent = normalized === ' ' ? '\u00A0' : normalized;
      slot.dataset.char = normalized;
      slot.classList.remove('is-flipping');
    }, 115);

    slot.dataset.timerId = String(settleId);
  }, staggerMs);

  slot.dataset.timerId = String(timerId);
}

function renderSplitFlapWord(
  container: HTMLElement | null,
  text: string,
  slotsCount: number,
  immediate: boolean
): void {
  if (!container) return;
  const slots = Array.from(container.querySelectorAll<HTMLElement>('[data-flap-slot]'));
  const padded = text.toUpperCase().slice(0, slotsCount).padEnd(slotsCount, ' ');

  slots.forEach((slot, idx) => {
    animateSplitFlapSlot(slot, padded[idx] ?? ' ', idx * 24, immediate);
  });
}

function updateIstanbulClock(): void {
  const clockEls = document.querySelectorAll<HTMLElement>('[data-istanbul-clock]');
  if (clockEls.length === 0) return;

  const formatTime = () => {
    try {
      const formatted = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Europe/Istanbul',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(new Date());
      clockEls.forEach((el) => {
        el.textContent = `${formatted} TRT`;
      });
    } catch {
      clockEls.forEach((el) => {
        el.textContent = 'UTC+3';
      });
    }
  };

  formatTime();
  window.setInterval(formatTime, 30_000);
}

export function initDepartureBoardHero(stops: DepartureStop[]): void {
  updateIstanbulClock();

  const board = document.getElementById('solari-board');
  if (board && stops.length > 0) {
    const codeContainer = document.getElementById('solari-iata-slots');
    const cityContainer = document.getElementById('solari-city-slots');
    const distEl = document.getElementById('solari-distance-readout');
    const dateEl = document.getElementById('solari-date-readout');
    const eventEl = document.getElementById('solari-event-readout');
    const talkEl = document.getElementById('solari-talk-readout');
    const thumbImg = document.getElementById('solari-stage-thumb') as HTMLImageElement | null;
    const openNotesBtn = document.getElementById('solari-open-notes-btn');
    const mapLink = document.getElementById('solari-map-link') as HTMLAnchorElement | null;
    const arcCodeEnd = document.getElementById('solari-arc-end-code');
    const arcPath = document.getElementById('solari-arc-path') as SVGPathElement | null;
    const statusLive = document.getElementById('solari-live-status');
    const autoplayBtn = document.getElementById(
      'board-autoplay-toggle'
    ) as HTMLButtonElement | null;
    const gateButtons = Array.from(
      document.querySelectorAll<HTMLButtonElement>('[data-departure-gate]')
    );

    let activeIndex = 0;
    let userPaused = prefersReducedMotion();
    let pointerPaused = false;
    let cycleTimer: number | null = null;

    const updateAutoplayButton = () => {
      if (!autoplayBtn) return;
      if (userPaused) {
        autoplayBtn.textContent = 'Play';
        autoplayBtn.setAttribute('aria-label', 'Resume departure board rotation');
      } else {
        autoplayBtn.textContent = 'Pause';
        autoplayBtn.setAttribute('aria-label', 'Pause departure board rotation');
      }
    };

    const applyStop = (index: number, immediate: boolean, announce = false) => {
      activeIndex = ((index % stops.length) + stops.length) % stops.length;
      const stop = stops[activeIndex];
      if (!stop) return;

      renderSplitFlapWord(codeContainer, stop.iata, 3, immediate);
      renderSplitFlapWord(cityContainer, stop.city, 11, immediate);

      if (distEl) {
        distEl.textContent = `${stop.distanceKm.toLocaleString('en-US')} KM`;
      }
      if (dateEl) {
        dateEl.textContent = stop.dateLabel;
      }
      if (eventEl) {
        eventEl.textContent = `${stop.event} · ${stop.country}`;
      }
      if (talkEl) {
        talkEl.textContent = stop.talk;
      }
      if (thumbImg) {
        thumbImg.src = stop.photoSrc;
        thumbImg.alt = stop.photoAlt;
      }
      if (openNotesBtn) {
        openNotesBtn.dataset.eventId = stop.eventId;
        openNotesBtn.setAttribute('aria-label', `Open talk notes for ${stop.event}`);
      }
      if (mapLink) {
        mapLink.href = withBase(`map/#${encodeURIComponent(stop.cityId)}`);
      }
      if (arcCodeEnd) {
        arcCodeEnd.textContent = stop.iata;
      }
      if (arcPath) {
        // Modulate flight arc peak slightly by real great-circle distance
        const peakY = Math.max(6, 32 - Math.min(24, Math.round(stop.distanceKm / 180)));
        arcPath.setAttribute('d', `M 28 40 Q 140 ${peakY} 252 40`);
        arcPath.classList.remove('is-retracing');
        if (!immediate && !prefersReducedMotion()) {
          void arcPath.getBoundingClientRect();
          arcPath.classList.add('is-retracing');
        }
      }

      gateButtons.forEach((btn, idx) => {
        const isSelected = idx === activeIndex;
        btn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
      });

      if (announce && statusLive) {
        statusLive.textContent = `Showing Istanbul to ${stop.city}, ${stop.country}: ${stop.event}`;
      }
    };

    const scheduleNext = () => {
      if (cycleTimer !== null) {
        window.clearTimeout(cycleTimer);
        cycleTimer = null;
      }
      if (userPaused || pointerPaused || document.hidden) return;
      cycleTimer = window.setTimeout(() => {
        applyStop(activeIndex + 1, false, false);
        scheduleNext();
      }, 5200);
    };

    gateButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.departureGate ?? '0');
        applyStop(idx, false, true);
        scheduleNext();
      });
    });

    if (autoplayBtn) {
      autoplayBtn.addEventListener('click', () => {
        userPaused = !userPaused;
        updateAutoplayButton();
        scheduleNext();
      });
    }

    board.addEventListener('mouseenter', () => {
      pointerPaused = true;
      scheduleNext();
    });
    board.addEventListener('mouseleave', () => {
      pointerPaused = false;
      scheduleNext();
    });
    board.addEventListener('focusin', () => {
      pointerPaused = true;
      scheduleNext();
    });
    board.addEventListener('focusout', (ev) => {
      if (!board.contains(ev.relatedTarget as Node | null)) {
        pointerPaused = false;
        scheduleNext();
      }
    });

    document.addEventListener('visibilitychange', scheduleNext);

    updateAutoplayButton();
    applyStop(0, true, false);
    scheduleNext();
  }

  // Interactive 3D Flippable Speaker Boarding Pass
  const passScene = document.getElementById('speaker-boarding-pass');
  const passInner = document.getElementById('boarding-pass-inner');
  const passFront = passScene?.querySelector<HTMLElement>('.boarding-pass-front') ?? null;
  const passBack = passScene?.querySelector<HTMLElement>('.boarding-pass-back') ?? null;
  const flipButtons = document.querySelectorAll<HTMLButtonElement>('[data-action="flip-boarding-pass"]');

  if (passScene && passInner) {
    let isFlipped = false;

    const setFlipped = (next: boolean) => {
      isFlipped = next;
      passScene.dataset.flipped = next ? 'true' : 'false';
      if (passFront) passFront.inert = next;
      if (passBack) passBack.inert = !next;
      flipButtons.forEach((btn) => {
        btn.setAttribute('aria-expanded', next ? 'true' : 'false');
      });
    };

    setFlipped(false);

    flipButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        setFlipped(!isFlipped);
      });
    });

    const canTilt =
      !prefersReducedMotion() &&
      window.matchMedia?.('(pointer: fine)').matches;

    if (canTilt) {
      passScene.addEventListener('pointermove', (ev) => {
        if (isFlipped) return;
        const rect = passScene.getBoundingClientRect();
        const px = (ev.clientX - rect.left) / rect.width;
        const py = (ev.clientY - rect.top) / rect.height;
        const tiltY = (px - 0.5) * 9;
        const tiltX = (0.5 - py) * 7;
        passScene.style.setProperty('--tilt-x', `${tiltX.toFixed(2)}deg`);
        passScene.style.setProperty('--tilt-y', `${tiltY.toFixed(2)}deg`);
        passScene.style.setProperty('--sheen-x', `${(px * 100).toFixed(1)}%`);
        passScene.style.setProperty('--sheen-y', `${(py * 100).toFixed(1)}%`);
      });

      passScene.addEventListener('pointerleave', () => {
        passScene.style.setProperty('--tilt-x', '0deg');
        passScene.style.setProperty('--tilt-y', '0deg');
      });
    }
  }
}
