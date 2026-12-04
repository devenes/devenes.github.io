import {
  formatSessionTypeLabel,
  type EnrichedSpeakingEvent,
  type SpeakingAtlasData,
  type TopicCategoryId,
} from '../utils/atlasClient';
import { trackUmamiEvent } from '../utils/analytics';
import { formatCoordinates, formatSignalDate, withBase } from '../utils/paths';
import { AmbientGlobeBackground } from './ambientGlobe';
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
  private ambientGlobe: AmbientGlobeBackground | null;

  private activeYear = 'all';
  private activeTopic: TopicCategoryId | 'all' = 'all';

  // Archive modal filter state
  private archiveQuery = '';
  private archiveCluster = 'all';
  private archiveType = 'all';
  private archiveYear = 'all';
  private archiveCity = 'all';

  constructor(atlas: SpeakingAtlasData, ambientGlobe: AmbientGlobeBackground | null) {
    this.atlas = atlas;
    this.ambientGlobe = ambientGlobe;
    initCopyButtons();
    this.bindEvents();
    this.syncBodyAttributes();
    this.updateTimelineScrollButtons();
    this.syncAmbientMotionButtons();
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
        btn.classList.add('text-[#F4F1EA]', 'border-[#E2A84B]');
        btn.classList.remove('text-[#A39E93]', 'border-transparent');
      } else {
        btn.removeAttribute('aria-current');
        btn.classList.remove('text-[#F4F1EA]', 'border-[#E2A84B]');
        btn.classList.add('text-[#A39E93]', 'border-transparent');
      }
    });
  }

  private isDialogOpen(id: string): boolean {
    const dialog = document.getElementById(id) as HTMLDialogElement | null;
    if (!dialog) return false;
    return Boolean(dialog.open) || dialog.getAttribute('aria-hidden') === 'false';
  }

  private syncDialogPauseState(): void {
    const anyModalOpen =
      this.isDialogOpen('signal-drawer') ||
      this.isDialogOpen('archive-matrix-modal') ||
      this.isDialogOpen('about-modal');
    this.ambientGlobe?.setDialogPaused(anyModalOpen);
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
    this.syncDialogPauseState();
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
    this.syncDialogPauseState();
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
    const cards = document.querySelectorAll<HTMLElement>('[data-timeline-card]');
    cards.forEach((card) => {
      const cardYear = card.dataset.year ?? '';
      const cardTopics = (card.dataset.topics ?? '').split(',');
      const yearMatch = this.activeYear === 'all' || cardYear === this.activeYear;
      const topicMatch =
        this.activeTopic === 'all' || cardTopics.includes(this.activeTopic);

      if (yearMatch && topicMatch) {
        card.classList.remove('hidden');
        visibleStripCount += 1;
      } else {
        card.classList.add('hidden');
      }
    });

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

    const track = document.getElementById('timeline-cards-track');
    if (track) {
      track.scrollLeft = 0;
    }
    this.updateTimelineScrollButtons();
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
            `<span class="rounded-md px-2.5 py-1 text-xs bg-[#181B20] text-[#C6C2B8] border border-[#F4F1EA]/12">${escapeHtml(t)}</span>`
        )
        .join('');
    }

    if (photosWrapper && photosGrid) {
      if (ev.photos && ev.photos.length > 0) {
        photosWrapper.classList.remove('hidden');
        photosGrid.innerHTML = ev.photos
          .map(
            (p) =>
              `<img src="${escapeHtml(withBase(p))}" alt="${escapeHtml(ev.event)}" loading="lazy" decoding="async" class="w-full rounded-lg border border-[#F4F1EA]/15 object-cover"/>`
          )
          .join('');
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
          `<a href="${escapeHtml(ev.eventUrl)}" target="_blank" rel="noopener noreferrer" data-umami-event="Talk: External Link" data-umami-event-kind="event" data-umami-event-talk="${safeEventId}" class="inline-flex items-center gap-1.5 rounded-md bg-[#F4F1EA] hover:bg-white px-3.5 py-2 text-xs font-semibold text-[#0B0C0E] transition-colors">Event page ↗</a>`
        );
      }
      if (ev.slidesUrl) {
        linkItems.push(
          `<a href="${escapeHtml(ev.slidesUrl)}" target="_blank" rel="noopener noreferrer" data-umami-event="Talk: External Link" data-umami-event-kind="slides" data-umami-event-talk="${safeEventId}" class="inline-flex items-center gap-1.5 rounded-md bg-[#181B20] hover:bg-[#22262D] border border-[#F4F1EA]/16 px-3.5 py-2 text-xs font-medium text-[#E6E2D8] transition-colors">Slides ↗</a>`
        );
      }
      if (ev.recordingUrl) {
        linkItems.push(
          `<a href="${escapeHtml(ev.recordingUrl)}" target="_blank" rel="noopener noreferrer" data-umami-event="Talk: External Link" data-umami-event-kind="recording" data-umami-event-talk="${safeEventId}" class="inline-flex items-center gap-1.5 rounded-md bg-[#181B20] hover:bg-[#22262D] border border-[#F4F1EA]/16 px-3.5 py-2 text-xs font-medium text-[#E6E2D8] transition-colors">Recording ↗</a>`
        );
      }
      if (ev.linkedinUrl) {
        linkItems.push(
          `<a href="${escapeHtml(ev.linkedinUrl)}" target="_blank" rel="noopener noreferrer" data-umami-event="Talk: External Link" data-umami-event-kind="linkedin" data-umami-event-talk="${safeEventId}" class="inline-flex items-center gap-1.5 rounded-md bg-[#181B20] hover:bg-[#22262D] border border-[#F4F1EA]/16 px-3.5 py-2 text-xs font-medium text-[#E6E2D8] transition-colors">LinkedIn post ↗</a>`
        );
      }
      linksEl.innerHTML = linkItems.join('');
    }

    if (inspectCityBtn) {
      if (ev.locationId) {
        inspectCityBtn.classList.remove('hidden');
        inspectCityBtn.href = withBase(`map/#${encodeURIComponent(ev.locationId)}`);
        inspectCityBtn.textContent = `Show ${ev.cityName} on 3D map →`;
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
            class="flex items-center justify-between gap-3 rounded-lg p-3 bg-[#181B20]/75 hover:bg-[#22262D] border border-[#F4F1EA]/10 hover:border-[#E2A84B]/45 text-left transition-colors cursor-pointer"
          >
            <div class="min-w-0">
              <div class="font-mono text-[0.6875rem] text-[#9C978C]">${escapeHtml(formatSignalDate(item.date))} · ${escapeHtml(item.city)}</div>
              <div class="text-xs font-semibold text-[#F4F1EA] truncate mt-0.5">${escapeHtml(item.talk)}</div>
              <div class="text-xs text-[#9C978C] truncate">${escapeHtml(item.event)}</div>
            </div>
            <span class="text-[#9C978C] text-xs shrink-0" aria-hidden="true">→</span>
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
      this.syncDialogPauseState();
      onNativeClose?.();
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

  private syncAmbientMotionButtons(): void {
    const paused = this.ambientGlobe?.isPaused() ?? true;
    document
      .querySelectorAll<HTMLButtonElement>('[data-action="toggle-ambient-motion"]')
      .forEach((btn) => {
        // Note: Do not set aria-pressed when dynamically swapping button text between Pause and Play
        btn.textContent = paused ? 'Play background' : 'Pause background';
      });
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

    // WCAG 2.2.2 Pause / Play control for ambient background animation
    document
      .querySelectorAll<HTMLButtonElement>('[data-action="toggle-ambient-motion"]')
      .forEach((btn) => {
        btn.addEventListener('click', () => {
          if (!this.ambientGlobe) return;
          const nextPaused = !this.ambientGlobe.isPaused();
          this.ambientGlobe.setUserPaused(nextPaused);
          this.syncAmbientMotionButtons();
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
  const ambientContainer = document.getElementById('ambient-globe-backdrop');
  const ambientGlobe = ambientContainer
    ? new AmbientGlobeBackground(ambientContainer, atlas)
    : null;
  new HomePageController(atlas, ambientGlobe);
}
