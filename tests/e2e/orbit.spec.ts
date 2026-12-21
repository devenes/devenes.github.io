import { expect, test } from '@playwright/test';

test.describe('Enes Turan Speaking Portfolio — E2E Verification Suite', () => {
  test('1. Main Landing Page (/): Warm Paper Editorial Layout, Stage Photo, Cobalt Links & Real Metrics', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');

    // Verify Warm Paper canvas (#FAF9F5) and Sans display typography (no Newsreader serif)
    const themeCheck = await page.evaluate(() => {
      const bodyCs = window.getComputedStyle(document.body);
      const h1 = document.querySelector('h1');
      const h1Cs = h1 ? window.getComputedStyle(h1) : null;
      return {
        bg: bodyCs.backgroundColor,
        color: bodyCs.color,
        h1Font: h1Cs?.fontFamily || '',
      };
    });
    expect(themeCheck.bg).toBe('rgb(250, 249, 245)');
    expect(themeCheck.color).toBe('rgb(22, 22, 20)');
    expect(themeCheck.h1Font).not.toContain('Newsreader');

    // Verify immediate personal identity without generic AI slogans
    await expect(page.getByText(/Google Developer Expert/i).first()).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: 'Enes Turan' })).toBeVisible();
    await expect(page.getByText(/Ideas travel\./i)).toHaveCount(0);

    // Verify keynote stage photograph is visible and loaded on the homepage
    const stageFigure = page.getByTestId('home-stage-photo');
    await expect(stageFigure).toBeVisible();
    const stagePhotoLoaded = await stageFigure.locator('img').evaluate((img: HTMLImageElement) => {
      return img.complete && img.naturalWidth > 0 && img.src.includes('enes-turan-pp.jpg');
    });
    expect(stagePhotoLoaded).toBe(true);

    // Verify exact data-driven metrics from data/events.json (71 events, 14 countries, 33 physical cities)
    await expect(page.getByTestId('metric-talks')).toHaveText('71');
    await expect(page.getByTestId('metric-countries')).toHaveText('14');
    await expect(page.getByTestId('metric-cities')).toHaveText('33');

    // Verify Solari Split-Flap Departure Board & interactive gate switching
    await expect(page.getByTestId('solari-departure-board')).toBeVisible();
    await expect(page.getByTestId('solari-event-readout')).toContainText('DevFest Dubai 2026');
    const boardToggle = page.getByTestId('board-autoplay-toggle');
    await expect(boardToggle).toHaveText('Pause');
    await boardToggle.click();
    await expect(boardToggle).toHaveText('Play');
    await page.getByTestId('departure-gate-skp').click();
    await expect(page.getByTestId('solari-event-readout')).toContainText('DevFest Skopje 2026');

    // Verify 3D Flippable Speaker Boarding Pass
    const boardingPass = page.getByTestId('speaker-boarding-pass');
    await expect(boardingPass).toHaveAttribute('data-flipped', 'false');
    await page.getByTestId('boarding-pass-flip-btn').click();
    await expect(boardingPass).toHaveAttribute('data-flipped', 'true');
    await page.getByTestId('boarding-pass-unflip-btn').click();
    await expect(boardingPass).toHaveAttribute('data-flipped', 'false');
    await page.mouse.move(10, 10);

    // Verify homepage has no ambient/3D globe background clutter (3D globe lives exclusively on /map/)
    await expect(page.locator('#ambient-globe-backdrop')).toHaveCount(0);
    await expect(page.locator('#orbit-canvas-container')).toHaveCount(0);
    await expect(page.locator('[data-globe-city-label]')).toHaveCount(0);

    // Verify concise 6-row Recent Talks ledger with deduplicated venue names and no inline year filter bloat
    const visibleTalkRows = page.locator('[data-timeline-card]:not(.hidden)');
    await expect(visibleTalkRows).toHaveCount(6);
    await expect(page.getByTestId('timeline-card-devfest-skopje-2026')).toContainText(
      'DevFest Skopje 2026 · North Macedonia'
    );
    await expect(page.getByTestId('timeline-card-devfest-skopje-2026')).not.toContainText(
      'DevFest Skopje 2026 · Skopje'
    );

    // Verify living Currently section, 7 loaded event photos in highlights carousel (Dubai 1st), and warm closing links
    await expect(page.getByTestId('home-currently-section')).toBeVisible();
    const photosSection = page.getByTestId('home-photos-section');
    await expect(photosSection).toBeVisible();
    await photosSection.scrollIntoViewIfNeeded();
    const photoButtons = photosSection.locator('[data-action="open-event"]');
    await expect(photoButtons.first()).toHaveAttribute('data-event-id', 'devfest-dubai-2026');

    // Verify slow automatic carousel motion starts in view and Pause/Play control stops/resumes it
    const carouselTrack = page.getByTestId('moments-carousel-track');
    const autoplayToggle = page.getByTestId('moments-autoplay-toggle');
    await expect(autoplayToggle).toHaveText('Pause');
    await expect
      .poll(() => carouselTrack.evaluate((el) => el.scrollLeft), { timeout: 3000 })
      .toBeGreaterThan(0);

    await autoplayToggle.click();
    await expect(autoplayToggle).toHaveText('Play');

    // Verify all 7 event photos load cleanly
    const photoImages = photosSection.locator('img');
    await expect(photoImages).toHaveCount(7);
    for (let i = 0; i < 7; i++) {
      await photoImages.nth(i).scrollIntoViewIfNeeded();
      await expect
        .poll(() =>
          photoImages
            .nth(i)
            .evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)
        )
        .toBe(true);
    }

    // Exercise highlights carousel prev/next controls while paused
    await carouselTrack.evaluate((el) => {
      el.scrollLeft = 0;
    });
    await expect(page.getByTestId('moments-scroll-prev')).toHaveAttribute('aria-disabled', 'true');
    await expect(page.getByTestId('moments-scroll-next')).toHaveAttribute('aria-disabled', 'false');
    await page.getByTestId('moments-scroll-next').click();
    await expect
      .poll(() => carouselTrack.evaluate((el) => el.scrollLeft))
      .toBeGreaterThan(0);
    await expect(page.getByTestId('moments-scroll-prev')).toHaveAttribute('aria-disabled', 'false');
    await page.getByTestId('moments-scroll-prev').click();
    await expect
      .poll(() => carouselTrack.evaluate((el) => el.scrollLeft))
      .toBeLessThanOrEqual(4);

    // Resume automatic motion
    await autoplayToggle.click();
    await expect(autoplayToggle).toHaveText('Pause');

    await expect(page.getByTestId('home-connect-section')).toBeVisible();
    await expect(page.getByTestId('hero-explore-map-link')).toHaveAttribute('href', '/map/');
    await expect(page.getByTestId('card-open-map-link')).toHaveAttribute('href', '/map/');
    await expect(page.getByTestId('card-speaker-kit-link')).toHaveAttribute('href', '/speaker/');
    await expect(page.getByTestId('card-sessions-link')).toHaveAttribute('href', '/sessions/');

    expect(pageErrors).toEqual([]);
  });

  test('2. Dedicated Interactive 3D Map (/map/): City Selection, Empty Photos Tab Guard & Clean Reset', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/map/');

    // Verify Online events are NOT plotted as physical destinations on the 3D globe
    const globeLabels = page.locator('[data-globe-city-label]');
    await expect(globeLabels).toHaveCount(33);
    await expect(page.locator('[data-globe-city-label="online"]')).toHaveCount(0);
    await expect(page.getByTestId('city-overview-state')).toBeVisible();

    // Select Istanbul via frequent stop chip
    await page.getByTestId('prominent-city-istanbul-tr').click();

    await expect(page.locator('body')).toHaveAttribute('data-selected-city', 'istanbul-tr');
    const cityPanel = page.getByTestId('selected-city-panel');
    await expect(cityPanel).toBeVisible();
    await expect(page.getByTestId('selected-city-name')).toHaveText('Istanbul');
    await expect(cityPanel).toContainText(/8 talks/i);

    // Verify empty Photos tab stays hidden when city has 0 photos (no data/events.json prompt leak)
    await expect(page.locator('#city-tab-btn-photos')).toBeHidden();
    await expect(cityPanel).not.toContainText('data/events.json');

    const istanbulEvents = page
      .getByTestId('selected-city-events-list')
      .locator('[data-city-event-id]');
    await expect(istanbulEvents).toHaveCount(8);

    // Switch to Details sub-tab and verify regional metadata renders cleanly
    await page.locator('#city-tab-btn-about').click();
    await expect(page.locator('#city-tab-content-about')).toBeVisible();
    await expect(page.locator('#city-tab-content-about')).toContainText('Topics covered in Istanbul');

    // Reset and select Almaty via dropdown selector
    await page.getByTestId('reset-city-btn').click();
    await expect(page.locator('body')).toHaveAttribute('data-selected-city', '');
    await expect(page.getByTestId('city-overview-state')).toBeVisible();

    await page.getByTestId('city-selector-dropdown').selectOption('almaty-kz');
    await expect(page.locator('body')).toHaveAttribute('data-selected-city', 'almaty-kz');
    await expect(page.getByTestId('selected-city-name')).toHaveText('Almaty');
    await expect(cityPanel).toContainText(/2 talks/i);
    await expect(cityPanel).toContainText('DevFest Almaty 2025');

    expect(pageErrors).toEqual([]);
  });

  test('3. Interactive Map Discovery Modes (/map/: Places · Regions · Years · Topics) & Year/Topic Filtering', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/map/');

    // Switch to Regions mode
    await page.getByTestId('mode-btn-regions').click();
    await expect(page.locator('body')).toHaveAttribute('data-view-mode', 'regions');
    await expect(page.getByTestId('view-panel-regions')).toBeVisible();
    await expect(page.getByTestId('view-panel-regions')).toContainText('Central Asia');
    await expect(page.getByTestId('view-panel-regions')).toContainText(
      'Online & Global Broadcasts'
    );

    // Switch to Topics mode and filter by Kubernetes & Platform Engineering
    await page.getByTestId('mode-btn-topics').click();
    await expect(page.getByTestId('view-panel-topics')).toBeVisible();
    await page.getByTestId('topic-card-kubernetes').click();
    await expect(page.locator('body')).toHaveAttribute('data-topic', 'kubernetes');

    // Filter bottom timeline by Year 2025
    await page.getByTestId('timeline-year-2025').click();
    await expect(page.locator('body')).toHaveAttribute('data-year', '2025');

    const visibleTimelineCards = page.locator('[data-timeline-card]:not(.hidden)');
    const count = await visibleTimelineCards.count();
    expect(count).toBeGreaterThan(0);
    for (let i = 0; i < count; i++) {
      await expect(visibleTimelineCards.nth(i)).toHaveAttribute('data-year', '2025');
    }
  });

  test('4. Main Page Modals (/): Session Drawer, About Modal, Full Searchable Archive & Responsive Viewports', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');

    // Open About modal via footer link and verify first-person human bio + JumpCloud role + Speaker Kit link
    await page.getByTestId('footer-about-link').click();
    const aboutModal = page.getByTestId('about-modal');
    await expect(aboutModal).toBeVisible();
    await expect(aboutModal).toContainText('Software Engineer at JumpCloud');
    await expect(aboutModal).toContainText('cloud and platform engineer in Istanbul');
    await expect(aboutModal).not.toContainText('SPEAKER DOSSIER');
    await expect(aboutModal.getByTestId('modal-speaker-kit-link')).toBeVisible();
    await page.getByTestId('close-about-btn').click();
    await expect(aboutModal).toBeHidden();

    // Open a session details sheet from Recent Talks on / and verify real event photos render
    const skopjeCard = page.getByTestId('timeline-card-devfest-skopje-2026');
    await expect(skopjeCard).toBeVisible();
    await skopjeCard.click();

    const drawer = page.getByTestId('signal-drawer');
    await expect(drawer).toBeVisible();
    await expect(drawer).toHaveAttribute('aria-hidden', 'false');
    await expect(page.getByTestId('signal-drawer-title')).toHaveText(
      'Architecting Scalable MLOps Solutions on Google Kubernetes Engine'
    );
    await expect(drawer).toContainText('Skopje, North Macedonia');
    await expect(page.getByTestId('drawer-inspect-city-btn')).toHaveAttribute(
      'href',
      '/map/#skopje-mk'
    );
    await expect(drawer.locator('#drawer-photos-grid img')).toHaveCount(3);

    // Close drawer via Escape
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();

    // Clicking a photo card in "From recent events" opens that event's drawer with its photos
    await page.getByTestId('home-photo-devfest-dubai-2026').click();
    await expect(drawer).toBeVisible();
    await expect(drawer).toContainText('Dubai, UAE');
    await expect(drawer.locator('#drawer-photos-grid img')).toHaveCount(5);
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();

    await page.getByTestId('home-photo-devfest-atyrau-2026').click();
    await expect(drawer).toBeVisible();
    await expect(drawer).toContainText('Atyrau, Kazakhstan');
    await expect(drawer.locator('#drawer-photos-grid img')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();

    // Open Full Archive directly via hero inline talks link
    await page.getByTestId('browse-all-talks-btn').click();
    const archiveModal = page.getByTestId('archive-matrix-modal');
    await expect(archiveModal).toBeVisible();

    const visibleRows = archiveModal.locator('tbody tr:not(.hidden)');
    await expect(visibleRows).toHaveCount(71);

    // Search for "Almaty" in Archive
    const searchInput = page.getByTestId('archive-search-input');
    await searchInput.fill('Almaty');
    const almatyRows = await visibleRows.count();
    expect(almatyRows).toBe(3);

    // Reset filters and filter by workshop session format
    await page.getByTestId('archive-reset-filters-btn').click();
    await expect(visibleRows).toHaveCount(71);

    await page.getByTestId('archive-type-select').selectOption('workshop');
    const workshopCount = await visibleRows.count();
    expect(workshopCount).toBeGreaterThan(0);
    for (let i = 0; i < workshopCount; i++) {
      await expect(visibleRows.nth(i).getByTestId('archive-row-type')).toHaveText(
        /workshop/i
      );
    }

    // Filter by mentor-judge session format -> 3 entries
    await page.getByTestId('archive-type-select').selectOption('mentor-judge');
    await expect(visibleRows).toHaveCount(3);
    for (let i = 0; i < 3; i++) {
      await expect(visibleRows.nth(i).getByTestId('archive-row-type')).toHaveText(
        'Mentor / Judge'
      );
    }

    await page.getByTestId('close-archive-btn').click();
    await expect(archiveModal).toBeHidden();

    // Tablet viewport check (820x1180) on /
    await page.setViewportSize({ width: 820, height: 1180 });
    await expect(page.getByTestId('metric-talks')).toBeVisible();
    await expect(page.getByTestId('home-currently-section')).toBeVisible();
    await expect(page.getByTestId('home-photos-section')).toBeVisible();

    // Mobile viewport check (390x844) & 320px reflow check on / (single-row header, no horizontal overflow)
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByTestId('metric-talks')).toBeVisible();
    await expect(page.getByTestId('browse-all-talks-btn')).toBeVisible();
    const mobileHeaderBox390 = await page.getByTestId('site-header').boundingBox();
    expect(mobileHeaderBox390).not.toBeNull();
    expect(mobileHeaderBox390!.height).toBeLessThanOrEqual(68);

    await page.setViewportSize({ width: 320, height: 700 });
    const mobileHeaderBox320 = await page.getByTestId('site-header').boundingBox();
    expect(mobileHeaderBox320).not.toBeNull();
    expect(mobileHeaderBox320!.height).toBeLessThanOrEqual(68);
    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(hasHorizontalOverflow).toBe(false);
  });

  test('5. Map Layout Geometry (/map/), Western Coordinates, Archive Filter Reset & Non-Occluding Labels', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/map/');

    // Ensure 4-mode view selector tablist sits completely below the desktop header
    const tablistBox = await page.locator('#view-mode-tablist').boundingBox();
    expect(tablistBox).not.toBeNull();
    expect(tablistBox!.y).toBeGreaterThanOrEqual(80);

    // Select Agadir (Morocco, -9.5981 longitude) and verify Western coordinate formatting (W, not -E)
    await page.getByTestId('city-selector-dropdown').selectOption('agadir-ma');
    await expect(page.getByTestId('selected-city-name')).toHaveText('Agadir');
    await expect(page.locator('#selected-city-coords')).toHaveText('30.43°N, 9.60°W');

    // Open city-scoped archive ("View all talks in Agadir →") -> 2 talks
    await page.locator('#selected-city-archive-btn').click();
    const archiveModal = page.getByTestId('archive-matrix-modal');
    await expect(archiveModal).toBeVisible();
    const visibleRows = archiveModal.locator('tbody tr:not(.hidden)');
    await expect(visibleRows).toHaveCount(2);
    await page.getByTestId('close-archive-btn').click();

    // Click global "Browse all talks" and verify archive resets city filter back to all 71 events
    await page.getByTestId('browse-all-talks-btn').click();
    await expect(visibleRows).toHaveCount(71);
    await page.getByTestId('close-archive-btn').click();

    // Verify visible 2D globe city labels never overlap the right-hand destination panel
    const panelBox = await page.getByTestId('destination-panel').boundingBox();
    expect(panelBox).not.toBeNull();
    const visibleLabels = page.locator('[data-globe-city-label][data-visible="true"]');
    const visibleCount = await visibleLabels.count();
    for (let i = 0; i < visibleCount; i++) {
      const box = await visibleLabels.nth(i).boundingBox();
      if (box) {
        const overlapsPanel =
          box.x + box.width > panelBox!.x &&
          box.x < panelBox!.x + panelBox!.width &&
          box.y + box.height > panelBox!.y &&
          box.y < panelBox!.y + panelBox!.height;
        expect(overlapsPanel).toBe(false);
      }
    }

    // Verify 320px header height & zero horizontal overflow on /map/ as well
    await page.setViewportSize({ width: 320, height: 700 });
    const mapHeader320 = await page.getByTestId('map-header').boundingBox();
    expect(mapHeader320).not.toBeNull();
    expect(mapHeader320!.height).toBeLessThanOrEqual(68);
    const mapOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(mapOverflow).toBe(false);
  });

  test('6. URL Hash Deep-Linking on / and /map/, City Hash Redirect, Slash Shortcut & Static Assets', async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });

    // Verify root static assets and async land geometry are served with 200 OK
    const landRes = await request.get('/data/land.json');
    expect(landRes.status()).toBe(200);
    const eventsAssetRes = await request.get('/assets/events/README.md');
    expect(eventsAssetRes.status()).toBe(200);

    // Deep-link directly to a talk via /#<event-id> on the home page
    await page.goto('/#devfest-dubai-2026');
    const homeDrawer = page.getByTestId('signal-drawer');
    await expect(homeDrawer).toBeVisible();
    await expect(page.getByTestId('signal-drawer-title')).toHaveText(
      'Google Kubernetes Engine for AI at Scale'
    );
    await page.keyboard.press('Escape');
    await expect(homeDrawer).toBeHidden();

    // Legacy city hash on home (/#istanbul-tr) redirects cleanly to /map/#istanbul-tr
    await page.goto('/#istanbul-tr');
    await expect(page).toHaveURL(/\/map\/#istanbul-tr$/);
    await expect(page.locator('body')).toHaveAttribute('data-selected-city', 'istanbul-tr');
    await expect(page.getByTestId('selected-city-name')).toHaveText('Istanbul');

    // Deep-link directly to a talk via /map/#<event-id>
    await page.goto('/map/#devfest-dubai-2026');
    const mapDrawer = page.getByTestId('signal-drawer');
    await expect(mapDrawer).toBeVisible();
    await expect(page.getByTestId('signal-drawer-title')).toHaveText(
      'Google Kubernetes Engine for AI at Scale'
    );
    await expect(page.locator('body')).toHaveAttribute('data-selected-city', 'dubai-ae');
    await page.keyboard.press('Escape');
    await expect(mapDrawer).toBeHidden();

    // Select a topic on /map/ and verify the active topic filter pill appears and clears cleanly
    await page.getByTestId('mode-btn-topics').click();
    await page.getByTestId('topic-card-kubernetes').click();
    const topicPill = page.locator('#active-topic-filter-pill');
    await expect(topicPill).toBeVisible();
    await expect(topicPill).toContainText('Topic:');
    await topicPill.click();
    await expect(topicPill).toBeHidden();
    await expect(page.locator('body')).toHaveAttribute('data-topic', 'all');

    // Press '/' shortcut to open the full archive dialog
    await page.keyboard.press('/');
    const archiveModal = page.getByTestId('archive-matrix-modal');
    await expect(archiveModal).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(archiveModal).toBeHidden();
  });

  test('7. Dedicated Speaker Kit Page (/speaker/), Copy Buttons, Profile Photos, Social Links & SEO Assets', async ({
    page,
    context,
    request,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.setViewportSize({ width: 1440, height: 900 });

    // Verify OpenGraph images, robots.txt, sitemap.xml (including /map/), and profile headshots return 200 OK
    for (const assetPath of [
      '/images/og-home.jpg',
      '/images/og-speaker.jpg',
      '/robots.txt',
      '/sitemap.xml',
      '/assets/profile/enes-turan-pp-2.jpg',
      '/assets/profile/enes-turan-pp.jpg',
    ]) {
      const res = await request.get(assetPath);
      expect(res.status(), `Expected 200 for ${assetPath}`).toBe(200);
    }
    const sitemapText = await (await request.get('/sitemap.xml')).text();
    expect(sitemapText).toContain('/map/');

    // Navigate from home page Speaker Kit link to /speaker/
    await page.goto('/');
    await page.getByTestId('nav-speaker-kit-link').click();
    await expect(page).toHaveURL(/\/speaker\/?$/);
    await expect(page.locator('body')).toHaveAttribute('data-copy-ready', 'true');

    // Verify speaker identity, standard bio, and featured session proposal
    await expect(page.getByRole('heading', { level: 1, name: 'Enes Turan' })).toBeVisible();
    await expect(page.getByTestId('speaker-bio-standard')).toContainText(
      'Enes Turan is a Software Engineer at JumpCloud and a Google Developer Expert.'
    );
    await expect(page.getByTestId('featured-talk-title')).toHaveText(
      'Kubernetes for AI at Scale on Google Kubernetes Engine'
    );
    await expect(page.getByTestId('featured-talk-description')).toContainText(
      'As AI agents and inference workloads become increasingly dynamic and resource-intensive'
    );

    // Verify downloadable high-res photo attributes
    const studioDownload = page.getByTestId('download-photo-portrait-studio');
    await expect(studioDownload).toHaveAttribute(
      'download',
      'Enes-Turan-Portrait-Headshot-1254x1254.jpg'
    );
    const stageDownload = page.getByTestId('download-photo-keynote-stage');
    await expect(stageDownload).toHaveAttribute(
      'download',
      'Enes-Turan-Keynote-Stage-1254x1254.jpg'
    );

    // Verify all social and official links are present on the Speaker Kit page
    const socialGrid = page.getByTestId('social-links-grid');
    for (const expectedUrl of [
      'https://www.linkedin.com/in/devenes/',
      'https://www.instagram.com/enes.ai/',
      'https://x.com/thedevenes',
      'https://bsky.app/profile/devenes.bsky.social',
      'https://www.facebook.com/profile.php?id=100087441315629',
      'https://me.developers.google.com/u/enesturan',
    ]) {
      await expect(socialGrid.locator(`a[href="${expectedUrl}"]`)).toBeVisible();
    }

    // Verify one-click copy button writes exact speaker bio to clipboard and announces status
    const copyBioBtn = page.getByTestId('copy-standard-bio-btn');
    await copyBioBtn.click();
    await expect(copyBioBtn).toHaveAttribute('data-copied', '');
    const copiedBio = await page.evaluate(() => navigator.clipboard.readText());
    expect(copiedBio).toContain(
      'Enes Turan is a Software Engineer at JumpCloud and a Google Developer Expert.'
    );

    // Verify full session proposal copy button
    const copyProposalBtn = page.getByTestId('copy-full-talk-btn');
    await copyProposalBtn.click();
    await expect(copyProposalBtn).toHaveAttribute('data-copied', '');
    const copiedProposal = await page.evaluate(() => navigator.clipboard.readText());
    expect(copiedProposal).toContain('Kubernetes for AI at Scale on Google Kubernetes Engine');

    // Verify mobile responsiveness on /speaker/ (no horizontal overflow at 320px)
    await page.setViewportSize({ width: 320, height: 700 });
    const speakerOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(speakerOverflow).toBe(false);

    // Verify navigating to /#talks opens the full archive dialog directly on /
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/#talks');
    await expect(page.getByTestId('archive-matrix-modal')).toBeVisible();
  });

  test('8. Session Proposals Catalog (/sessions/), Track & Format Filtering, Expand All Outlines & Copy Proposal', async ({
    page,
    context,
    request,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.setViewportSize({ width: 1440, height: 900 });

    // Verify /images/og-sessions.jpg returns 200 OK and sitemap lists /sessions/
    const ogRes = await request.get('/images/og-sessions.jpg');
    expect(ogRes.status()).toBe(200);
    const sitemapRes = await request.get('/sitemap.xml');
    expect(sitemapRes.status()).toBe(200);
    expect(await sitemapRes.text()).toContain('/sessions/');

    // Navigate from home page Topics & Abstracts link to /sessions/
    await page.goto('/');
    await page.getByTestId('nav-sessions-link').click();
    await expect(page).toHaveURL(/\/sessions\/?$/);
    await expect(page.locator('body')).toHaveAttribute('data-copy-ready', 'true');

    // Verify all 21 session proposal cards are rendered and visible initially
    const visibleCards = page.locator('[data-session-card]:not([hidden])');
    await expect(visibleCards).toHaveCount(21);
    await expect(page.getByTestId('sessions-visible-count')).toHaveText('Showing 21 of 21');
    await expect(
      page.getByTestId('session-card-from-ai-agents-to-ai-at-scale-gke')
    ).toContainText('From AI Agents to AI at Scale with GKE');
    await expect(visibleCards.nth(10)).toHaveAttribute(
      'id',
      'global-tech-careers-beyond-the-hoodie'
    );

    // Filter by AI Agents track chip -> 7 proposals
    await page.getByTestId('track-chip-ai-agents').click();
    await expect(visibleCards).toHaveCount(7);
    await expect(page.getByTestId('sessions-visible-count')).toHaveText('Showing 7 of 21');

    // Filter by Tech Careers & Community track chip -> 1 proposal
    await page.getByTestId('track-chip-tech-careers').click();
    await expect(visibleCards).toHaveCount(1);
    await expect(page.getByTestId('sessions-visible-count')).toHaveText('Showing 1 of 21');
    await expect(
      page.getByTestId('session-card-global-tech-careers-beyond-the-hoodie')
    ).toContainText('Global Tech Careers: Beyond the Hoodie');

    // Reset back to All tracks and filter by Workshop format -> 4 hands-on workshops
    await page.locator('[data-track-filter="all"]').click();
    await expect(visibleCards).toHaveCount(21);
    await page.getByTestId('session-format-select').selectOption('Workshop');
    await expect(visibleCards).toHaveCount(4);
    await expect(page.getByTestId('sessions-visible-count')).toHaveText('Showing 4 of 21');

    // Search for "Cloud Service Mesh" within Workshops -> 1 card
    await page.getByTestId('session-search-input').fill('Cloud Service Mesh');
    await expect(visibleCards).toHaveCount(1);
    await expect(page.getByTestId('session-card-model-deployment-canary-csm-gke')).toBeVisible();

    // Trigger empty state and reset via button
    await page.getByTestId('session-search-input').fill('nonexistent-xyz-topic');
    await expect(visibleCards).toHaveCount(0);
    await page.locator('#sessions-reset-filters-btn').click();
    await expect(visibleCards).toHaveCount(21);

    // Expand all outlines and collapse all outlines
    const toggleAllBtn = page.getByTestId('toggle-all-outlines-btn');
    await expect(toggleAllBtn).toHaveAttribute('aria-expanded', 'false');
    await toggleAllBtn.click();
    await expect(toggleAllBtn).toHaveAttribute('aria-expanded', 'true');
    const openDetails = page.locator('details.session-details[open]');
    await expect(openDetails).toHaveCount(21);
    await toggleAllBtn.click();
    await expect(toggleAllBtn).toHaveAttribute('aria-expanded', 'false');
    await expect(openDetails).toHaveCount(0);

    // Verify one-click full proposal copy writes formatted CFP text to clipboard
    const copyProposalBtn = page.getByTestId('copy-proposal-gke-ai-infrastructure-next-gen');
    await copyProposalBtn.click();
    await expect(copyProposalBtn).toHaveAttribute('data-copied', '');
    const copiedText = await page.evaluate(() => navigator.clipboard.readText());
    expect(copiedText).toContain(
      'Session Title: Kubernetes for AI at Scale: Building the Next Generation of AI Infrastructure'
    );
    expect(copiedText).toContain('GKE Inference Gateway');

    // Verify mobile responsiveness on /sessions/ (single-row compact header & zero horizontal overflow)
    await page.setViewportSize({ width: 390, height: 844 });
    const header390 = await page.getByTestId('sessions-header').boundingBox();
    expect(header390).not.toBeNull();
    expect(header390!.height).toBeLessThanOrEqual(68);

    await page.setViewportSize({ width: 320, height: 700 });
    const header320 = await page.getByTestId('sessions-header').boundingBox();
    expect(header320).not.toBeNull();
    expect(header320!.height).toBeLessThanOrEqual(68);
    const sessionsOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(sessionsOverflow).toBe(false);
  });

  test('9. Top Navigation Hrefs Across All Pages (/ · /map/ · /sessions/ · /sessions/<id>/ · /speaker/)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });

    for (const route of [
      '/',
      '/map/',
      '/sessions/',
      '/sessions/from-ai-agents-to-ai-at-scale-gke/',
      '/speaker/',
    ]) {
      await page.goto(route);
      const header = page.locator('header').first();

      // Slides button must not be rendered in top navigation on any page
      await expect(header.getByRole('link', { name: /^Slides/i })).toHaveCount(0);

      // Every anchor inside the header must have a non-empty valid href
      const anchors = header.locator('a');
      const anchorCount = await anchors.count();
      expect(anchorCount).toBeGreaterThan(0);
      for (let i = 0; i < anchorCount; i++) {
        const href = await anchors.nth(i).getAttribute('href');
        expect(href, `Empty href on ${route} anchor #${i}`).toBeTruthy();
      }

      await expect(header.getByTestId('nav-brand-link')).toHaveAttribute('href', '/');
      await expect(header.getByTestId('nav-talks-btn')).toHaveAttribute('href', '/#talks');
      await expect(header.getByTestId('nav-map-link')).toHaveAttribute('href', '/map/');
      await expect(header.getByTestId('nav-sessions-link')).toHaveAttribute('href', '/sessions/');
      await expect(header.getByTestId('nav-speaker-kit-link')).toHaveAttribute('href', '/speaker/');
      await expect(header.getByTestId('nav-links-link')).toHaveAttribute('href', '/links/');
    }

    // Navigate cross-page via top nav links: /sessions/ -> Brand (/) -> Map (/map/) -> Speaker Kit (/speaker/) -> Talks (/#talks)
    await page.goto('/sessions/');
    await page.getByTestId('nav-brand-link').click();
    await expect(page).toHaveURL(/\/$/);

    await page.getByTestId('nav-map-link').click();
    await expect(page).toHaveURL(/\/map\/?$/);

    await page.getByTestId('nav-speaker-kit-link').click();
    await expect(page).toHaveURL(/\/speaker\/?$/);

    await page.getByTestId('nav-talks-btn').click();
    await expect(page).toHaveURL(/\/#talks$/);
    await expect(page.getByTestId('archive-matrix-modal')).toBeVisible();

    // Verify mobile navigation links and 320px single-row header on /speaker/ -> /map/ and /
    await page.setViewportSize({ width: 320, height: 700 });
    await page.goto('/speaker/');
    const speakerHeader320 = await page.getByTestId('speaker-header').boundingBox();
    expect(speakerHeader320).not.toBeNull();
    expect(speakerHeader320!.height).toBeLessThanOrEqual(68);
    await page.getByTestId('mobile-nav-map-link').click();
    await expect(page).toHaveURL(/\/map\/?$/);

    await page.getByTestId('mobile-nav-home-link').click();
    await expect(page).toHaveURL(/\/$/);
  });

  test('10. Standalone Shareable Session Pages (/sessions/<id>/), Copy Share Link & Legacy Hash Redirect', async ({
    page,
    context,
    request,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.setViewportSize({ width: 1440, height: 900 });

    // Sitemap lists individual standalone session pages
    const sitemapRes = await request.get('/sitemap.xml');
    expect(sitemapRes.status()).toBe(200);
    expect(await sitemapRes.text()).toContain('/sessions/from-ai-agents-to-ai-at-scale-gke/');

    // Copy share link from /sessions/ catalog copies clean standalone URL
    await page.goto('/sessions/');
    await expect(page.locator('body')).toHaveAttribute('data-copy-ready', 'true');
    const catalogShareBtn = page.getByTestId('copy-link-from-ai-agents-to-ai-at-scale-gke');
    await catalogShareBtn.click();
    await expect(catalogShareBtn).toHaveAttribute('data-copied', '');
    const copiedCatalogUrl = await page.evaluate(() => navigator.clipboard.readText());
    expect(copiedCatalogUrl).toBe(
      'https://devenes.github.io/sessions/from-ai-agents-to-ai-at-scale-gke/'
    );

    // Clicking "Shareable page" navigates to dedicated single-session route
    await page.getByTestId('open-session-page-from-ai-agents-to-ai-at-scale-gke').click();
    await expect(page).toHaveURL(/\/sessions\/from-ai-agents-to-ai-at-scale-gke\/?$/);
    await expect(page.locator('body')).toHaveAttribute('data-copy-ready', 'true');

    // Verify ONLY that single session is shown with all details visible upfront
    await expect(page.locator('[data-session-card]')).toHaveCount(0);
    await expect(page.getByTestId('session-detail-article')).toBeVisible();
    await expect(page.getByTestId('session-detail-title')).toHaveText(
      'From AI Agents to AI at Scale with GKE'
    );
    await expect(page.getByRole('heading', { level: 2, name: 'Key Takeaways' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Who Should Attend' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Topics & Tags' })).toBeVisible();
    await expect(
      page.getByText('Building Scalable Generative AI Apps with Vertex AI and Cloud Run')
    ).toHaveCount(0);

    // Verify per-session OpenGraph metadata and canonical link
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute(
      'content',
      'From AI Agents to AI at Scale with GKE — Enes Turan'
    );
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      'https://devenes.github.io/sessions/from-ai-agents-to-ai-at-scale-gke/'
    );

    // Verify Copy share link, Copy full proposal, and Copy short bio on detail page
    const detailLinkBtn = page.getByTestId('detail-copy-link-btn');
    await detailLinkBtn.click();
    await expect(detailLinkBtn).toHaveAttribute('data-copied', '');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      'https://devenes.github.io/sessions/from-ai-agents-to-ai-at-scale-gke/'
    );

    const detailProposalBtn = page.getByTestId('detail-copy-proposal-btn');
    await detailProposalBtn.click();
    await expect(detailProposalBtn).toHaveAttribute('data-copied', '');
    const detailProposalText = await page.evaluate(() => navigator.clipboard.readText());
    expect(detailProposalText).toContain('Session Title: From AI Agents to AI at Scale with GKE');
    expect(detailProposalText).toContain('Key Takeaways:');
    expect(detailProposalText).toContain('Who Should Attend:');

    const detailBioBtn = page.getByTestId('detail-copy-bio-btn');
    await detailBioBtn.click();
    await expect(detailBioBtn).toHaveAttribute('data-copied', '');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
      'Enes Turan is a Software Engineer at JumpCloud'
    );

    // Verify legacy /sessions/#<id> link immediately redirects to standalone /sessions/<id>/ page
    await page.goto('/sessions/#from-ai-agents-to-ai-at-scale-gke');
    await expect(page).toHaveURL(/\/sessions\/from-ai-agents-to-ai-at-scale-gke\/?$/);
    await expect(page.getByTestId('session-detail-title')).toHaveText(
      'From AI Agents to AI at Scale with GKE'
    );
    await expect(page.locator('[data-session-card]')).toHaveCount(0);

    // Verify back link returns cleanly to /sessions/ catalog
    await page.getByTestId('back-to-sessions-link').click();
    await expect(page).toHaveURL(/\/sessions\/?$/);

    // Verify standalone Global Tech Careers page renders Short Version copy section cleanly
    await page.goto('/sessions/global-tech-careers-beyond-the-hoodie/');
    await expect(page.locator('body')).toHaveAttribute('data-copy-ready', 'true');
    await expect(page.getByTestId('session-detail-title')).toHaveText(
      'Global Tech Careers: Beyond the Hoodie'
    );
    const detailShortBtn = page.getByTestId('detail-copy-short-version-btn');
    await detailShortBtn.click();
    await expect(detailShortBtn).toHaveAttribute('data-copied', '');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
      'Think a career in tech only means coding alone in a black hoodie?'
    );

    // Verify mobile responsiveness on standalone session page (320px single-row header, zero overflow)
    await page.setViewportSize({ width: 320, height: 700 });
    await page.goto('/sessions/from-ai-agents-to-ai-at-scale-gke/');
    const detailHeader320 = await page.getByTestId('sessions-header').boundingBox();
    expect(detailHeader320).not.toBeNull();
    expect(detailHeader320!.height).toBeLessThanOrEqual(68);
    const detailOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(detailOverflow).toBe(false);
  });

  test('11. Umami Cloud Cookieless Analytics Across All Routes & Safe Event Instrumentation', async ({
    page,
  }) => {
    const routes = [
      '/',
      '/map/',
      '/sessions/',
      '/sessions/from-ai-agents-to-ai-at-scale-gke/',
      '/speaker/',
      '/links/',
    ];

    for (const route of routes) {
      await page.goto(route);

      const umamiScripts = page.locator(
        'head script[src="https://cloud.umami.is/script.js"]'
      );
      await expect(umamiScripts).toHaveCount(1);
      await expect(umamiScripts).toHaveAttribute(
        'data-website-id',
        '8eaa5053-0b42-46dd-b582-fd6fd47691db'
      );
      await expect(umamiScripts).toHaveAttribute('data-domains', 'devenes.github.io');
      await expect(umamiScripts).toHaveAttribute('fetchpriority', 'low');
      await expect(page.locator('head meta[name="referrer"]')).toHaveAttribute(
        'content',
        'strict-origin-when-cross-origin'
      );

      // Verify all declarative data-umami-event attributes respect Umami's 50-char limit
      // and never attach to same-tab anchors or <a download> links (preventing hijack bugs)
      const eventAudit = await page.evaluate(() => {
        const nodes = Array.from(document.querySelectorAll('[data-umami-event]'));
        const invalidNames: string[] = [];
        const unsafeAnchors: string[] = [];
        for (const node of nodes) {
          const name = (node.getAttribute('data-umami-event') || '').trim();
          if (!name || name.length > 50) {
            invalidNames.push(name);
          }
          if (node.tagName === 'A') {
            const target = node.getAttribute('target');
            const isDownload = node.hasAttribute('download');
            if (isDownload || target !== '_blank') {
              unsafeAnchors.push(node.getAttribute('href') || name);
            }
          }
        }
        return { count: nodes.length, invalidNames, unsafeAnchors };
      });

      expect(eventAudit.count, `Expected tracked elements on ${route}`).toBeGreaterThan(0);
      expect(eventAudit.invalidNames).toEqual([]);
      expect(eventAudit.unsafeAnchors).toEqual([]);
    }

    // Verify programmatic Umami tracking calls fire cleanly without interrupting UX
    await page.addInitScript(() => {
      const tracked: Array<{ name: string; data?: Record<string, unknown> }> = [];
      (window as unknown as Record<string, unknown>).__trackedUmami = tracked;
      (window as unknown as Record<string, unknown>).umami = {
        track: (name: string, data?: Record<string, unknown>) => {
          tracked.push({ name, data });
        },
      };
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await page.getByTestId('timeline-card-devfest-skopje-2026').click();
    await page.keyboard.press('Escape');
    await page.getByTestId('browse-all-talks-btn').click();
    await page.keyboard.press('Escape');

    const homeTracked = await page.evaluate(
      () =>
        (window as unknown as { __trackedUmami: Array<{ name: string; data?: Record<string, unknown> }> })
          .__trackedUmami
    );
    expect(homeTracked).toContainEqual({
      name: 'Talk: Open Details',
      data: { talk: 'devfest-skopje-2026', city: 'Skopje', source: 'timeline' },
    });
    expect(homeTracked).toContainEqual({
      name: 'Archive: Open',
      data: { source: 'trigger', page: 'home' },
    });

    await page.goto('/map/');
    await page.getByTestId('prominent-city-istanbul-tr').click();
    const mapTracked = await page.evaluate(
      () =>
        (window as unknown as { __trackedUmami: Array<{ name: string; data?: Record<string, unknown> }> })
          .__trackedUmami
    );
    expect(mapTracked).toContainEqual({
      name: 'Map: Select City',
      data: { city: 'istanbul-tr', country: 'Türkiye', source: 'pin' },
    });

    await page.goto('/sessions/');
    await expect(
      page.getByTestId('copy-proposal-gke-ai-infrastructure-next-gen')
    ).toHaveAttribute('data-umami-event', 'Session: Copy Proposal');
    await page.getByTestId('session-format-select').selectOption('Workshop');
    const sessionsTracked = await page.evaluate(
      () =>
        (window as unknown as { __trackedUmami: Array<{ name: string; data?: Record<string, unknown> }> })
          .__trackedUmami
    );
    expect(sessionsTracked).toContainEqual({
      name: 'Session: Filter Format',
      data: { format: 'Workshop' },
    });

    await page.goto('/speaker/');
    await expect(page.getByTestId('copy-standard-bio-btn')).toHaveAttribute(
      'data-umami-event',
      'Speaker: Copy Bio'
    );
    await expect(page.getByTestId('download-photo-portrait-studio')).toHaveAttribute(
      'data-umami-download',
      'portrait-studio'
    );
  });

  test('12. Links Hub (/links/): Original Midnight Aurora Theme, QR Modal & Bottom Personal Site Button', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const failedLocalAssets: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('response', (res) => {
      const url = res.url();
      if (url.startsWith('http://localhost:') && res.status() >= 400) {
        failedLocalAssets.push(`${res.status()} ${url}`);
      }
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/links/');

    // Verify original Midnight Aurora theme canvas and ambient orbs remain intact
    const bodyBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(bodyBg).toBe('rgb(6, 9, 19)');
    await expect(page.locator('.aurora-bg')).toBeVisible();
    await expect(page.locator('.aurora-orb')).toHaveCount(3);

    // Verify profile header and loaded portrait image
    await expect(page.getByRole('heading', { level: 1, name: 'Enes Turan' })).toBeVisible();
    await expect(page.locator('#profile-headline')).toHaveText('Software Engineer at JumpCloud');
    await expect(page.locator('#profile-badges')).toContainText('Google Developer Expert');
    await expect(page.locator('#profile-location')).toContainText('Istanbul, Türkiye');
    const avatarLoaded = await page.locator('#profile-avatar').evaluate((img: HTMLImageElement) => {
      return img.complete && img.naturalWidth > 0;
    });
    expect(avatarLoaded).toBe(true);

    // Verify all 6 social link cards from turan-dock render cleanly
    const linkCards = page.locator('#links-list .link-card');
    await expect(linkCards).toHaveCount(6);
    await expect(linkCards.nth(0)).toContainText('LinkedIn');
    await expect(linkCards.nth(5)).toContainText('GitHub');

    // Verify canonical metadata points to /links/
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      'https://devenes.github.io/links/'
    );

    // Verify Quick Actions and QR modal render the updated /links/ canonical URL
    const quickActions = page.locator('#quick-actions');
    await expect(quickActions).toBeVisible();
    await page.locator('#open-qr-btn').click();
    const qrDialog = page.locator('#qr-dialog');
    await expect(qrDialog).toBeVisible();
    await expect(page.locator('#qr-code-mount svg')).toBeVisible();
    await expect(page.locator('#qr-url-display')).toHaveText('devenes.github.io/links');
    await expect(page.locator('#share-url-source')).toHaveValue('https://devenes.github.io/links/');
    await page.locator('#close-qr-btn').click();
    await expect(qrDialog).toBeHidden();

    // Verify Personal Site button sits at the bottom below Quick Actions and links to homepage
    const personalSiteBtn = page.locator('#personal-site-btn');
    await expect(personalSiteBtn).toBeVisible();
    await expect(personalSiteBtn).toContainText('Personal Site');
    await expect(personalSiteBtn).toHaveAttribute('href', '../');

    const quickActionsBox = await quickActions.boundingBox();
    const personalSiteBox = await personalSiteBtn.boundingBox();
    expect(quickActionsBox).not.toBeNull();
    expect(personalSiteBox).not.toBeNull();
    expect(personalSiteBox!.y).toBeGreaterThan(quickActionsBox!.y);

    // Verify mobile layout has zero horizontal overflow
    await page.setViewportSize({ width: 320, height: 700 });
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(hasOverflow).toBe(false);

    // Clicking Personal Site sends visitor to the main portfolio homepage
    await personalSiteBtn.click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId('metric-talks')).toBeVisible();

    expect(failedLocalAssets).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
