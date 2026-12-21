import {
  formatSessionTypeLabel,
  type EnrichedSpeakingEvent,
  type SpeakingAtlasData,
  type TopicCategoryId,
} from '../utils/atlasClient';
import { trackUmamiEvent } from '../utils/analytics';
import { formatCoordinates, formatSignalDate, withBase } from '../utils/paths';
import { initCopyButtons } from './copyButton';

type HomeNavLinkId = 'home' | 'talks' | 'about';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export class HomePageController {
  private atlas: SpeakingAtlasData;

  private activeYear = 'all';
  private activeTopic: TopicCategoryId | 'all' = 'all';

  // Archive modal filter state
  private archiveQuery = '';
  private archiveCluster = 'all';
  private archiveType = 'all';
  private archiveYear = 'all';
  private archiveCity = 'all';
  private syncMomentsAutoplay: () => void = () => {};
  private holdMomentsAutoplayBriefly: () => void = () => {};

  constructor(atlas: SpeakingAtlasData) {
    this.atlas = atlas;
    initCopyButtons();
    this.bindEvents();
    this.syncBodyAttributes();
    this.updateTimelineScrollButtons();
    this.initMomentsCarousel();
    this.applyHashRoute(window.location.hash);
  }

  private syncBodyAttributes(): void {
    document.body.dataset.year = this.activeYear;
    document.body.dataset.topic = this.activeTopic;
  }

  private setActiveNavLink(navId: HomeNavLinkId): void {
    document.querySelectorAll<HTMLElement>('[data-nav-link]').forEach((btn) => {
      const isMatch = btn.dataset.navLink === navId;
      if (isMatch) {
        btn.setAttribute('aria-current', 'page');
        btn.classList.add('text-[#1D4ED8]', 'font-semibold', 'border-[#1D4ED8]');
        btn.classList.remove('text-[#57544D]', 'border-transparent');
      } else {
        btn.removeAttribute('aria-current');
        btn.classList.remove('text-[#1D4ED8]', 'font-semibold', 'border-[#1D4ED8]');
        btn.classList.add('text-[#57544D]', 'border-transparent');
      }
    });
  }

  private isDialogOpen(id: string): boolean {
    const dialog = document.getElementById(id) as HTMLDialogElement | null;
    if (!dialog) return false;
    return Boolean(dialog.open) || dialog.getAttribute('aria-hidden') === 'false';
  }

  private openDialogElement(
    dialog: HTMLDialogElement | null,
    useFlexLayout = false
  ): void {
    if (!dialog) return;
    if (useFlexLayout) {
      dialog.classList.add('flex');
    }
    dialog.setAttribute('aria-hidden', 'false');
    if (!dialog.open) {
      if (typeof dialog.showModal === 'function') {
        dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }
    }
    this.syncMomentsAutoplay();
  }

  private closeDialogElement(dialog: HTMLDialogElement | null): void {
    if (!dialog) return;
    dialog.classList.remove('flex');
    dialog.setAttribute('aria-hidden', 'true');
    if (dialog.open) {
      if (typeof dialog.close === 'function') {
        dialog.close();
      } else {
        dialog.removeAttribute('open');
      }
    }
    this.holdMomentsAutoplayBriefly();
  }

  private setUrlHash(hashValue: string | null): void {
    if (typeof window === 'undefined' || !window.history?.replaceState) return;
    const baseUrl = `${window.location.pathname}${window.location.search}`;
    const targetUrl = hashValue ? `${baseUrl}#${encodeURIComponent(hashValue)}` : baseUrl;
    if (`${window.location.pathname}${window.location.search}${window.location.hash}` !== targetUrl) {
      window.history.replaceState(null, '', targetUrl);
    }
  }

  public applyHashRoute(rawHash: string): void {
    const cleaned = decodeURIComponent(rawHash.replace(/^#/, '').trim());
    if (!cleaned || cleaned === 'main-content' || cleaned === 'top') return;

    if (cleaned === 'talks' || cleaned === 'archive') {
      this.openArchive();
      return;
    }

    if (cleaned === 'about') {
      this.openAboutModal();
      return;
    }

    const matchedEvent = this.atlas.events.find((e) => e.id === cleaned);
    if (matchedEvent) {
      this.openEventDrawer(matchedEvent.id);
      return;
    }

    // Preserve legacy city deep-links (/#istanbul-tr -> /map/#istanbul-tr)
    const matchedCity = this.atlas.cities.find((c) => c.id === cleaned);
    if (matchedCity) {
      window.location.replace(withBase(`map/#${encodeURIComponent(matchedCity.id)}`));
    }
  }

  public selectYear(year: string): void {
    this.activeYear = year;
    document.querySelectorAll<HTMLButtonElement>('[data-action="select-year"]').forEach((btn) => {
      const isSelected = btn.dataset.year === year;
      btn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
    });
    this.filterTimelineStrip();
    this.syncBodyAttributes();
  }

  public selectTopic(topic: TopicCategoryId | 'all'): void {
    const nextTopic =
      this.activeTopic === topic && topic !== 'all' ? 'all' : topic;
    this.activeTopic = nextTopic;

    document.querySelectorAll<HTMLElement>('[data-action="select-topic"]').forEach((btn) => {
      const isSelected = btn.dataset.topic === nextTopic && nextTopic !== 'all';
      if (btn.dataset.topic !== 'all') {
        btn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
      }
    });

    const activeTopicPill = document.getElementById('active-topic-filter-pill');
    const activeTopicLabel = document.getElementById('active-topic-filter-label');
    if (activeTopicPill && activeTopicLabel) {
      if (nextTopic === 'all') {
        activeTopicPill.classList.add('hidden');
        activeTopicPill.classList.remove('inline-flex');
      } else {
        const topicMeta = this.atlas.topics.find((t) => t.id === nextTopic);
        activeTopicLabel.textContent = `Topic: ${topicMeta ? topicMeta.shortLabel : nextTopic}`;
        activeTopicPill.classList.remove('hidden');
        activeTopicPill.classList.add('inline-flex');
      }
    }

    this.filterTimelineStrip();
    this.syncBodyAttributes();
  }

  private filterTimelineStrip(): void {
    let visibleStripCount = 0;
    const track = document.getElementById('timeline-cards-track');
    const rawLimit = track?.dataset.homeLimit ? Number(track.dataset.homeLimit) : 0;
    const enforceRecentCap =
      rawLimit > 0 && this.activeYear === 'all' && this.activeTopic === 'all';
    const cards = document.querySelectorAll<HTMLElement>('[data-timeline-card]');
    cards.forEach((card, index) => {
      const cardYear = card.dataset.year ?? '';
      const cardTopics = (card.dataset.topics ?? '').split(',');
      const yearMatch = this.activeYear === 'all' || cardYear === this.activeYear;
      const topicMatch =
        this.activeTopic === 'all' || cardTopics.includes(this.activeTopic);
      const capMatch = !enforceRecentCap || index < rawLimit;

      if (yearMatch && topicMatch && capMatch) {
        card.classList.remove('hidden');
        visibleStripCount += 1;
      } else {
        card.classList.add('hidden');
      }
    });

    const countNoteEl = document.getElementById('home-talks-count-note');
    if (countNoteEl) {
      if (enforceRecentCap) {
        countNoteEl.textContent = `Showing ${visibleStripCount} most recent of ${this.atlas.events.length} sessions`;
      } else if (this.activeYear !== 'all') {
        countNoteEl.textContent = `Showing ${visibleStripCount} sessions in ${this.activeYear}`;
      } else {
        countNoteEl.textContent = `Showing ${visibleStripCount} of ${this.atlas.events.length} sessions`;
      }
    }

    const stripEmptyEl = document.getElementById('timeline-strip-empty-state');
    if (stripEmptyEl) {
      if (visibleStripCount === 0) {
        stripEmptyEl.classList.remove('hidden');
        stripEmptyEl.classList.add('flex');
      } else {
        stripEmptyEl.classList.add('hidden');
        stripEmptyEl.classList.remove('flex');
      }
    }

    if (track) {
      track.scrollLeft = 0;
    }
    this.updateTimelineScrollButtons();
  }

  private initMomentsCarousel(): void {
    const section = document.getElementById('home-photos-section');
    const track = document.getElementById('moments-carousel-track');
    const reel = document.getElementById('moments-carousel-reel');
    const autoplayBtn = document.getElementById(
      'moments-autoplay-toggle'
    ) as HTMLButtonElement | null;
    const prevBtn = document.getElementById('moments-scroll-prev');
    const nextBtn = document.getElementById('moments-scroll-next');
    const statusEl = document.getElementById('moments-carousel-status');
    const slides = Array.from(
      document.querySelectorAll<HTMLElement>('[data-moment-slide]')
    );
    const markers = Array.from(
      document.querySelectorAll<HTMLButtonElement>('[data-moment-marker]')
    );
    const markersNav = document.getElementById('moments-carousel-markers');
    if (!track || slides.length === 0) return;

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const prefersReducedMotion = () => motionQuery.matches;

    let activeIndex = 0;
    let settledIndex = 0;
    let pendingTargetIndex: number | null = null;
    let pendingTargetLeft: number | null = null;
    let hasInteracted = false;
    let scrollRafId: number | null = null;
    let settleTimerId: number | null = null;

    // Gentle continuous auto-scroll state (WCAG 2.2.2 Pause/Stop/Hide compliant)
    const AUTO_SPEED_PX_PER_SEC = 22;
    const END_PAUSE_MS = 1600;
    const RAMP_SEC = 0.9;
    const INTERACTION_HOLD_MS = 3500;

    let userPaused = prefersReducedMotion();
    let isHovered = false;
    let hasFocusWithin = false;
    let isInViewport = !('IntersectionObserver' in window);
    let interactionHoldUntil = 0;
    let autoRafId: number | null = null;
    let resumeTimerId: number | null = null;
    let lastFrameTime = 0;
    let autoDirection: 1 | -1 = 1;
    let endPauseUntil = 0;
    let rampElapsedSec = 0;
    let virtualScrollLeft = track.scrollLeft;

    const syncAutoplayToggleUI = (): void => {
      if (!autoplayBtn) return;
      if (userPaused) {
        autoplayBtn.textContent = 'Play';
        autoplayBtn.setAttribute('aria-label', 'Resume automatic scrolling');
      } else {
        autoplayBtn.textContent = 'Pause';
        autoplayBtn.setAttribute('aria-label', 'Pause automatic scrolling');
      }
    };

    const stopAutoScrollVisuals = (): void => {
      if (autoRafId !== null) {
        window.cancelAnimationFrame(autoRafId);
        autoRafId = null;
      }
      delete track.dataset.autoScrolling;
      if (reel) {
        reel.style.transform = '';
      }
      lastFrameTime = 0;
      rampElapsedSec = 0;
    };

    const hasBlockingDialogOpen = (): boolean =>
      this.isDialogOpen('signal-drawer') ||
      this.isDialogOpen('archive-matrix-modal') ||
      this.isDialogOpen('about-modal');

    const shouldAutoRun = (): boolean => {
      if (userPaused || isHovered || hasFocusWithin || !isInViewport) return false;
      if (document.hidden || hasBlockingDialogOpen()) return false;
      if (pendingTargetIndex !== null) return false;
      if (performance.now() < interactionHoldUntil) return false;
      if (track.scrollWidth - track.clientWidth <= 4) return false;
      return true;
    };

    const tickAuto = (now: number): void => {
      autoRafId = null;
      if (!shouldAutoRun()) {
        stopAutoScrollVisuals();
        return;
      }

      const maxScrollLeft = Math.max(0, track.scrollWidth - track.clientWidth);
      if (lastFrameTime === 0) {
        lastFrameTime = now;
        autoRafId = window.requestAnimationFrame(tickAuto);
        return;
      }

      const dtSec = Math.min(0.05, Math.max(0, (now - lastFrameTime) / 1000));
      lastFrameTime = now;

      if (now < endPauseUntil) {
        if (reel) reel.style.transform = '';
        autoRafId = window.requestAnimationFrame(tickAuto);
        return;
      }

      rampElapsedSec = Math.min(RAMP_SEC, rampElapsedSec + dtSec);
      const rampFactor = 0.5 - 0.5 * Math.cos((Math.PI * rampElapsedSec) / RAMP_SEC);
      const distToEnd =
        autoDirection === 1 ? maxScrollLeft - virtualScrollLeft : virtualScrollLeft;
      const decelFactor = distToEnd < 40 ? Math.max(0.22, distToEnd / 40) : 1;

      const stepPx =
        AUTO_SPEED_PX_PER_SEC * rampFactor * decelFactor * dtSec * autoDirection;
      virtualScrollLeft = Math.max(
        0,
        Math.min(maxScrollLeft, virtualScrollLeft + stepPx)
      );

      track.scrollLeft = Math.round(virtualScrollLeft);
      if (reel) {
        const subPixelOffset = track.scrollLeft - virtualScrollLeft;
        reel.style.transform =
          Math.abs(subPixelOffset) > 0.005
            ? `translate3d(${subPixelOffset.toFixed(3)}px, 0, 0)`
            : '';
      }

      if (autoDirection === 1 && virtualScrollLeft >= maxScrollLeft - 0.25) {
        virtualScrollLeft = maxScrollLeft;
        track.scrollLeft = maxScrollLeft;
        if (reel) reel.style.transform = '';
        autoDirection = -1;
        endPauseUntil = now + END_PAUSE_MS;
        rampElapsedSec = 0;
      } else if (autoDirection === -1 && virtualScrollLeft <= 0.25) {
        virtualScrollLeft = 0;
        track.scrollLeft = 0;
        if (reel) reel.style.transform = '';
        autoDirection = 1;
        endPauseUntil = now + END_PAUSE_MS;
        rampElapsedSec = 0;
      }

      autoRafId = window.requestAnimationFrame(tickAuto);
    };

    const ensureAutoLoop = (): void => {
      if (resumeTimerId !== null) {
        window.clearTimeout(resumeTimerId);
        resumeTimerId = null;
      }

      if (!shouldAutoRun()) {
        stopAutoScrollVisuals();
        const remainingHold = interactionHoldUntil - performance.now();
        if (
          remainingHold > 0 &&
          !userPaused &&
          !isHovered &&
          !hasFocusWithin &&
          isInViewport &&
          !document.hidden &&
          !hasBlockingDialogOpen()
        ) {
          resumeTimerId = window.setTimeout(() => {
            resumeTimerId = null;
            ensureAutoLoop();
          }, remainingHold + 16);
        }
        return;
      }

      if (autoRafId === null) {
        virtualScrollLeft = track.scrollLeft;
        track.dataset.autoScrolling = 'true';
        lastFrameTime = 0;
        rampElapsedSec = 0;
        autoRafId = window.requestAnimationFrame(tickAuto);
      }
    };

    const holdAutoplayAfterInteraction = (): void => {
      stopAutoScrollVisuals();
      interactionHoldUntil = performance.now() + INTERACTION_HOLD_MS;
      ensureAutoLoop();
    };

    this.syncMomentsAutoplay = ensureAutoLoop;
    this.holdMomentsAutoplayBriefly = () => {
      stopAutoScrollVisuals();
      interactionHoldUntil = Math.max(interactionHoldUntil, performance.now() + 1500);
      ensureAutoLoop();
    };

    const getScrollPaddingInline = (): number => {
      const val = parseFloat(getComputedStyle(track).scrollPaddingInlineStart || '0');
      return Number.isFinite(val) ? val : 0;
    };

    const getSlideScrollLeft = (index: number): number => {
      const clamped = Math.max(0, Math.min(slides.length - 1, index));
      const slide = slides[clamped];
      const maxScrollLeft = Math.max(0, track.scrollWidth - track.clientWidth);
      const pad = getScrollPaddingInline();
      const rawLeft = Math.max(0, slide.offsetLeft - pad);
      return Math.min(maxScrollLeft, rawLeft);
    };

    const getNearestSlideIndex = (): number => {
      const maxScrollLeft = Math.max(0, track.scrollWidth - track.clientWidth);
      if (maxScrollLeft > 4 && track.scrollLeft >= maxScrollLeft - 4) {
        return slides.length - 1;
      }
      const pad = getScrollPaddingInline();
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < slides.length; i++) {
        const target = Math.max(0, slides[i].offsetLeft - pad);
        const dist = Math.abs(track.scrollLeft - target);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = i;
        }
      }
      return bestIdx;
    };

    const syncButtonsAndMarkers = (markerIndex: number): void => {
      const maxScrollLeft = Math.max(0, track.scrollWidth - track.clientWidth);
      const atStart = track.scrollLeft <= 4;
      const atEnd = maxScrollLeft <= 4 || track.scrollLeft >= maxScrollLeft - 4;

      prevBtn?.setAttribute('aria-disabled', atStart ? 'true' : 'false');
      nextBtn?.setAttribute('aria-disabled', atEnd ? 'true' : 'false');

      if (markerIndex !== activeIndex || !markers[markerIndex]?.hasAttribute('aria-current')) {
        activeIndex = markerIndex;
        markers.forEach((btn, idx) => {
          if (idx === markerIndex) {
            btn.setAttribute('aria-current', 'true');
          } else {
            btn.removeAttribute('aria-current');
          }
        });
      }
    };

    const handleScrollSettled = (): void => {
      if (track.dataset.autoScrolling === 'true') {
        return;
      }

      // Ignore settles that occur at the pre-scroll origin while a scripted scroll is queued
      if (
        pendingTargetLeft !== null &&
        Math.abs(track.scrollLeft - pendingTargetLeft) > 8
      ) {
        return;
      }

      const resolvedIndex =
        pendingTargetIndex !== null ? pendingTargetIndex : getNearestSlideIndex();
      pendingTargetIndex = null;
      pendingTargetLeft = null;

      syncButtonsAndMarkers(resolvedIndex);

      if (hasInteracted && resolvedIndex !== settledIndex && statusEl) {
        settledIndex = resolvedIndex;
        const caption = slides[resolvedIndex]?.dataset.slideCaption ?? '';
        statusEl.textContent = `Slide ${resolvedIndex + 1} of ${slides.length}${caption ? `: ${caption}` : ''}`;
      } else {
        settledIndex = resolvedIndex;
      }

      ensureAutoLoop();
    };

    const scrollToSlide = (targetIndex: number): void => {
      const clamped = Math.max(0, Math.min(slides.length - 1, targetIndex));
      holdAutoplayAfterInteraction();
      const targetLeft = getSlideScrollLeft(clamped);
      hasInteracted = true;
      pendingTargetIndex = clamped;
      pendingTargetLeft = targetLeft;
      syncButtonsAndMarkers(clamped);

      if (Math.abs(track.scrollLeft - targetLeft) <= 2) {
        handleScrollSettled();
        return;
      }

      track.scrollTo({
        left: targetLeft,
        behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      });

      if (prefersReducedMotion()) {
        handleScrollSettled();
      }
    };

    const stepCarousel = (direction: -1 | 1): void => {
      const currentLeft =
        pendingTargetLeft !== null ? pendingTargetLeft : track.scrollLeft;
      if (direction === 1) {
        let nextIdx = slides.length - 1;
        for (let i = 0; i < slides.length; i++) {
          if (getSlideScrollLeft(i) > currentLeft + 8) {
            nextIdx = i;
            break;
          }
        }
        scrollToSlide(nextIdx);
      } else {
        let prevIdx = 0;
        for (let i = slides.length - 1; i >= 0; i--) {
          if (getSlideScrollLeft(i) < currentLeft - 8) {
            prevIdx = i;
            break;
          }
        }
        scrollToSlide(prevIdx);
      }
    };

    autoplayBtn?.addEventListener('click', () => {
      userPaused = !userPaused;
      interactionHoldUntil = 0;
      endPauseUntil = 0;
      syncAutoplayToggleUI();
      ensureAutoLoop();
    });

    prevBtn?.addEventListener('click', () => {
      if (prevBtn.getAttribute('aria-disabled') === 'true') return;
      stepCarousel(-1);
    });

    nextBtn?.addEventListener('click', () => {
      if (nextBtn.getAttribute('aria-disabled') === 'true') return;
      stepCarousel(1);
    });

    markers.forEach((marker, idx) => {
      marker.addEventListener('click', () => {
        scrollToSlide(idx);
      });
    });

    const onManualScrollInput = (): void => {
      hasInteracted = true;
      holdAutoplayAfterInteraction();
    };
    track.addEventListener('pointerdown', onManualScrollInput, { passive: true });
    track.addEventListener('wheel', onManualScrollInput, { passive: true });
    track.addEventListener('keydown', onManualScrollInput);

    // Pause cleanly while hovering or focusing slides/markers (without blocking the Play/Pause button)
    const interactiveRegions = [track, markersNav].filter(
      (el): el is HTMLElement => Boolean(el)
    );
    const updateHoverState = (hovered: boolean): void => {
      isHovered = hovered;
      ensureAutoLoop();
    };
    const updateFocusWithinState = (): void => {
      const active = document.activeElement;
      hasFocusWithin = interactiveRegions.some((el) => Boolean(active && el.contains(active)));
      ensureAutoLoop();
    };
    for (const region of interactiveRegions) {
      region.addEventListener('mouseenter', () => updateHoverState(true));
      region.addEventListener('mouseleave', () => updateHoverState(false));
      region.addEventListener('focusin', updateFocusWithinState);
      region.addEventListener('focusout', () => {
        window.requestAnimationFrame(updateFocusWithinState);
      });
    }

    document.addEventListener('visibilitychange', () => {
      ensureAutoLoop();
    });

    motionQuery.addEventListener('change', () => {
      if (prefersReducedMotion()) {
        userPaused = true;
        syncAutoplayToggleUI();
      }
      ensureAutoLoop();
    });

    if ('IntersectionObserver' in window && section) {
      const sectionObserver = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            isInViewport = entry.isIntersecting;
            ensureAutoLoop();
          }
        },
        { threshold: 0.1 }
      );
      sectionObserver.observe(section);
    }

    const supportsScrollEnd = 'onscrollend' in window;
    track.addEventListener(
      'scroll',
      () => {
        if (pendingTargetIndex === null) {
          if (scrollRafId === null) {
            scrollRafId = window.requestAnimationFrame(() => {
              scrollRafId = null;
              syncButtonsAndMarkers(getNearestSlideIndex());
            });
          }
        }

        if (!supportsScrollEnd) {
          if (settleTimerId !== null) window.clearTimeout(settleTimerId);
          settleTimerId = window.setTimeout(() => {
            settleTimerId = null;
            handleScrollSettled();
          }, 140);
        }
      },
      { passive: true }
    );

    if (supportsScrollEnd) {
      track.addEventListener('scrollend', handleScrollSettled);
    }

    window.addEventListener(
      'resize',
      () => {
        syncButtonsAndMarkers(getNearestSlideIndex());
        ensureAutoLoop();
      },
      { passive: true }
    );

    // Edge-fade fallback where CSS scroll-driven animations are unsupported
    if (
      typeof CSS !== 'undefined' &&
      !CSS.supports('animation-timeline', 'scroll()') &&
      'IntersectionObserver' in window
    ) {
      const first = slides[0];
      const last = slides[slides.length - 1];
      const observer = new IntersectionObserver(
        (entries) => {
          for (const { target, intersectionRatio } of entries) {
            track.classList.toggle(
              target === first ? 'more-start' : 'more-end',
              intersectionRatio < 1
            );
          }
        },
        { root: track, threshold: 1, rootMargin: '1px' }
      );
      observer.observe(first);
      observer.observe(last);
    }

    syncAutoplayToggleUI();
    syncButtonsAndMarkers(0);
    ensureAutoLoop();
  }

  private updateTimelineScrollButtons(): void {
    const track = document.getElementById('timeline-cards-track');
    const prevBtn = document.getElementById('timeline-scroll-prev');
    const nextBtn = document.getElementById('timeline-scroll-next');
    if (!track) return;

    const maxScrollLeft = Math.max(0, track.scrollWidth - track.clientWidth);
    const atStart = track.scrollLeft <= 4;
    const atEnd = track.scrollLeft >= maxScrollLeft - 4;

    prevBtn?.setAttribute('aria-disabled', atStart ? 'true' : 'false');
    nextBtn?.setAttribute('aria-disabled', atEnd ? 'true' : 'false');
  }

  public openEventDrawer(eventId: string, source?: string): void {
    const ev = this.atlas.events.find((e) => e.id === eventId);
    if (!ev) return;

    this.closeArchiveInternal();
    this.closeAboutModalInternal();
    this.populateEventDrawerDOM(ev);

    const drawer = document.getElementById('signal-drawer') as HTMLDialogElement | null;
    this.openDialogElement(drawer, false);
    this.setUrlHash(ev.id);

    if (source) {
      trackUmamiEvent('Talk: Open Details', {
        talk: ev.id,
        city: ev.cityName,
        source,
      });
    }
  }

  private populateEventDrawerDOM(ev: EnrichedSpeakingEvent): void {
    const typeEl = document.getElementById('drawer-type');
    const dateEl = document.getElementById('drawer-date');
    const locEl = document.getElementById('drawer-location');
    const coordsEl = document.getElementById('drawer-coords');
    const eventEl = document.getElementById('drawer-event');
    const titleEl = document.getElementById('signal-drawer-title');
    const clustersEl = document.getElementById('drawer-clusters');
    const summaryEl = document.getElementById('drawer-summary');
    const linksEl = document.getElementById('drawer-links');
    const photosWrapper = document.getElementById('drawer-photos-wrapper');
    const photosGrid = document.getElementById('drawer-photos-grid');
    const inspectCityBtn = document.getElementById(
      'drawer-inspect-city-btn'
    ) as HTMLAnchorElement | null;
    const connectedEl = document.getElementById('drawer-connected');

    if (typeEl) typeEl.textContent = formatSessionTypeLabel(ev.sessionType, 'full');
    if (dateEl) dateEl.textContent = formatSignalDate(ev.date);
    if (locEl) locEl.textContent = `${ev.flag} ${ev.city}`;
    if (coordsEl) {
      coordsEl.textContent =
        ev.lat !== null && ev.lon !== null
          ? formatCoordinates(ev.lat, ev.lon, 4)
          : 'Online';
    }
    if (eventEl) eventEl.textContent = ev.event;
    if (titleEl) titleEl.textContent = ev.talk;
    if (summaryEl) summaryEl.textContent = ev.description;

    if (clustersEl) {
      clustersEl.innerHTML = ev.topics
        .map(
          (t) =>
            `<span class="rounded px-2.5 py-1 text-xs bg-[#F3F1EB] text-[#4B4943] border border-[#E6E3DC]">${escapeHtml(t)}</span>`
        )
        .join('');
    }

    if (photosWrapper && photosGrid) {
      if (ev.photos && ev.photos.length > 0) {
        photosWrapper.classList.remove('hidden');
        if (ev.photos.length === 1) {
          photosGrid.className = 'grid grid-cols-1 gap-2.5';
          photosGrid.innerHTML = `<img src="${escapeHtml(withBase(ev.photos[0]))}" alt="${escapeHtml(ev.event)}" loading="lazy" decoding="async" class="w-full max-h-[380px] rounded-lg border border-[#E6E3DC] bg-[#F3F1EB] object-cover object-top"/>`;
        } else {
          photosGrid.className = 'grid grid-cols-2 gap-2.5';
          photosGrid.innerHTML = ev.photos
            .map((p, idx) => {
              const spanClass =
                ev.photos.length % 2 === 1 && idx === 0
                  ? 'col-span-2 aspect-[4/3]'
                  : 'aspect-square';
              return `<img src="${escapeHtml(withBase(p))}" alt="${escapeHtml(ev.event)} photo ${idx + 1}" loading="lazy" decoding="async" class="w-full ${spanClass} rounded-lg border border-[#E6E3DC] bg-[#F3F1EB] object-cover object-top"/>`;
            })
            .join('');
        }
      } else {
        photosWrapper.classList.add('hidden');
        photosGrid.innerHTML = '';
      }
    }

    if (linksEl) {
      const linkItems: string[] = [];
      const safeEventId = escapeHtml(ev.id);
      if (ev.eventUrl) {
        linkItems.push(
          `<a href="${escapeHtml(ev.eventUrl)}" target="_blank" rel="noopener noreferrer" data-umami-event="Talk: External Link" data-umami-event-kind="event" data-umami-event-talk="${safeEventId}" class="inline-flex items-center gap-1.5 rounded-md bg-[#161614] hover:bg-[#1D4ED8] px-3.5 py-2 text-xs font-semibold text-white transition-colors">Event page</a>`
        );
      }
      if (ev.slidesUrl) {
        linkItems.push(
          `<a href="${escapeHtml(ev.slidesUrl)}" target="_blank" rel="noopener noreferrer" data-umami-event="Talk: External Link" data-umami-event-kind="slides" data-umami-event-talk="${safeEventId}" class="inline-flex items-center gap-1.5 rounded-md bg-white hover:bg-[#F3F1EB] border border-[#D5D1C8] px-3.5 py-2 text-xs font-medium text-[#161614] transition-colors">Slides</a>`
        );
      }
      if (ev.recordingUrl) {
        linkItems.push(
          `<a href="${escapeHtml(ev.recordingUrl)}" target="_blank" rel="noopener noreferrer" data-umami-event="Talk: External Link" data-umami-event-kind="recording" data-umami-event-talk="${safeEventId}" class="inline-flex items-center gap-1.5 rounded-md bg-white hover:bg-[#F3F1EB] border border-[#D5D1C8] px-3.5 py-2 text-xs font-medium text-[#161614] transition-colors">Recording</a>`
        );
      }
      if (ev.linkedinUrl) {
        linkItems.push(
          `<a href="${escapeHtml(ev.linkedinUrl)}" target="_blank" rel="noopener noreferrer" data-umami-event="Talk: External Link" data-umami-event-kind="linkedin" data-umami-event-talk="${safeEventId}" class="inline-flex items-center gap-1.5 rounded-md bg-white hover:bg-[#F3F1EB] border border-[#D5D1C8] px-3.5 py-2 text-xs font-medium text-[#161614] transition-colors">LinkedIn post</a>`
        );
      }
      linksEl.innerHTML = linkItems.join('');
    }

    if (inspectCityBtn) {
      if (ev.locationId) {
        inspectCityBtn.classList.remove('hidden');
        inspectCityBtn.href = withBase(`map/#${encodeURIComponent(ev.locationId)}`);
        inspectCityBtn.textContent = `Show ${ev.cityName} on 3D map`;
      } else {
        inspectCityBtn.classList.add('hidden');
      }
    }

    if (connectedEl) {
      const related = this.atlas.events
        .filter(
          (other) =>
            other.id !== ev.id &&
            ((ev.locationId && other.locationId === ev.locationId) ||
              other.regionId === ev.regionId)
        )
        .slice(0, 4);

      connectedEl.innerHTML = related
        .map(
          (item) => `
          <button
            type="button"
            data-connected-event="${escapeHtml(item.id)}"
            class="flex items-center justify-between gap-3 rounded-lg p-3 bg-white hover:bg-[#F3F1EB] border border-[#E6E3DC] hover:border-[#BFDBFE] text-left transition-colors cursor-pointer"
          >
            <div class="min-w-0">
              <div class="font-mono text-[0.6875rem] text-[#6E6B63]">${escapeHtml(formatSignalDate(item.date))} · ${escapeHtml(item.city)}</div>
              <div class="text-xs font-semibold text-[#161614] truncate mt-0.5">${escapeHtml(item.talk)}</div>
              <div class="text-xs text-[#6E6B63] truncate">${escapeHtml(item.event)}</div>
            </div>
            <span class="text-[#6E6B63] text-xs shrink-0" aria-hidden="true">→</span>
          </button>
        `
        )
        .join('');

      connectedEl
        .querySelectorAll<HTMLButtonElement>('[data-connected-event]')
        .forEach((btn) => {
          btn.addEventListener('click', () => {
            const targetId = btn.dataset.connectedEvent;
            if (targetId) this.openEventDrawer(targetId, 'related');
          });
        });
    }
  }

  private closeEventDrawerInternal(): void {
    const drawer = document.getElementById('signal-drawer') as HTMLDialogElement | null;
    this.closeDialogElement(drawer);
  }

  public closeEventDrawer(): void {
    this.closeEventDrawerInternal();
    this.setUrlHash(null);
  }

  public openArchive(options?: { cityId?: string; topicId?: string; source?: string }): void {
    this.closeEventDrawerInternal();
    this.closeAboutModalInternal();

    this.archiveQuery = '';
    const searchInput = document.getElementById(
      'archive-search-input'
    ) as HTMLInputElement | null;
    if (searchInput) searchInput.value = '';

    this.archiveType = 'all';
    const typeSelect = document.getElementById(
      'archive-type-select'
    ) as HTMLSelectElement | null;
    if (typeSelect) typeSelect.value = 'all';
    this.syncArchiveTypeButtons('all');

    this.archiveYear = 'all';
    const yearSelect = document.getElementById(
      'archive-year-select'
    ) as HTMLSelectElement | null;
    if (yearSelect) yearSelect.value = 'all';

    this.archiveCity = options?.cityId ?? 'all';
    const citySelect = document.getElementById(
      'archive-city-select'
    ) as HTMLSelectElement | null;
    if (citySelect) citySelect.value = this.archiveCity;

    this.archiveCluster = options?.topicId ?? 'all';
    const clusterSelect = document.getElementById(
      'archive-cluster-select'
    ) as HTMLSelectElement | null;
    if (clusterSelect) clusterSelect.value = this.archiveCluster;

    this.filterArchiveMatrix();

    const modal = document.getElementById(
      'archive-matrix-modal'
    ) as HTMLDialogElement | null;
    this.openDialogElement(modal, true);
    this.setActiveNavLink('talks');
    this.setUrlHash('talks');

    if (options?.source) {
      trackUmamiEvent('Archive: Open', {
        source: options.source,
        page: 'home',
        ...(options.cityId ? { city: options.cityId } : {}),
      });
    }

    searchInput?.focus();
  }

  private closeArchiveInternal(): void {
    const modal = document.getElementById(
      'archive-matrix-modal'
    ) as HTMLDialogElement | null;
    this.closeDialogElement(modal);
  }

  private closeAboutModalInternal(): void {
    const modal = document.getElementById('about-modal') as HTMLDialogElement | null;
    this.closeDialogElement(modal);
  }

  private clearModalHashIfMatches(expectedHashes: string[]): void {
    if (typeof window === 'undefined') return;
    const currentHash = decodeURIComponent(window.location.hash.replace(/^#/, '').trim());
    if (expectedHashes.includes(currentHash)) {
      this.setUrlHash(null);
    }
  }

  public closeArchive(): void {
    this.closeArchiveInternal();
    this.setActiveNavLink('home');
    this.clearModalHashIfMatches(['talks', 'archive']);
  }

  public openAboutModal(source?: string): void {
    this.closeEventDrawerInternal();
    this.closeArchiveInternal();
    const modal = document.getElementById('about-modal') as HTMLDialogElement | null;
    this.openDialogElement(modal, false);
    this.setActiveNavLink('about');
    this.setUrlHash('about');

    if (source) {
      trackUmamiEvent('About: Open', { source, page: 'home' });
    }
  }

  public closeAboutModal(): void {
    this.closeAboutModalInternal();
    this.setActiveNavLink('home');
    this.clearModalHashIfMatches(['about']);
  }

  private filterArchiveMatrix(): void {
    const rows = document.querySelectorAll<HTMLElement>('[data-archive-row]');
    const counterEl = document.getElementById('archive-result-counter');
    const emptyEl = document.getElementById('archive-empty-state');

    const q = this.archiveQuery.trim().toLowerCase();
    let visibleCount = 0;
    let visibleOnlineCount = 0;
    const visibleCities = new Set<string>();
    const visibleCountries = new Set<string>();

    rows.forEach((row) => {
      const searchBlob = (row.dataset.search ?? '').toLowerCase();
      const rowType = row.dataset.type ?? '';
      const rowClusters = (row.dataset.clusters ?? '').split(',');
      const rowYear = row.dataset.year ?? '';
      const rowCityId = row.dataset.cityId ?? '';
      const rowCountry = row.dataset.country ?? '';

      const matchesSearch = !q || searchBlob.includes(q);
      const matchesCluster =
        this.archiveCluster === 'all' || rowClusters.includes(this.archiveCluster);
      const matchesType =
        this.archiveType === 'all' ||
        rowType.toLowerCase() === this.archiveType.toLowerCase();
      const matchesYear =
        this.archiveYear === 'all' || rowYear === this.archiveYear;
      const matchesCity =
        this.archiveCity === 'all' || rowCityId === this.archiveCity;

      const isVisible =
        matchesSearch &&
        matchesCluster &&
        matchesType &&
        matchesYear &&
        matchesCity;

      if (isVisible) {
        row.classList.remove('hidden');
        visibleCount += 1;
        if (rowCityId === 'online') {
          visibleOnlineCount += 1;
        } else if (rowCityId) {
          visibleCities.add(rowCityId);
          if (rowCountry && rowCountry !== 'ONLINE') {
            visibleCountries.add(rowCountry);
          }
        }
      } else {
        row.classList.add('hidden');
      }
    });

    if (counterEl) {
      const cityLabel = visibleCities.size === 1 ? 'city' : 'cities';
      const countryLabel = visibleCountries.size === 1 ? 'country' : 'countries';
      const onlineSuffix =
        visibleOnlineCount > 0 ? ` + ${visibleOnlineCount} online` : '';
      counterEl.textContent = `Showing ${visibleCount} of ${this.atlas.events.length} talks (${visibleCities.size} ${cityLabel} across ${visibleCountries.size} ${countryLabel}${onlineSuffix})`;
    }

    if (emptyEl) {
      if (visibleCount === 0) {
        emptyEl.classList.remove('hidden');
      } else {
        emptyEl.classList.add('hidden');
      }
    }
  }

  private syncArchiveTypeButtons(selectedType: string): void {
    const buttons = document.querySelectorAll<HTMLButtonElement>('[data-archive-type]');
    buttons.forEach((btn) => {
      const isMatch = btn.dataset.archiveType === selectedType;
      btn.setAttribute('aria-pressed', isMatch ? 'true' : 'false');
    });
  }

  private bindAccessibleButtonRow(
    el: HTMLElement,
    onActivate: () => void
  ): void {
    el.addEventListener('click', onActivate);
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        onActivate();
      } else if (e.key === ' ' || e.key === 'Spacebar') {
        e.preventDefault();
      }
    });
    el.addEventListener('keyup', (e) => {
      if (e.key === ' ' || e.key === 'Spacebar') {
        e.preventDefault();
        onActivate();
      }
    });
  }

  private bindDialogLifecycle(dialogId: string, onNativeClose?: () => void): void {
    const dialog = document.getElementById(dialogId) as HTMLDialogElement | null;
    if (!dialog) return;

    dialog.addEventListener('close', () => {
      dialog.classList.remove('flex');
      dialog.setAttribute('aria-hidden', 'true');
      onNativeClose?.();
      this.syncMomentsAutoplay();
    });

    if (
      typeof HTMLDialogElement !== 'undefined' &&
      !('closedBy' in HTMLDialogElement.prototype)
    ) {
      dialog.addEventListener('click', (event) => {
        if (event.target !== dialog) return;
        const rect = dialog.getBoundingClientRect();
        const isDialogContent =
          rect.top <= event.clientY &&
          event.clientY <= rect.top + rect.height &&
          rect.left <= event.clientX &&
          event.clientX <= rect.left + rect.width;
        if (isDialogContent) return;
        dialog.close();
      });
    }
  }

  private isPlainLeftClick(event: Event): boolean {
    if (!(event instanceof MouseEvent)) return true;
    return (
      event.button === 0 &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.shiftKey &&
      !event.altKey
    );
  }

  private bindEvents(): void {
    this.bindDialogLifecycle('signal-drawer', () => {
      if (!this.isDialogOpen('archive-matrix-modal') && !this.isDialogOpen('about-modal')) {
        this.setUrlHash(null);
      }
    });
    this.bindDialogLifecycle('archive-matrix-modal', () => {
      if (!this.isDialogOpen('signal-drawer') && !this.isDialogOpen('about-modal')) {
        this.setActiveNavLink('home');
        this.clearModalHashIfMatches(['talks', 'archive']);
      }
    });
    this.bindDialogLifecycle('about-modal', () => {
      if (!this.isDialogOpen('signal-drawer') && !this.isDialogOpen('archive-matrix-modal')) {
        this.setActiveNavLink('home');
        this.clearModalHashIfMatches(['about']);
      }
    });

    document.querySelectorAll<HTMLElement>('[data-action="reset-home"]').forEach((el) => {
      el.addEventListener('click', (e) => {
        if (!this.isPlainLeftClick(e)) return;
        e.preventDefault();
        this.selectYear('all');
        this.selectTopic('all');
        this.setUrlHash(null);
        this.setActiveNavLink('home');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });

    // Year & Topic filters
    document.querySelectorAll<HTMLElement>('[data-action="select-year"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const yr = btn.dataset.year ?? 'all';
        this.selectYear(yr);
        trackUmamiEvent('Filter: Year', { year: yr, page: 'home' });
      });
    });

    document.querySelectorAll<HTMLElement>('[data-action="select-topic"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const topic = (btn.dataset.topic ?? 'all') as TopicCategoryId | 'all';
        this.selectTopic(topic);
      });
    });

    document
      .querySelectorAll<HTMLElement>('[data-action="clear-timeline-filters"]')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          this.selectYear('all');
          this.selectTopic('all');
        });
      });

    // City-scoped archive shortcut buttons on home cards
    document
      .querySelectorAll<HTMLElement>('[data-action="open-city-archive"]')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          const cityId = btn.dataset.cityId;
          this.openArchive({ ...(cityId ? { cityId } : {}), source: 'city-card' });
        });
      });

    // Timeline cards
    document
      .querySelectorAll<HTMLElement>('[data-timeline-card], [data-action="open-event"]')
      .forEach((card) => {
        if (card.tagName === 'BUTTON') {
          card.addEventListener('click', () => {
            const evId = card.dataset.eventId;
            if (evId) this.openEventDrawer(evId, 'timeline');
          });
        } else {
          this.bindAccessibleButtonRow(card, () => {
            const evId = card.dataset.eventId;
            if (evId) this.openEventDrawer(evId, 'timeline');
          });
        }
      });

    // Timeline horizontal scroll arrows
    const track = document.getElementById('timeline-cards-track');
    track?.addEventListener(
      'scroll',
      () => {
        this.updateTimelineScrollButtons();
      },
      { passive: true }
    );
    window.addEventListener(
      'resize',
      () => {
        this.updateTimelineScrollButtons();
      },
      { passive: true }
    );

    const prevScrollBtn = document.getElementById('timeline-scroll-prev');
    const nextScrollBtn = document.getElementById('timeline-scroll-next');
    prevScrollBtn?.addEventListener('click', () => {
      if (prevScrollBtn.getAttribute('aria-disabled') === 'true') return;
      track?.scrollBy({ left: -340, behavior: 'smooth' });
    });
    nextScrollBtn?.addEventListener('click', () => {
      if (nextScrollBtn.getAttribute('aria-disabled') === 'true') return;
      track?.scrollBy({ left: 340, behavior: 'smooth' });
    });

    // Archive Matrix open/close triggers
    document.querySelectorAll<HTMLElement>('[data-action="open-archive"]').forEach((el) => {
      el.addEventListener('click', (e) => {
        if (!this.isPlainLeftClick(e)) return;
        e.preventDefault();
        const topicId = el.dataset.topicId;
        this.openArchive({ ...(topicId ? { topicId } : {}), source: 'trigger' });
      });
    });
    document.querySelectorAll<HTMLElement>('[data-action="close-archive"]').forEach((el) => {
      el.addEventListener('click', () => this.closeArchive());
    });

    // Drawer & About modal triggers
    document.querySelectorAll<HTMLElement>('[data-action="close-drawer"]').forEach((el) => {
      el.addEventListener('click', () => this.closeEventDrawer());
    });
    document.querySelectorAll<HTMLElement>('[data-action="open-about"]').forEach((el) => {
      el.addEventListener('click', (e) => {
        if (!this.isPlainLeftClick(e)) return;
        e.preventDefault();
        this.openAboutModal('trigger');
      });
    });
    document.querySelectorAll<HTMLElement>('[data-action="close-about"]').forEach((el) => {
      el.addEventListener('click', () => this.closeAboutModal());
    });

    // Archive Matrix search & filter inputs
    const searchInput = document.getElementById(
      'archive-search-input'
    ) as HTMLInputElement | null;
    searchInput?.addEventListener('input', () => {
      this.archiveQuery = searchInput.value;
      this.filterArchiveMatrix();
    });

    const clusterSelect = document.getElementById(
      'archive-cluster-select'
    ) as HTMLSelectElement | null;
    clusterSelect?.addEventListener('change', () => {
      this.archiveCluster = clusterSelect.value;
      this.filterArchiveMatrix();
    });

    const typeSelect = document.getElementById(
      'archive-type-select'
    ) as HTMLSelectElement | null;
    typeSelect?.addEventListener('change', () => {
      this.archiveType = typeSelect.value;
      this.syncArchiveTypeButtons(this.archiveType);
      this.filterArchiveMatrix();
    });

    document.querySelectorAll<HTMLButtonElement>('[data-archive-type]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const t = btn.dataset.archiveType ?? 'all';
        this.archiveType = t;
        if (typeSelect) typeSelect.value = t;
        this.syncArchiveTypeButtons(t);
        this.filterArchiveMatrix();
      });
    });

    const yearSelect = document.getElementById(
      'archive-year-select'
    ) as HTMLSelectElement | null;
    yearSelect?.addEventListener('change', () => {
      this.archiveYear = yearSelect.value;
      this.filterArchiveMatrix();
    });

    const citySelect = document.getElementById(
      'archive-city-select'
    ) as HTMLSelectElement | null;
    citySelect?.addEventListener('change', () => {
      this.archiveCity = citySelect.value;
      this.filterArchiveMatrix();
    });

    const resetBtn = document.getElementById('archive-reset-filters-btn');
    resetBtn?.addEventListener('click', () => {
      this.archiveQuery = '';
      this.archiveCluster = 'all';
      this.archiveType = 'all';
      this.archiveYear = 'all';
      this.archiveCity = 'all';
      if (searchInput) searchInput.value = '';
      if (clusterSelect) clusterSelect.value = 'all';
      if (typeSelect) typeSelect.value = 'all';
      if (yearSelect) yearSelect.value = 'all';
      if (citySelect) citySelect.value = 'all';
      this.syncArchiveTypeButtons('all');
      this.filterArchiveMatrix();
    });

    document.querySelectorAll<HTMLElement>('[data-archive-row]').forEach((row) => {
      this.bindAccessibleButtonRow(row, () => {
        const evId = row.dataset.eventId;
        if (evId) this.openEventDrawer(evId, 'archive');
      });
    });

    window.addEventListener('hashchange', () => {
      this.applyHashRoute(window.location.hash);
    });

    // Global Keyboard Shortcuts (⌘K / Ctrl+K, '/', Escape)
    window.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (this.isDialogOpen('archive-matrix-modal')) {
          this.closeArchive();
        } else {
          this.openArchive({ source: 'shortcut' });
        }
        return;
      }

      if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const activeEl = document.activeElement as HTMLElement | null;
        const isEditable =
          activeEl &&
          (activeEl.tagName === 'INPUT' ||
            activeEl.tagName === 'TEXTAREA' ||
            activeEl.tagName === 'SELECT' ||
            activeEl.isContentEditable);
        if (!isEditable) {
          e.preventDefault();
          this.openArchive({ source: 'shortcut' });
          return;
        }
      }

      if (e.key === 'Escape') {
        if (this.isDialogOpen('about-modal')) {
          e.preventDefault();
          this.closeAboutModal();
          return;
        }
        if (this.isDialogOpen('signal-drawer')) {
          e.preventDefault();
          this.closeEventDrawer();
          return;
        }
        if (this.isDialogOpen('archive-matrix-modal')) {
          e.preventDefault();
          this.closeArchive();
          return;
        }
      }
    });
  }
}

export function initHomePage(atlas: SpeakingAtlasData): void {
  new HomePageController(atlas);
}
