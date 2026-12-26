// Behavior checks in headless Chromium, each in a fresh browser profile (empty
// IndexedDB), acting as a user would where a form is involved. Covers fixes
// whose result can only be seen in the running web build. Playwright lives
// outside the repo; see `just ui-checks` (optionally: just ui-checks 326).
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import assert from 'node:assert';
import fs from 'node:fs';

const require = createRequire(process.env.PLAYWRIGHT_DIR + '/');
const { chromium } = require('playwright');

// Not 1420: `just dev` serves there, and this run must test its own src
const PORT = 1430;
const URL = `http://localhost:${PORT}`;
const ONLY = process.argv[2];
const READY_MS = 30000;
const ACTION_MS = 10000;
const TOAST_MS = 3000;
const SETTLE_MS = 500;
// Past DATE_STEP_HOLD_DELAY_MS, long enough for a few repeats
const STEP_HOLD_MS = 1200;
const BEST_MONTHS_MS = 60000;
// Long enough for one mirror's tile timeout, then the next mirror
const DSS_MS = 45000;
const MIN_ALTITUDE = 35;
const MIN_DARK_HOURS = 2;

const SITES = {
    'Test Site': { latitude: '38.9908', longitude: '-77.9664', elevation: '233', zone: 'America/New_York' },
    'Dark Site': { latitude: '-30.17', longitude: '-70.81', elevation: '2207', zone: 'America/Santiago' },
};

async function portInUse() {
    try { await fetch(URL); return true; } catch { return false; }
}

async function waitForServer() {
    for (let i = 0; i < 50; i++) {
        try { if ((await fetch(URL)).ok) return; } catch { /* not up yet */ }
        await new Promise(r => setTimeout(r, 200));
    }
    throw new Error('server did not start');
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

// Runs navigate (goto or reload) and waits until the app has finished
// starting `starts` times, Best Months it calculates at startup included
async function untilReady(page, navigate, starts = 1) {
    let started = 0;
    const ready = page.waitForEvent('console', {
        predicate: m => m.text().includes('Astryx initialized successfully') && ++started === starts, timeout: READY_MS,
    });
    await navigate();
    await ready;
    await page.evaluate(() => TutorialEngine._teardown());
}

// A page in a fresh profile. Confirm dialogs are answered from page.answers
// (true accepts, false dismisses; dismissed when empty) and recorded in
// page.dialogs; downloads are recorded in page.downloads.
async function freshApp(browser) {
    const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
    context.setDefaultTimeout(ACTION_MS);
    const page = await context.newPage();
    page.dialogs = [];
    page.answers = [];
    page.downloads = [];
    page.on('dialog', d => {
        page.dialogs.push(d.message());
        page.answers.shift() ? d.accept() : d.dismiss();
    });
    page.on('download', d => page.downloads.push(d.suggestedFilename()));
    // A fresh profile loads the target catalogue, then reloads and starts again
    await untilReady(page, () => page.goto(URL), 2);
    return page;
}

const reload = page => untilReady(page, () => page.reload());

const toast = (page, type, text) => page.locator(`.toast-${type}`, { hasText: text }).first().waitFor({ timeout: TOAST_MS });
const modalOpen = page => page.locator('#modal').evaluate(m => m.classList.contains('active'));
const modalClosed = page => page.waitForFunction(() => !document.getElementById('modal').classList.contains('active'));

// An item of the ⚙ or ? menu, through its submenu when it's in one (Issue #493)
async function openMenuItem(page, action) {
    const { button, submenu } = await page.evaluate(a => {
        const item = document.querySelector(`.system-menu [data-action="${a}"]`);
        const menu = item.closest('.system-menu');
        return { button: document.querySelector(`[aria-controls="${menu.id}"]`).id, submenu: item.closest('.menu-submenu')?.id ?? null };
    }, action);
    await page.click(`#${button}`);
    if (submenu) await page.click(`.system-menu [data-submenu="${submenu}"]`);
    await page.click(`.system-menu [data-action="${action}"]`);
}

async function pickDropdown(page, idPrefix, text) {
    await page.click(`#${idPrefix}-trigger`);
    await page.click(`#${idPrefix}-menu .astryx-dropdown-item:has-text("${text}")`);
}

// Fill Manage Locations' form as a new location and save; the dialog stays
// open either way (Issue #470)
async function fillLocation(page, name, site) {
    const { latitude, longitude, elevation, zone } = SITES[site];
    await page.click('#manage-location-clear-btn');
    await page.fill('#manage-location-name', name);
    await page.fill('#manage-time-zone', zone);
    await page.fill('#manage-latitude', latitude);
    await page.fill('#manage-longitude', longitude);
    await page.fill('#manage-elevation', elevation);
    await page.click('#manage-location-save-btn');
}

// Pick a saved location in Manage Locations' Location dropdown, by its exact name
async function pickLocation(page, name) {
    await page.click('#manage-location-pick-trigger');
    await page.locator('#manage-location-pick-menu .astryx-dropdown-item').getByText(name, { exact: true }).click();
}

// A save or delete that succeeds clears the form for a new location (Issue #470)
const locationFormCleared = page => page.waitForFunction(() =>
    document.getElementById('manage-location-name').value === '' && !document.getElementById('manage-location-name').readOnly);

async function closeModal(page) {
    await page.click('#modal-close');
    await modalClosed(page);
}

async function addLocations(page, ...names) {
    await openMenuItem(page, 'manage-locations');
    for (const name of names) {
        await fillLocation(page, name, name);
        await toast(page, 'success', name);
    }
    await closeModal(page);
}

async function selectLocation(page, name) {
    await pickDropdown(page, 'location-dropdown', name);
    await page.waitForTimeout(SETTLE_MS);
}

const calculateBestMonths = (page, name, minAltitude = MIN_ALTITUDE) =>
    page.evaluate(([n, alt, dark]) => BestMonths.calculateBestMonths(n, alt, dark), [name, minAltitude, MIN_DARK_HOURS]);

// Every target's Best Months fields for a location, from memory or from the
// database, as one string to compare
const bestMonthsSnapshot = (page, name, fromDb = false) => page.evaluate(async ([n, db]) => {
    const targets = db ? await DBManager.getAll(APP_CONFIG.STORES.TARGETS) : DataManager.getTargets();
    return JSON.stringify(targets.map(t => DataManager.PER_LOCATION_FIELDS.map(f => t[f]?.[n])));
}, [name, fromDb]);

const hasBestMonths = (page, name) => page.evaluate(n => UIManager.locationHasBestMonths(n), name);
const holdsAnyBestMonths = (page, name) => page.evaluate(async n => (await DBManager.getAll(APP_CONFIG.STORES.TARGETS))
    .some(t => DataManager.PER_LOCATION_FIELDS.some(f => t[f]?.[n] !== undefined)), name);

// F1's help open on the section titled `title` (Issue #496)
const helpTitled = (page, title) => page.waitForFunction(t => !document.getElementById('help-popup').hidden
    && document.getElementById('help-popup-title').textContent === t, title);

const openView = async (page, view) => {
    await page.click(`.nav-item[data-view="${view}"]`);
    await page.waitForTimeout(SETTLE_MS);
};

const pinTargets = (page, ...names) => page.evaluate(async list => {
    for (const name of list) await DataManager.pinTarget(DataManager.pinnedRecord(DataManager.getTarget(name)));
}, names);

// An Open-Meteo answer for every hour from two days back to nine days ahead, in the browser's zone
function forecastJson() {
    const time = [];
    const day = new Date();
    day.setDate(day.getDate() - 2);
    for (let d = 0; d < 12; d++, day.setDate(day.getDate() + 1)) {
        const date = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
        for (let h = 0; h < 24; h++) time.push(`${date}T${String(h).padStart(2, '0')}:00`);
    }
    const values = value => time.map(() => value);
    return { hourly: { time, cloudcover: values(20), cloudcover_low: values(10), cloudcover_mid: values(10),
        cloudcover_high: values(10), windspeed_10m: values(5), temperature_2m: values(10), dewpoint_2m: values(2),
        wind_speed_300hPa: values(40), wind_speed_250hPa: values(60), wind_speed_200hPa: values(50) } };
}

async function openEquipmentTab(page, tab) {
    await openMenuItem(page, 'manage-equipment');
    if (tab) await page.click(`[data-tab="${tab}"]`);
}

async function saveTelescope(page, name, focalLength) {
    await page.fill('#telescope-name', name);
    await page.fill('#telescope-focal-length', String(focalLength));
    await page.fill('#telescope-aperture', '80');
    await page.click('#equipment-save-telescope-btn');
    await page.waitForTimeout(SETTLE_MS);
}

async function saveSensor(page, name, resolutionX) {
    await page.fill('#sensor-name', name);
    await page.fill('#sensor-resolution-x', String(resolutionX));
    await page.fill('#sensor-resolution-y', '2822');
    await page.fill('#sensor-pixel-size-x', '2.4');
    await page.fill('#sensor-pixel-size-y', '2.4');
    await page.click('#equipment-save-sensor-btn');
    await page.waitForTimeout(SETTLE_MS);
}

const savedSettings = page => page.evaluate(() => ({
    dateFormat: SettingsManager.getSetting('dateFormat'),
    minAltitude: SettingsManager.getGlobalMinAltitude(),
    minSize: SettingsManager.getFilterMinSize(),
    maxMag: SettingsManager.getFilterMaxMag(),
}));

async function openSettings(page) {
    await openMenuItem(page, 'settings');
    // Settings shows one group at a time (Issue #365)
    await page.waitForSelector('#modal.active #settings-group-heading');
}

const showSettingsGroup = (page, group) => page.evaluate(g => UIManager.showSettingsGroup(g), group);

// Change the two dropdowns (DST Mode gave way to Date Format, Issue #368), type the sizes, Save
async function fillSettingsAndSave(page, { minSize = '', maxMag = '' }) {
    await showSettingsGroup(page, 'general');
    await page.click('#date-format-trigger');
    await page.click('#date-format-menu [data-value="ymd"]');
    await showSettingsGroup(page, 'targets');
    await page.click('#global-min-altitude-trigger');
    await page.click('#global-min-altitude-menu [data-value="20"]');
    await page.fill('#filter-min-size', minSize);
    await page.fill('#filter-max-mag', maxMag);
    await page.click('#modal-save-btn');
}

async function expectSettingsRejected(page, message, field, before) {
    await toast(page, 'error', message);
    assert.ok(await modalOpen(page), 'dialog stays open');
    assert.strictEqual(await page.evaluate(() => document.activeElement?.id), field, 'field focused');
    await page.click('#modal-close');
    assert.deepStrictEqual(await savedSettings(page), before, 'nothing saved');
    await reload(page);
    assert.deepStrictEqual(await savedSettings(page), before, 'nothing saved after a reload');
}

// Imaging Log projects 'Proj A'… with two sessions each; the first is
// Completed and in a program, so the Program Progress report links to it
const seedImagingLog = (page, count) => page.evaluate(async n => {
    const ids = [];
    for (let i = 0; i < n; i++) {
        const project = await ImagingLogManager.createProject({
            name: `Proj ${String.fromCharCode(65 + i)}`, targetDesignations: [`M ${i + 1}`], status: i === 0 ? 'Completed' : 'Planning',
        });
        for (const date of ['2026-09-01', '2026-09-02']) {
            await ImagingLogManager.createSession({ projectId: project.id, date, filter: 'L', subLength: 300, usedExposures: 10 });
        }
        ids.push(project.id);
    }
    await ImagingLogManager.createProgram({ name: 'Prog', targetDesignations: ['M 1'] });
    return ids;
}, count);

// Viewfinder on a target with a 480 mm telescope and a 4144 px sensor;
// counts the sky survey tile requests to each mirror in page.tileRequests
async function openViewfinder(page, target) {
    page.tileRequests = {};
    page.on('request', r => {
        if (!/\/Norder\d+\/Dir\d+\/Npix\d+\.jpg$/.test(r.url())) return;
        const host = new globalThis.URL(r.url()).host;
        page.tileRequests[host] = (page.tileRequests[host] ?? 0) + 1;
    });
    await openEquipmentTab(page);
    await saveTelescope(page, 'Test Refractor', 480);
    await page.click('[data-tab="sensors"]');
    await saveSensor(page, 'Test Sensor', 4144);
    await page.click('#modal-close');
    await page.evaluate(n => VisibilityTargets.changeCurrentTarget(DataManager.getTarget(n)), target);
    await openView(page, 'fov');
    await pickDropdown(page, 'fov-telescope', 'Test Refractor');
    await pickDropdown(page, 'fov-sensor', 'Test Sensor');
}

// The canvas can still be read back (Snapshot): images from another origin would taint it
const canvasReadable = page => page.evaluate(() => {
    try { return FOVCanvas.canvas.toDataURL('image/jpeg').length > 1000; } catch { return false; }
});

// A smaller target database served as the one on astryx.tools: the
// bundled CSV's first REMOTE_COUNT targets, a version newer than the stored
// one (Issue #344). The app only looks there on desktop, so the check turns
// that on and calls the startup offer itself.
const REMOTE_COUNT = 200;
const REMOTE_DATA = 'https://app.astryx.tools/data/';
async function serveRemoteTargets(page, { meta = {}, csv } = {}) {
    const bundled = JSON.parse(fs.readFileSync('src/data/targets-meta.json', 'utf8'));
    const lines = fs.readFileSync(`src/data/${bundled.filename}`, 'utf8').split(/\r?\n/);
    const body = csv ?? lines.slice(0, REMOTE_COUNT + 1).join('\n') + '\n';
    const remote = { format: bundled.format, filename: 'astryx-targets-test.csv', version: bundled.version + 1, count: REMOTE_COUNT, ...meta };
    page.remoteRequests = [];
    await page.route(`${REMOTE_DATA}**`, route => {
        const url = route.request().url();
        page.remoteRequests.push(url);
        // The CORS header src/_headers gives /data/ on Cloudflare
        const headers = { 'Access-Control-Allow-Origin': '*' };
        route.fulfill(url.includes('targets-meta.json')
            ? { headers, contentType: 'application/json', body: JSON.stringify(remote) }
            : { headers, contentType: 'text/csv', body });
    });
    return remote;
}

const targetState = page => page.evaluate(async () => ({
    count: (await DBManager.getAll(APP_CONFIG.STORES.TARGETS)).length,
    version: await DataManager.getTargetVersion(),
}));

// Run the desktop startup offer; resolves to its result, or to 'reloading'
// when it reloaded the page
const offerRemoteUpdate = page => page.evaluate(() => {
    DataManager.remoteTargetsEnabled = () => true;
    return App.offerRemoteTargetUpdate();
});

// ---------------------------------------------------------------------------
// Checks
// ---------------------------------------------------------------------------

const CHECKS = [
    {
        issue: 329, name: 'Settings: Min Target Size 0 is refused and nothing is saved',
        run: async page => {
            const before = await savedSettings(page);
            await openSettings(page);
            await fillSettingsAndSave(page, { minSize: '0' });
            await expectSettingsRejected(page, 'Min Target Size must be a number between 0.1 and 999', 'filter-min-size', before);
        },
    },
    {
        issue: 329, name: 'Settings: Limiting Magnitude 30 is refused and nothing is saved',
        run: async page => {
            const before = await savedSettings(page);
            await openSettings(page);
            await fillSettingsAndSave(page, { maxMag: '30' });
            await expectSettingsRejected(page, 'Limiting Magnitude must be a number between -5 and 20', 'filter-max-mag', before);
        },
    },
    {
        issue: 329, name: 'Settings: a valid Save keeps every change, and every location\'s Best Months follow the new Min Altitude without asking (#493)',
        run: async page => {
            await addLocations(page, 'Test Site', 'Dark Site');
            await selectLocation(page, 'Test Site');
            await calculateBestMonths(page, 'Test Site');
            await calculateBestMonths(page, 'Dark Site');
            const before = await savedSettings(page);
            await openSettings(page);
            await fillSettingsAndSave(page, { minSize: '1' });
            await toast(page, 'success', 'Settings saved successfully');
            assert.ok(!await modalOpen(page), 'dialog closed');
            await page.waitForFunction(() => ['Test Site', 'Dark Site'].every(n => SettingsManager.getBestMonthsAltitude(n) === 20)
                && !BestMonths.isCalculating, null, { timeout: BEST_MONTHS_MS * 2 });
            assert.deepStrictEqual(page.dialogs, [], 'nothing asked');
            const expected = { dateFormat: 'ymd', minAltitude: 20, minSize: 1, maxMag: before.maxMag };
            assert.deepStrictEqual(await savedSettings(page), expected);
            await reload(page);
            assert.deepStrictEqual(await savedSettings(page), expected, 'still saved after a reload');
        },
    },
    {
        issue: 326, name: 'Locations: adding a name that exists (any case or spaces) is refused; editing still saves',
        run: async page => {
            await addLocations(page, 'Test Site');
            await openMenuItem(page, 'manage-locations');
            await fillLocation(page, ' test SITE ', 'Dark Site');
            await toast(page, 'error', 'Location "Test Site" already exists');
            const locations = await page.evaluate(() => DataManager.getLocations());
            assert.deepStrictEqual(Object.keys(locations), ['Test Site']);
            assert.strictEqual(locations['Test Site'].latitude, 38.9908, 'existing location unchanged');

            await pickLocation(page, 'Test Site');
            await page.fill('#manage-elevation', '300');
            await page.click('#manage-location-save-btn');
            await locationFormCleared(page);
            await reload(page);
            assert.strictEqual(await page.evaluate(() => DataManager.getLocation('Test Site').elevation), 300, 'edit saved');
        },
    },
    {
        issue: 326, name: 'Equipment: re-saving a telescope or sensor name asks first, and No changes nothing',
        run: async page => {
            await openEquipmentTab(page);
            await saveTelescope(page, 'Test Refractor', 480);
            await saveTelescope(page, 'test refractor', 600);
            assert.match(page.dialogs.at(-1), /^Telescope "Test Refractor" already exists\. Replace it with these values\?$/);
            await page.click('[data-tab="sensors"]');
            await saveSensor(page, 'Test Sensor', 4144);
            await saveSensor(page, 'TEST SENSOR', 6248);
            assert.match(page.dialogs.at(-1), /^Sensor "Test Sensor" already exists\. Replace it with these values\?$/);
            await reload(page);
            const kept = await page.evaluate(() => ({ telescopes: DataManager.getTelescopes(), sensors: DataManager.getSensors() }));
            assert.deepStrictEqual(Object.keys(kept.telescopes), ['Test Refractor']);
            assert.strictEqual(kept.telescopes['Test Refractor'].focalLength, 480);
            assert.deepStrictEqual(Object.keys(kept.sensors), ['Test Sensor']);
            assert.strictEqual(kept.sensors['Test Sensor'].resolutionX, 4144);
        },
    },
    {
        issue: 326, name: 'Equipment: Yes replaces under the stored spelling, warning when a session used it',
        run: async page => {
            await openEquipmentTab(page);
            await saveTelescope(page, 'Test Refractor', 480);
            await page.click('[data-tab="sensors"]');
            await saveSensor(page, 'Test Sensor', 4144);
            await page.click('#modal-close');
            await page.evaluate(() => ImagingLogManager.createSession({ projectId: 1, date: '2026-10-17', telescope: 'Test Refractor' }));

            page.answers.push(true, true);
            await openEquipmentTab(page);
            await saveTelescope(page, 'test refractor', 600);
            assert.ok(page.dialogs.at(-1).includes('Imaging Log sessions that used "Test Refractor" will show the new values too'), 'in-use warning');
            await page.click('[data-tab="sensors"]');
            await saveSensor(page, 'test sensor', 6248);
            assert.ok(!page.dialogs.at(-1).includes('Imaging Log sessions'), 'no in-use warning for an unused sensor');
            await reload(page);
            const saved = await page.evaluate(() => ({ telescopes: DataManager.getTelescopes(), sensors: DataManager.getSensors() }));
            assert.deepStrictEqual(Object.keys(saved.telescopes), ['Test Refractor']);
            assert.strictEqual(saved.telescopes['Test Refractor'].focalLength, 600);
            assert.deepStrictEqual(Object.keys(saved.sensors), ['Test Sensor']);
            assert.strictEqual(saved.sensors['Test Sensor'].resolutionX, 6248);
        },
    },
    {
        issue: 504, name: 'Equipment: a filter saved again (any case) asks, then keeps its spelling and takes the new details',
        run: async page => {
            await openEquipmentTab(page, 'filters');
            await page.fill('#filter-name', 'Test Luminance');
            await page.click('#equipment-save-filter-btn');
            await toast(page, 'success', 'Test Luminance');
            page.answers.push(true);
            await page.fill('#filter-name', 'test LUMINANCE');
            await page.click('#filter-kind-dropdown-trigger');
            await page.click('#filter-kind-dropdown-menu [data-value="broadband"]');
            await page.click('#equipment-save-filter-btn');
            await page.waitForTimeout(SETTLE_MS);
            assert.match(page.dialogs.at(-1), /^Filter "Test Luminance" already exists\. Replace it with these values\?$/);
            await reload(page);
            assert.deepStrictEqual(await page.evaluate(() => DataManager.getFilters()), { 'Test Luminance': { kind: 'broadband' } });
        },
    },
    {
        issue: 504, name: 'Equipment: a multi-band filter keeps its bands, and Edit puts them back in the form',
        run: async page => {
            await openEquipmentTab(page, 'filters');
            await page.fill('#filter-name', 'Duo-Band');
            await page.click('#filter-kind-dropdown-trigger');
            await page.click('#filter-kind-dropdown-menu [data-value="multiband"]');
            const rows = page.locator('#filter-bands-list .filter-band-row');
            assert.strictEqual(await rows.count(), 2, 'two empty bands to start');
            for (const [i, line, fwhm] of [[0, 'Ha', '15'], [1, 'OIII', '35']]) {
                await rows.nth(i).locator('.astryx-dropdown-trigger').click();
                await rows.nth(i).locator(`[data-value="${line}"]`).click();
                await rows.nth(i).locator('.filter-band-fwhm').fill(fwhm);
            }
            await page.click('#equipment-save-filter-btn');
            await toast(page, 'success', 'Duo-Band');
            await reload(page);
            assert.deepStrictEqual(await page.evaluate(() => DataManager.getFilters()), {
                'Duo-Band': { kind: 'multiband', bands: [
                    { line: 'Ha', wavelengthNm: 656.3, fwhmNm: 15 },
                    { line: 'OIII', wavelengthNm: 500.7, fwhmNm: 35 },
                ] },
            });
            await openEquipmentTab(page, 'filters');
            await page.click('[data-action="edit-filter"][data-name="Duo-Band"]');
            assert.strictEqual(await page.inputValue('#filter-name'), 'Duo-Band');
            assert.strictEqual(await page.locator('#filter-bands-list .filter-band-wavelength').nth(1).inputValue(), '500.7');
        },
    },
    {
        issue: 455, name: 'Equipment: Export Filters and Sensors downloads both, keyed by name, with their details',
        run: async page => {
            await openEquipmentTab(page, 'filters');
            await page.fill('#filter-name', 'IR Cut');
            await page.click('#filter-kind-dropdown-trigger');
            await page.click('#filter-kind-dropdown-menu [data-value="broadband"]');
            await page.click('#equipment-save-filter-btn');
            await toast(page, 'success', 'IR Cut');
            const download = page.waitForEvent('download');
            await page.click('#equipment-export-btn');
            const file = await download;
            assert.strictEqual(file.suggestedFilename(), 'astryx-equipment.json');
            const exported = JSON.parse(fs.readFileSync(await file.path(), 'utf8'));
            assert.deepStrictEqual(Object.keys(exported).sort(), ['app', 'exported', 'filters', 'sensors', 'version']);
            assert.deepStrictEqual(exported.filters['IR Cut'], { kind: 'broadband' });
        },
    },
    {
        issue: 316, name: 'Deleting a location removes its Best Months in one write and keeps the other location\'s',
        run: async page => {
            await addLocations(page, 'Test Site', 'Dark Site');
            await calculateBestMonths(page, 'Test Site');
            await calculateBestMonths(page, 'Dark Site');
            const darkSite = await bestMonthsSnapshot(page, 'Dark Site', true);

            // The old code wrote each target on its own
            await page.evaluate(() => {
                window.__targetPuts = 0;
                const put = DBManager.put.bind(DBManager);
                DBManager.put = (store, item) => {
                    if (store === APP_CONFIG.STORES.TARGETS) window.__targetPuts++;
                    return put(store, item);
                };
            });
            page.answers.push(true);
            await openMenuItem(page, 'manage-locations');
            await pickLocation(page, 'Test Site');
            await page.click('#manage-location-delete-btn');
            await toast(page, 'success', 'Location "Test Site" deleted');
            assert.strictEqual(await page.evaluate(() => window.__targetPuts), 0, 'targets written one at a time');

            await reload(page);
            assert.deepStrictEqual(Object.keys(await page.evaluate(() => DataManager.getLocations())), ['Dark Site']);
            assert.ok(!await holdsAnyBestMonths(page, 'Test Site'), 'deleted location\'s Best Months left on targets');
            assert.strictEqual(await bestMonthsSnapshot(page, 'Dark Site', true), darkSite, 'other location\'s Best Months changed');
            assert.ok(await hasBestMonths(page, 'Dark Site'));
        },
    },
    {
        issue: 316, name: 'A failed Best Months clean-up leaves the location in place',
        run: async page => {
            await addLocations(page, 'Test Site');
            await calculateBestMonths(page, 'Test Site');
            const error = await page.evaluate(async () => {
                DBManager.putBulk = () => Promise.reject(new Error('write failed'));
                try { await DataManager.deleteLocation('Test Site'); return null; } catch (e) { return e.message; }
            });
            assert.strictEqual(error, 'write failed');
            await reload(page);
            assert.deepStrictEqual(Object.keys(await page.evaluate(() => DataManager.getLocations())), ['Test Site']);
            assert.ok(await hasBestMonths(page, 'Test Site'), 'Best Months kept');
        },
    },
    {
        issue: 339, name: 'A catalogue update recalculates Best Months for every location, the selected one first',
        run: async page => {
            await addLocations(page, 'Test Site', 'Dark Site');
            await calculateBestMonths(page, 'Test Site');
            await calculateBestMonths(page, 'Dark Site');
            await selectLocation(page, 'Dark Site');
            await page.evaluate(() => DataManager.setTargetVersion('1'));
            await page.addInitScript(() => {
                window.__recalculated = [];
                document.addEventListener('best-months-updated', e => window.__recalculated.push(e.detail.locationName));
            });

            // The app replaces the catalogue, then reloads itself and starts again
            await untilReady(page, () => page.reload(), 2);
            await page.waitForFunction(() => UIManager.locationHasBestMonths('Test Site') && UIManager.locationHasBestMonths('Dark Site'),
                null, { timeout: BEST_MONTHS_MS });
            assert.deepStrictEqual(await page.evaluate(() => [...window.__recalculated]), ['Dark Site', 'Test Site']);
            assert.notStrictEqual(await page.evaluate(() => DataManager.getTargetVersion()), '1', 'catalogue version updated');
        },
    },
    {
        issue: 339, name: 'A failed catalogue write leaves the previous catalogue and version',
        run: async page => {
            const before = await page.evaluate(async () => ({
                count: (await DBManager.getAll(APP_CONFIG.STORES.TARGETS)).length,
                version: await DataManager.getTargetVersion(),
            }));
            const error = await page.evaluate(async () => {
                // A record with no key fails partway through the write
                const targets = [...DataManager.getTargets().slice(0, 100), { name: 'no key' }];
                try { await DBManager.replaceTargets(targets, '999'); return null; } catch (e) { return String(e); }
            });
            assert.ok(error, 'write should fail');
            const after = await page.evaluate(async () => ({
                count: (await DBManager.getAll(APP_CONFIG.STORES.TARGETS)).length,
                version: await DataManager.getTargetVersion(),
            }));
            assert.deepStrictEqual(after, before);
        },
    },
    {
        issue: 307, name: 'Cancelling Best Months halfway leaves every target as it was',
        run: async page => {
            await addLocations(page, 'Test Site');
            await calculateBestMonths(page, 'Test Site');
            const before = await bestMonthsSnapshot(page, 'Test Site');
            const result = await page.evaluate(([alt, dark]) => BestMonths.calculateBestMonths('Test Site', alt, dark, (done, total) => {
                if (done >= total / 2) BestMonths.cancelCalculation();
            }), [60, MIN_DARK_HOURS]);
            assert.strictEqual(result.cancelled, true);
            assert.strictEqual(await page.evaluate(() => BestMonths.isCalculating), false, 'still calculating');
            assert.strictEqual(await bestMonthsSnapshot(page, 'Test Site'), before, 'targets changed in memory');
            assert.strictEqual(await bestMonthsSnapshot(page, 'Test Site', true), before, 'targets changed in the database');
            assert.strictEqual(await page.evaluate(() => SettingsManager.getBestMonthsAltitude('Test Site')), MIN_ALTITUDE);
        },
    },
    {
        issue: 307, name: 'A failed Best Months run leaves every target as it was and doesn\'t stay running',
        run: async page => {
            await addLocations(page, 'Test Site');
            await calculateBestMonths(page, 'Test Site');
            const before = await bestMonthsSnapshot(page, 'Test Site');
            const error = await page.evaluate(async ([alt, dark]) => {
                DBManager.putBulk = () => Promise.reject(new Error('write failed'));
                try { await BestMonths.calculateBestMonths('Test Site', alt, dark); return null; } catch (e) { return e.message; }
            }, [60, MIN_DARK_HOURS]);
            assert.strictEqual(error, 'write failed');
            assert.strictEqual(await page.evaluate(() => BestMonths.isCalculating), false, 'still calculating');
            assert.strictEqual(await bestMonthsSnapshot(page, 'Test Site'), before, 'targets changed');
            assert.strictEqual(await page.evaluate(() => SettingsManager.getBestMonthsAltitude('Test Site')), MIN_ALTITUDE);
        },
    },
    {
        issue: 307, name: 'Cancelling an All Locations run stops it and leaves the locations as they were',
        run: async page => {
            await addLocations(page, 'Test Site', 'Dark Site');
            await calculateBestMonths(page, 'Test Site');
            const before = await bestMonthsSnapshot(page, 'Test Site');
            const result = await page.evaluate(([alt, dark]) => BestMonths.calculateBestMonthsForAllLocations(alt, dark, p => {
                if (p.phase === 'target' && p.processedTargets === 1000) BestMonths.cancelCalculation();
            }), [60, MIN_DARK_HOURS]);
            assert.strictEqual(result.cancelled, true);
            assert.strictEqual(await page.evaluate(() => BestMonths.isCalculating), false, 'still calculating');
            assert.strictEqual(await bestMonthsSnapshot(page, 'Test Site'), before);
            assert.ok(!await hasBestMonths(page, 'Dark Site'));
        },
    },
    {
        issue: 312, name: 'Web auto-backup downloads a file, says to check Downloads, and keeps the link long enough',
        run: async page => {
            await page.evaluate(() => {
                window.__revokedAfterMs = [];
                const started = performance.now();
                const revoke = URL.revokeObjectURL.bind(URL);
                URL.revokeObjectURL = url => { window.__revokedAfterMs.push(performance.now() - started); revoke(url); };
            });
            await page.evaluate(() => BackupManager.executeAutoBackup());
            await toast(page, 'success', 'Auto-backup downloaded: check your Downloads folder');
            await page.waitForTimeout(SETTLE_MS);
            assert.ok(page.downloads.some(name => name.endsWith('.zip')), `downloads: ${page.downloads}`);
            assert.deepStrictEqual(await page.evaluate(() => [...window.__revokedAfterMs]), [], 'download link revoked at once');
        },
    },
    {
        issue: 325, name: 'To Do chart: a pinned target\'s bar shows 📌, in both chart layouts',
        run: async page => {
            await page.addInitScript(() => {
                window.__drawn = [];
                const fillText = CanvasRenderingContext2D.prototype.fillText;
                CanvasRenderingContext2D.prototype.fillText = function (text, ...rest) {
                    window.__drawn.push(String(text));
                    return fillText.call(this, text, ...rest);
                };
            });
            await reload(page);
            await addLocations(page, 'Test Site');
            await selectLocation(page, 'Test Site');
            await page.evaluate(async () => {
                for (const name of ['M 31', 'M 45']) {
                    const [t] = DataManager.searchTargets(name);
                    await ToDoManager.addToToDoList(t.object);
                }
                const [m31] = DataManager.searchTargets('M 31');
                await DataManager.pinTarget(DataManager.pinnedRecord(m31));
            });
            await page.click('.nav-item[data-view="todo"]');
            await page.waitForTimeout(SETTLE_MS);
            if ((await page.locator('#toggle-rise-chart').textContent()).includes('Chart')) await page.click('#toggle-rise-chart');
            // Picking the sort already chosen doesn't redraw; the view opens on Rise Time
            for (const sort of ['type', 'month', 'rise']) {
                await page.evaluate(() => { window.__drawn = []; });
                await page.click('#todo-sort-trigger');
                await page.click(`#todo-sort-menu [data-value="${sort}"]`);
                await page.waitForTimeout(SETTLE_MS);
                const drawn = await page.evaluate(() => [...window.__drawn]);
                assert.ok(drawn.some(t => t.startsWith('📌 M 31')), `${sort}: pinned label; drew ${drawn.slice(0, 20).join(' | ')}`);
                assert.ok(drawn.some(t => t.startsWith('M 45')), `${sort}: unpinned label`);
                assert.ok(!drawn.some(t => t.startsWith('📌 M 45')), `${sort}: unpinned target marked`);
            }
        },
    },
    {
        issue: 327, name: 'Tutorials: one click on Resume starts the in-progress tutorial once, and Start starts Getting Started once',
        run: async page => {
            // Three tutorials left partway, as exit() leaves them, each updating the menu
            for (const id of ['admin-tools', 'backup-restore', 'daily-visibility']) {
                await page.evaluate(async t => {
                    await TutorialEngine._saveProgress(t, 1);
                    UIManager.updateTutorialMenuItems(await TutorialManager.findInProgressTutorial());
                }, id);
                await page.waitForTimeout(SETTLE_MS);
            }
            await page.evaluate(() => {
                window.__started = [];
                TutorialEngine.start = id => window.__started.push(id);
            });
            await page.click('#help-menu-btn');
            assert.strictEqual(await page.locator('#resume-tutorial-label').textContent(), 'Daily Visibility', 'it names the tutorial (Issue #493)');
            assert.match(await page.locator('#resume-tutorial-item').innerText(), /Resume tutorial\s*\n\s*Daily Visibility$/, 'on two lines (Issue #493)');
            await page.click('#resume-tutorial-item');
            assert.deepStrictEqual(await page.evaluate(() => [...window.__started]), ['daily-visibility']);
            await openMenuItem(page, 'start-tutorial');
            assert.deepStrictEqual(await page.evaluate(() => [...window.__started]), ['daily-visibility', 'getting-started']);
        },
    },
    {
        issue: 327, name: 'Tutorials: Resume from another view asks for the click into the tutorial\'s view, then returns to the saved step',
        run: async page => {
            // Sequence Planner tutorial left at its Observation Date step, Target Selection showing
            await page.evaluate(async () => {
                const saved = TUTORIAL_REGISTRY.tutorials['sequence-planner'].steps.findIndex(s => s.id === 'date');
                await TutorialEngine._saveProgress('sequence-planner', saved);
                UIManager.updateTutorialMenuItems(await TutorialManager.findInProgressTutorial());
            });
            await page.waitForTimeout(SETTLE_MS);
            await page.click('#help-menu-btn');
            await page.click('#resume-tutorial-item');
            await page.waitForSelector('.tutorial-callout-title:text-is("Open Sequence Planner")');
            await page.click('#sidebar-sequence-planner');
            await page.waitForSelector('.tutorial-callout-title:text-is("Observation Date")');
            assert.ok(await page.isVisible('#seq-plan-date'), 'on the Sequence Planner');
        },
    },
    {
        issue: 328, name: 'Target Selection: no matches hides Create Imaging Program and Send to Optimizer',
        run: async page => {
            await openView(page, 'target-select');
            assert.ok(await page.isVisible('#send-to-optimizer-btn'), 'Send shown with results');
            // The To Do List is empty in a fresh profile
            await page.click('input[name="target-filter-scope"][value="todo"]');
            await page.waitForTimeout(SETTLE_MS);
            assert.strictEqual(await page.textContent('#target-filter-results-count'), 'No targets match filters');
            assert.ok(await page.isHidden('#send-to-optimizer-btn'), 'Send to Optimizer hidden');
            assert.ok(await page.isHidden('#create-imaging-program-btn'), 'Create Imaging Program hidden');
            assert.strictEqual(await page.evaluate(() => TargetFilter.allResults.length), 0, 'previous results kept');
        },
    },
    {
        issue: 478, name: 'Target Selection: a name search keeps the filters and lists the matches within them; Show all lifts the limits and keeps the catalogs and types',
        run: async page => {
            const crab = ['M 1']; // its twins NGC 1952, Sh 2-244 and SNR G184.6-05.8 as one row (#491)
            const shown = () => page.evaluate(() => TargetFilter.allResults.map(t => t.object).sort());
            const settle = async () => page.waitForTimeout(await page.evaluate(() => APP_CONFIG.SEARCH_DEBOUNCE_MS) + SETTLE_MS);
            await openView(page, 'target-select');
            await page.click('#target-filter-catalog-trigger');
            assert.ok(await page.$eval('#target-filter-catalog-menu', m => m.scrollHeight <= m.clientHeight),
                'every catalog, vdB included, shows without scrolling');
            await page.click('#catalog-select-none');
            for (const catalogue of ['Messier', 'NGC', 'Sharpless', 'SNR']) await page.check(`#catalog-${catalogue}`);
            await page.keyboard.press('Escape');
            await page.click('#target-filter-type-trigger');
            await page.click('#type-select-none');
            await page.check('#type-SNREM');
            await page.keyboard.press('Escape');

            await page.fill('#target-name', 'crab');
            await settle();
            assert.deepStrictEqual(await shown(), crab, 'the Crab within the filters');
            assert.ok(await page.isChecked('#catalog-Messier') && !(await page.isChecked('#catalog-Caldwell')), 'the filters kept');
            assert.ok(await page.isHidden('#target-filter-hidden-matches'), 'nothing hidden');

            await page.fill('#target-filter-size', '10');
            await settle();
            assert.deepStrictEqual(await shown(), [], 'the search ran again within the limit');
            assert.strictEqual(await page.inputValue('#target-name'), 'crab', 'the search box kept');
            assert.strictEqual(await page.textContent('#target-filter-hidden-count'), '1 more match outside the limits');

            await page.click('#target-filter-show-all-btn');
            await settle();
            assert.deepStrictEqual(await shown(), crab, 'Show all lists them');
            assert.strictEqual(await page.inputValue('#target-filter-size'), '', 'no size limit');
            assert.ok(await page.isChecked('#catalog-Messier') && !(await page.isChecked('#catalog-Caldwell')), 'the catalogs kept');
            assert.ok(await page.isChecked('#type-SNREM') && !(await page.isChecked('#type-GALXY')), 'the types kept');
            assert.ok(await page.isHidden('#target-filter-hidden-matches'));
        },
    },
    {
        issue: 308, name: 'Daily Visibility: a forecast that arrives late never replaces the newer location\'s strip',
        run: async page => {
            await addLocations(page, 'Test Site', 'Dark Site');
            await selectLocation(page, 'Test Site');
            const held = {};
            await page.route('**/api.open-meteo.com/**', route => {
                held[new globalThis.URL(route.request().url()).searchParams.get('latitude')] = route;
            });
            await openView(page, 'daily-visibility');
            await page.waitForFunction(() => document.getElementById('timeline-container'));
            assert.ok(held[SITES['Test Site'].latitude], 'Test Site forecast requested');
            await selectLocation(page, 'Dark Site');
            assert.ok(held[SITES['Dark Site'].latitude], 'Dark Site forecast requested');
            await held[SITES['Dark Site'].latitude].fulfill({ json: forecastJson() });
            await page.waitForSelector('#timeline-container .cloud-cover-strip');
            await held[SITES['Test Site'].latitude].fulfill({ status: 500 });
            await page.waitForTimeout(SETTLE_MS);
            assert.strictEqual(await page.locator('#timeline-container .cloud-unavailable').count(), 0, 'late Test Site answer shown');
            assert.strictEqual(await page.locator('#timeline-container .cloud-cover-strip').count(), 1);
        },
    },
    {
        issue: 500, name: 'Daily Visibility: the Jet Stream row names the upper-wind level, from the same forecast request',
        run: async page => {
            await addLocations(page, 'Test Site');
            await selectLocation(page, 'Test Site');
            const requests = [];
            await page.route('**/api.open-meteo.com/**', route => {
                requests.push(route.request().url());
                route.fulfill({ json: forecastJson() });
            });
            await openView(page, 'daily-visibility');
            await page.waitForSelector('#timeline-container .cloud-cover-strip');
            assert.strictEqual(requests.length, 1, 'one request');
            assert.match(requests[0], /wind_speed_250hPa/);
            // 60 mph, about 27 m/s, all night
            assert.deepStrictEqual(await page.locator('#cloud-cover-strip .jet-segment').allTextContents(), ['Moderate']);
            assert.strictEqual(await page.getAttribute('#cloud-cover-strip .cloud-band-jet', 'data-tooltip-key'), 'dv_jet');
        },
    },
    {
        issue: 330, name: 'Sequence Planner: exposures typed in two rows quickly are both kept; unpinning all empties the plan',
        run: async page => {
            await addLocations(page, 'Test Site');
            await selectLocation(page, 'Test Site');
            await pinTargets(page, 'M 31', 'M 45');
            await openView(page, 'seqplan');
            await page.waitForSelector('[id="exposure-M 45"]');
            await page.fill('[id="exposure-M 31"]', '120');
            await page.fill('[id="exposure-M 45"]', '180');
            await page.waitForFunction(() => SettingsManager.getSeqPlanExposure('M 31') === 120 && SettingsManager.getSeqPlanExposure('M 45') === 180)
                .catch(async () => assert.fail(`exposures kept: ${await page.evaluate(() => [SettingsManager.getSeqPlanExposure('M 31'), SettingsManager.getSeqPlanExposure('M 45')])}`));

            await page.evaluate(async () => {
                for (const pin of DataManager.getPinnedTargets().slice()) await DataManager.unpinTarget(pin.name);
            });
            await page.waitForTimeout(await page.evaluate(() => APP_CONFIG.SEQ_PLAN_REGENERATE_DELAY_MS) + SETTLE_MS);
            assert.strictEqual(await page.evaluate(() => SeqPlanView.calculatedResults.length), 0, 'unpinned targets still planned');
            assert.strictEqual((await page.textContent('#seq-plan-results')).trim(), '', 'old plan still shown');
            assert.strictEqual((await page.textContent('#seq-plan-target-list')).trim(), 'No plan');
        },
    },
    {
        issue: 485, name: 'Sequence Planner: the plan is as left after visiting another view; a pin change or Reset & Optimize makes a new one',
        run: async page => {
            await addLocations(page, 'Test Site');
            await selectLocation(page, 'Test Site');
            await pinTargets(page, 'M 31', 'M 45');
            await openView(page, 'seqplan');
            await page.waitForSelector('[id="slider-M 45"]');
            const settle = async () => page.waitForTimeout(await page.evaluate(() => APP_CONFIG.SEQ_PLAN_REGENERATE_DELAY_MS) + SETTLE_MS);
            const plan = () => page.evaluate(() => ({
                order: SeqPlanView.calculatedResults.map(t => t.targetId),
                shares: SeqPlanView.calculatedResults.map(t => Math.round(t.allocatedPercent)),
                shown: [...document.querySelectorAll('.seq-plan-slider')].map(s => Number(s.value)),
                minAltitude: document.getElementById('seq-plan-min-altitude-label').textContent,
            }));

            // A share and the minimum altitude moved off their defaults
            await page.evaluate(() => SeqPlanView.handleSliderChange(SeqPlanView.calculatedResults[0].targetId, 70));
            await pickDropdown(page, 'seq-plan-min-altitude', '20°');
            await settle();
            await page.evaluate(() => SeqPlanView.handleSliderChange(SeqPlanView.calculatedResults[0].targetId, 70));
            const before = await plan();
            assert.strictEqual(before.shares[0], 70, 'share set');

            await openView(page, 'target-select');
            await openView(page, 'seqplan');
            await page.waitForSelector('[id="slider-M 45"]');
            await settle();
            assert.deepStrictEqual(await plan(), before, 'plan changed by leaving and coming back');
            assert.strictEqual(await page.locator('#seq-plan-min-altitude-trigger.altitude-override-active').count(), 1, 'override styling');

            // Reset & Optimize starts again
            await page.click('#seq-plan-reset-btn');
            await page.waitForTimeout(SETTLE_MS);
            assert.notDeepStrictEqual((await plan()).shares, before.shares, 'Reset & Optimize kept the shares');

            // A pin change makes a new plan, whatever was kept
            await page.evaluate(() => SeqPlanView.handleSliderChange(SeqPlanView.calculatedResults[0].targetId, 70));
            await openView(page, 'target-select');
            await pinTargets(page, 'M 42');
            await openView(page, 'seqplan');
            await page.waitForSelector('[id="slider-M 42"]');
            await settle();
            assert.strictEqual((await plan()).order.length, 3, 'the new pin is planned');
            assert.ok((await plan()).shares.every(p => p > 20), 'shares not made afresh');
        },
    },
    {
        issue: 333, name: 'Yearly Observability: a reload uses the catalogue\'s record and Settings\' Min Altitude',
        run: async page => {
            await addLocations(page, 'Test Site');
            await selectLocation(page, 'Test Site');
            await page.evaluate(async () => {
                SettingsManager.settings.globalMinAltitude = 20;
                await SettingsManager.saveSettings();
                // Saved the old way: the whole record, with a Best Month that has since changed
                const m31 = DataManager.getTarget('M 31');
                localStorage.setItem('lastSelectedTarget', JSON.stringify({ ...m31, bestMonth: { 'Test Site': 1 } }));
            });
            // A goto that only changes the hash doesn't reload
            await page.evaluate(() => { location.hash = '#yearly-observability'; });
            await untilReady(page, () => page.reload());
            await page.waitForTimeout(SETTLE_MS);
            assert.strictEqual(await page.locator('.toast-error').count(), 0, 'error toast');
            assert.strictEqual(await page.textContent('#yo-min-alt-label'), '20°');
            assert.ok(await page.evaluate(() => YearlyObservabilityView.currentTarget === DataManager.getTarget('M 31')), 'a stale copy');
            assert.ok(await page.evaluate(() => localStorage.getItem('lastSelectedTarget') === null), 'old key kept');
        },
    },
    {
        issue: 379, name: 'Yearly Observability: Back after changing the target elsewhere shows the current target',
        run: async page => {
            await addLocations(page, 'Test Site');
            await selectLocation(page, 'Test Site');
            await page.evaluate(() => VisibilityTargets.setCurrentTarget(DataManager.getTarget('M 31')));
            await openView(page, 'yearly-observability');
            assert.match(await page.textContent('#yo-target-name'), /^M 31\b/);
            await openView(page, 'target-select');
            await page.evaluate(() => VisibilityTargets.setCurrentTarget(DataManager.getTarget('M 42')));
            await page.goBack();
            await page.waitForTimeout(SETTLE_MS);
            assert.match(await page.textContent('#yo-target-name'), /^M 42\b/, 'cached graph of the old target');
        },
    },
    {
        issue: 337, name: 'A location named with quotes and HTML characters shows literally and can be edited and deleted',
        run: async page => {
            const name = 'A "q" & <b>';
            await openMenuItem(page, 'manage-locations');
            await fillLocation(page, name, 'Test Site');
            await toast(page, 'success', name);
            await pickLocation(page, name);
            assert.strictEqual(await page.textContent('#manage-location-pick-label'), name, 'name shown literally');
            assert.strictEqual(await page.textContent('#location-form-title'), `Editing "${name}"`, 'heading shows the name literally');
            assert.strictEqual(await page.inputValue('#manage-location-name'), name);
            await page.fill('#manage-elevation', '300');
            await page.click('#manage-location-save-btn');
            await locationFormCleared(page);
            assert.strictEqual(await page.evaluate(n => DataManager.getLocation(n)?.elevation, name), 300, 'edit saved');

            page.answers.push(true);
            await pickLocation(page, name);
            await page.click('#manage-location-delete-btn');
            await toast(page, 'success', 'deleted');
            await reload(page);
            assert.deepStrictEqual(Object.keys(await page.evaluate(() => DataManager.getLocations())), []);
        },
    },
    {
        issue: 314, name: 'Imaging Log: the project dialog\'s target search lists at most its limit, once typing pauses',
        run: async page => {
            await openView(page, 'imaging-log');
            await page.evaluate(() => ImagingLogView.showProjectModal());
            await page.locator('#project-target-search').pressSequentially('ng');
            assert.strictEqual(await page.locator('.target-search-result').count(), 0, 'searched before typing paused');
            await page.waitForTimeout(await page.evaluate(() => APP_CONFIG.SEARCH_DEBOUNCE_MS) + SETTLE_MS);
            assert.strictEqual(await page.locator('.target-search-result').count(), await page.evaluate(() => APP_CONFIG.PROJECT_TARGET_SEARCH_LIMIT));
        },
    },
    {
        issue: 334, name: 'Imaging Log: the project list reads projects and sessions once, however many projects',
        run: async page => {
            await seedImagingLog(page, 5);
            await openView(page, 'imaging-log');
            const reads = await page.evaluate(async () => {
                const getAll = DBManager.getAll;
                let count = 0;
                DBManager.getAll = (...args) => { count++; return getAll.apply(DBManager, args); };
                try { await ImagingLogView.renderProjectList(); } finally { DBManager.getAll = getAll; }
                return count;
            });
            assert.strictEqual(reads, 2);
            // The list hides Completed projects at first
            assert.strictEqual(await page.locator('.project-card').count(), 4);
            assert.strictEqual(await page.locator('.project-card-meta span', { hasText: 'Sessions: 2' }).count(), 4, 'each card\'s sessions');
            assert.strictEqual(await page.locator('.project-card-meta', { hasText: 'L: 1.7h' }).count(), 4, 'each card\'s integration');
        },
    },
    {
        issue: 334, name: 'Imaging Log: typing in the project search renders once, for the final text',
        run: async page => {
            await seedImagingLog(page, 5);
            await openView(page, 'imaging-log');
            await page.evaluate(() => {
                const render = ImagingLogView.renderProjectList;
                window.projectRenders = 0;
                ImagingLogView.renderProjectList = function (...args) { window.projectRenders++; return render.apply(this, args); };
            });
            await page.locator('#imaging-log-project-search').pressSequentially('Proj C');
            await page.waitForTimeout(await page.evaluate(() => APP_CONFIG.SEARCH_DEBOUNCE_MS) + SETTLE_MS);
            assert.strictEqual(await page.evaluate(() => window.projectRenders), 1);
            assert.deepStrictEqual(await page.locator('.project-card-title').allInnerTexts().then(t => t.map(s => s.replace('🔗', '').trim())), ['Proj C']);
        },
    },
    {
        issue: 334, name: 'Imaging Log: a project link in Program Progress opens the Projects tab with its sessions shown',
        run: async page => {
            const [id] = await seedImagingLog(page, 3);
            await openView(page, 'imaging-log');
            await page.locator('#imaging-log-project-search').fill('Proj B');
            await page.click('.imaging-log-tab-btn[data-tab="reports"]');
            await page.click('#report-program-progress summary');
            await page.click(`[data-action="navigate-to-project"][data-project-id="${id}"]`);
            await page.waitForSelector(`#project-sessions-${id}.expanded`);
            assert.ok(await page.isVisible(`.project-card[data-project-id="${id}"]`), 'project shown');
            assert.strictEqual(await page.inputValue('#imaging-log-project-search'), '', 'search cleared');
            assert.ok(await page.isVisible(`#add-session-btn-${id}`), 'Add Session shown');
        },
    },
    {
        issue: 318, name: 'Best Months: All Locations progress shows a name with & and < literally, with the time remaining, and a full bar reading Saving results while it saves',
        run: async page => {
            const name = 'A&B <test>';
            await openMenuItem(page, 'manage-locations');
            await fillLocation(page, name, 'Test Site');
            await toast(page, 'success', name);
            await closeModal(page);
            await page.waitForFunction(() => !BestMonths.isCalculating, null, { timeout: BEST_MONTHS_MS });
            // What the progress shows when the save starts
            await page.evaluate(() => {
                const write = DataManager.bulkUpdateTargets.bind(DataManager);
                DataManager.bulkUpdateTargets = targets => {
                    window.atSave = {
                        width: document.querySelector('#best-months-progress-bar').style.width,
                        eta: document.querySelector('.best-months-progress-eta').textContent,
                    };
                    return write(targets);
                };
            });
            await openMenuItem(page, 'calculate-best-months');
            await pickDropdown(page, 'best-months-location', 'All Locations');
            await page.click('#best-months-calculate');
            const detail = page.locator('#best-months-progress-text .best-months-progress-detail');
            await detail.filter({ hasText: 'Processing' }).waitFor();
            assert.strictEqual(await page.textContent('.best-months-progress-title'), `Location 1 of 1: ${name}`);
            assert.match(await page.textContent('.best-months-progress-eta'), /^Est\. remaining: \d+(m \d+)?s$/);
            assert.strictEqual(await page.locator('#best-months-progress-text test').count(), 0, 'name read as HTML');
            await page.waitForFunction(() => !BestMonths.isCalculating, null, { timeout: BEST_MONTHS_MS });
            assert.deepStrictEqual(await page.evaluate(() => window.atSave), { width: '100%', eta: 'Saving results...' });
        },
    },
    {
        issue: 342, name: 'Viewfinder: Actual and Wider show the DSS image built from mirror tiles, and Snapshot can read the canvas',
        run: async page => {
            await openViewfinder(page, 'M 42');
            await page.waitForFunction(() => FOVCanvas.dssImage, null, { timeout: DSS_MS });
            const mirrors = await page.evaluate(() => APP_CONFIG.APIS.DSS_HIPS_MIRRORS.map(m => new URL(m.url).host));
            assert.deepStrictEqual(Object.keys(page.tileRequests), [mirrors[0]], 'tiles from the first mirror only');
            assert.ok(await canvasReadable(page), 'canvas readable');
            const size = await page.evaluate(() => [FOVCanvas.dssImage.naturalWidth, FOVCanvas.dssImage.naturalHeight]);
            assert.strictEqual(size[0], size[1], 'Actual image is square');
            await page.click('#fov-mode-toggle [data-mode="larger"]');
            await page.waitForFunction(() => FOVCanvas.largeImage, null, { timeout: DSS_MS });
            assert.ok(await canvasReadable(page), 'canvas readable in Wider');
            const cached = await page.evaluate(async () => (await DBManager.getAll(APP_CONFIG.STORES.DSS_CACHE))
                .map(e => e.id.endsWith(APP_CONFIG.DSS_LARGE_KEY_SUFFIX) ? 'Wider' : 'Actual').sort());
            assert.deepStrictEqual(cached, ['Actual', 'Wider'], 'each image cached on its own tier');
            assert.strictEqual(await page.locator('.toast-error').count(), 0, 'no error toast');
        },
    },
    {
        issue: 536, name: 'Viewfinder: Wider without the DSS image: the frame drags over a black sky, and ticking or unticking the image leaves it there',
        async run(page) {
            await openViewfinder(page, 'M 42');
            await page.waitForFunction(() => FOVCanvas.dssImage, null, { timeout: DSS_MS });
            const center = () => page.textContent('#fov-center-coords');
            const start = await center();
            await page.uncheck('#fov-show-dss');
            await page.click('#fov-mode-toggle [data-mode="larger"]');
            const box = () => page.evaluate(() => {
                const r = FOVCanvas.canvas.getBoundingClientRect();
                const b = FOVCanvas.dragBox;
                return [r.left + b.x + b.width / 2, r.top + b.y + b.height / 2];
            });
            await page.locator('#fov-canvas').scrollIntoViewIfNeeded();
            const [x, y] = await box();
            await page.mouse.move(x, y);
            await page.mouse.down();
            await page.mouse.move(x + 70, y - 50, { steps: 4 });
            await page.mouse.up();
            const dragged = await center();
            assert.notStrictEqual(dragged, start);

            // The sky's brightest pixel in the corner, away from the frame, N and any circles
            const corner = () => page.evaluate(() => Math.max(...FOVCanvas.ctx.getImageData(0, FOVCanvas.canvas.height - 40, 40, 40).data.filter((_, i) => i % 4 < 3)));
            const black = await corner();
            await page.check('#fov-show-dss');
            await page.waitForFunction(() => FOVCanvas.largeImage, null, { timeout: DSS_MS });
            assert.strictEqual(await center(), dragged, 'the image leaves the frame where it is');
            assert.notStrictEqual(await corner(), black, 'the image is drawn');

            await page.uncheck('#fov-show-dss');
            await page.fill('#fov-rotation-input', '30');
            assert.strictEqual(await corner(), black, 'the unticked image stays away');
            assert.strictEqual(await center(), dragged);
            assert.ok(await page.locator('#fov-mode-toggle [data-mode="larger"].active').count(), 'still in Wider');

            await page.click('#fov-mode-toggle [data-mode="actual"]');
            assert.strictEqual(await center(), dragged, 'Actual opens where the frame was left');
        },
    },
    {
        issue: 537, name: 'Viewfinder: Wider shows the sky turned as Actual does, its corners filled, and turning the camera keeps a dragged frame on its place',
        async run(page) {
            await openViewfinder(page, 'M 42');
            await page.waitForFunction(() => FOVCanvas.dssImage, null, { timeout: DSS_MS });
            await page.fill('#fov-rotation-input', '-161');
            // The frame's sky on a coarse grid, less its mean: Actual's canvas, or the middle third of Wider's
            const sky = third => page.evaluate(third => {
                const { canvas } = FOVCanvas;
                const [w, h] = third ? [canvas.width / 3, canvas.height / 3] : [canvas.width, canvas.height];
                const small = Object.assign(document.createElement('canvas'), { width: 24, height: 16 }).getContext('2d');
                small.drawImage(canvas, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h, 0, 0, 24, 16);
                const data = small.getImageData(0, 0, 24, 16).data;
                const light = Array.from({ length: 384 }, (_, i) => data[4 * i] + data[4 * i + 1] + data[4 * i + 2]);
                const mean = light.reduce((sum, v) => sum + v) / light.length;
                return light.map(v => v - mean);
            }, third);
            const alike = (a, b) => {
                const dot = (p, q) => p.reduce((sum, v, i) => sum + v * q[i], 0);
                return dot(a, b) / Math.sqrt(dot(a, a) * dot(b, b));
            };
            const actual = await sky(false);
            await page.click('#fov-mode-toggle [data-mode="larger"]');
            await page.waitForFunction(() => FOVCanvas.largeImage, null, { timeout: DSS_MS });
            const wider = await sky(true);
            assert.ok(alike(actual, wider) > 0.8, `the same way up: ${alike(actual, wider)}`);
            assert.ok(alike(actual, [...wider].reverse()) < alike(actual, wider));
            const corner = await page.evaluate(() => Math.max(...FOVCanvas.ctx.getImageData(2, 2, 40, 40).data.filter((_, i) => i % 4 < 3)));
            assert.ok(corner > 0, 'the corner has sky');

            const center = () => page.textContent('#fov-center-coords');
            await page.locator('#fov-canvas').scrollIntoViewIfNeeded();
            const box = await page.locator('#fov-canvas').boundingBox();
            await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
            await page.mouse.down();
            await page.mouse.move(box.x + box.width / 2 + 90, box.y + box.height / 2 - 40, { steps: 4 });
            await page.mouse.up();
            const dragged = await center();
            await page.fill('#fov-rotation-input', '30');
            assert.strictEqual(await center(), dragged, 'turning keeps the frame\'s center');
            await page.click('#fov-mode-toggle [data-mode="actual"]');
            assert.strictEqual(await center(), dragged);
            assert.strictEqual(await page.inputValue('#fov-rotation-input'), '30');
        },
    },
    {
        issue: 469, name: 'Viewfinder: a frame dragged in Wider is the box in the 15° field, which drags with the mouse, and turning the field off opens on it',
        async run(page) {
            await openViewfinder(page, 'M 42');
            await page.waitForFunction(() => FOVCanvas.dssImage, null, { timeout: DSS_MS });
            const center = () => page.textContent('#fov-center-coords');
            // Drag the box by (dx, dy) CSS pixels, from an offset off its center
            const drag = async (dx, dy, off = 0) => {
                await page.locator('#fov-canvas').scrollIntoViewIfNeeded();
                const [x, y] = await page.evaluate(() => {
                    const r = FOVCanvas.canvas.getBoundingClientRect();
                    const b = FOVCanvas.dragBox;
                    return [r.left + b.x + b.width / 2, r.top + b.y + b.height / 2];
                });
                await page.mouse.move(x + off, y);
                assert.strictEqual(await page.evaluate(() => FOVCanvas.canvas.style.cursor), 'grab');
                await page.mouse.down();
                await page.mouse.move(x + off + dx, y + dy, { steps: 4 });
                await page.mouse.up();
            };
            const start = await center();
            await page.click('#fov-mode-toggle [data-mode="larger"]');
            await page.waitForFunction(() => FOVCanvas.dragBox, null, { timeout: DSS_MS });
            await drag(60, -40);
            const wider = await center();
            assert.notStrictEqual(wider, start);

            await page.check('#fov-wide-field');
            assert.strictEqual(await center(), wider, 'the box is where Wider left the frame');
            // The loading panel is over the box until the field's image is there
            await page.locator('#fov-sky-loading').waitFor({ state: 'visible' });
            await page.locator('#fov-sky-loading').waitFor({ state: 'hidden', timeout: DSS_MS });
            await page.fill('#fov-rotation-input', '35');
            assert.strictEqual(await center(), wider, 'turning the camera keeps its center');
            const field = await page.evaluate(() => JSON.stringify(FOVView.viewCenter()));
            await drag(90, 50, 20);
            const dragged = await center();
            assert.notStrictEqual(dragged, wider);
            assert.strictEqual(await page.evaluate(() => JSON.stringify(FOVView.viewCenter())), field, 'the sky stays put');
            assert.ok(await canvasReadable(page));

            await page.uncheck('#fov-wide-field');
            assert.strictEqual(await center(), dragged, 'off opens on the box');
            await page.click('#fov-recenter-btn');
            assert.strictEqual(await center(), start);
        }
    },
    {
        issue: 342, name: 'Viewfinder: with the first two mirrors down the image comes from the third, without a toast',
        run: async page => {
            const mirrors = await page.evaluate(() => APP_CONFIG.APIS.DSS_HIPS_MIRRORS);
            for (const m of mirrors.slice(0, 2)) await page.route(`${m.url}/**`, route => route.abort());
            await openViewfinder(page, 'M 31');
            // The panel says which mirror it moved past
            await page.locator('#fov-sky-loading-note', { hasText: `${mirrors[1].name} isn't answering, trying ${mirrors[2].name}…` })
                .waitFor({ timeout: DSS_MS });
            await page.waitForFunction(() => FOVCanvas.dssImage, null, { timeout: DSS_MS });
            assert.ok(page.tileRequests[new globalThis.URL(mirrors[2].url).host] > 0, 'third mirror used');
            assert.ok(await page.isHidden('#fov-sky-loading'), 'panel gone once the image is shown');
            assert.strictEqual(await page.locator('.toast-error').count(), 0, 'no error toast');
        },
    },
    {
        issue: 342, name: 'Viewfinder: with every mirror down the toast says no sky survey server answered',
        run: async page => {
            await page.route(/\/Norder\d+\/Dir\d+\/Npix\d+\.jpg$/, route => route.abort());
            await openViewfinder(page, 'M 42');
            await page.locator('.toast-error', { hasText: 'no sky survey server answered' }).first().waitFor({ timeout: DSS_MS });
            assert.strictEqual(await page.evaluate(() => FOVCanvas.dssImage), null, 'no image drawn');
            assert.ok(await page.isHidden('#fov-sky-loading'), 'panel gone with the toast');
        },
    },
    {
        issue: 342, name: 'Viewfinder: while tiles download a panel counts them, then goes; a cached image shows no panel',
        run: async page => {
            // Hold every tile until released
            const held = [];
            let release = null;
            const released = new Promise(resolve => { release = resolve; });
            await page.route(/\/Norder\d+\/Dir\d+\/Npix\d+\.jpg$/, async route => {
                held.push(route);
                await released;
                await route.continue();
            });
            await openViewfinder(page, 'M 42');
            await page.locator('#fov-sky-loading-text', { hasText: /^Loading sky image… 0 of \d+ tiles$/ }).waitFor({ timeout: DSS_MS });
            assert.ok(await page.isVisible('#fov-sky-loading'), 'panel shown');
            assert.strictEqual(await page.evaluate(() => document.getElementById('fov-sky-loading-bar').style.width), '0%');
            // Every text and bar width the panel shows from here on
            await page.evaluate(() => {
                window.panelStates = [];
                const panel = document.getElementById('fov-sky-loading');
                new MutationObserver(() => window.panelStates.push(
                    `${document.getElementById('fov-sky-loading-text').textContent} | ${document.getElementById('fov-sky-loading-bar').style.width}`,
                )).observe(panel, { subtree: true, childList: true, characterData: true, attributes: true });
            });
            const total = Number((await page.textContent('#fov-sky-loading-text')).match(/of (\d+) tiles/)[1]);
            release();
            await page.waitForFunction(() => FOVCanvas.dssImage, null, { timeout: DSS_MS });
            assert.ok(await page.isHidden('#fov-sky-loading'), 'panel gone once the image is shown');
            assert.strictEqual(held.length, total, 'one request per tile counted');
            const states = await page.evaluate(() => window.panelStates);
            assert.ok(states.includes(`Loading sky image… ${total} of ${total} tiles | 100%`), 'counted to the total with a full bar');
            assert.ok(states.includes('Building image… | 100%'), 'then Building image');
            const loaded = states.map(s => s.match(/… (\d+) of/)?.[1]).filter(Boolean).map(Number);
            assert.deepStrictEqual(loaded, [...loaded].sort((a, b) => a - b), 'the count only goes up');

            // The same frame again comes from the cache: no panel at any point
            await page.evaluate(() => {
                window.panelSeen = false;
                new MutationObserver(() => {
                    if (document.getElementById('fov-sky-loading')?.classList.contains('active')) window.panelSeen = true;
                }).observe(document.getElementById('app'), { subtree: true, attributes: true, attributeFilter: ['class'] });
                FOVCanvas.dssImage = null;
            });
            await page.uncheck('#fov-show-dss');
            await page.check('#fov-show-dss');
            await page.waitForFunction(() => FOVCanvas.dssImage, null, { timeout: DSS_MS });
            assert.strictEqual(await page.evaluate(() => window.panelSeen), false, 'no panel for a cached image');
        },
    },
    {
        issue: 343, name: 'Viewfinder: Snapshot is the whole canvas, and its caption names the target, the Center box\'s RA/Dec, the rotation and the equipment, in Actual and Wider',
        run: async page => {
            await openViewfinder(page, 'Sh 2-248');
            const equipment = 'Telescope: Test Refractor  ·  Camera: Test Sensor';
            // The caption's center is the Center box's, whatever the mode
            const expected = async rotation => {
                const box = await page.textContent('#fov-center-coords');
                const [, ra, dec] = box.match(/RA:\s+(.+)\nDec:\s+(.+)/);
                return ['Sh 2-248 · Jellyfish Nebula', `Center: RA ${ra}  Dec ${dec}  ·  Rotation ${rotation}°`, equipment];
            };
            const snapshot = async () => {
                await page.click('#fov-snapshot-btn');
                const src = await page.locator('.fov-snapshot-overlay img').getAttribute('src');
                assert.ok(src.startsWith('data:image/jpeg') && src.length > 1000, 'snapshot image shown');
                // The whole view, in Wider too (not cropped to the frame), drawn at
                // the sky image's size: its longer side is FOV_DSS_FRAME_PIXELS (Issue #433)
                const size = await page.evaluate(() => {
                    const img = document.querySelector('.fov-snapshot-overlay img');
                    const k = APP_CONFIG.FOV_DSS_FRAME_PIXELS / Math.max(FOVCanvas.width, FOVCanvas.height);
                    return [img.naturalWidth, img.naturalHeight, Math.round(FOVCanvas.width * k), Math.round(FOVCanvas.height * k)];
                });
                assert.deepStrictEqual(size.slice(0, 2), size.slice(2), 'snapshot is the whole view at the sky image size');
                await page.click('#fov-snapshot-close');
                return page.evaluate(() => FOVView.snapshotCaptionLines());
            };

            await page.fill('#fov-rotation-input', '45');
            assert.deepStrictEqual(await snapshot(), await expected(45), 'Actual');
            await page.fill('#fov-rotation-input', '-30');
            // One range everywhere, (−180°, 180°] (Issue #433)
            assert.deepStrictEqual(await snapshot(), await expected(-30), 'negative rotation kept in (-180, 180]');

            await page.click('[data-mode="larger"]');
            await page.waitForTimeout(SETTLE_MS);
            assert.deepStrictEqual(await snapshot(), await expected(-30), 'Wider');

            // No common name: the designation alone, no stray separator
            await page.evaluate(() => { FOVView.currentTarget = DataManager.getTarget('NGC 743'); });
            const lines = await snapshot();
            assert.strictEqual(lines[0], 'NGC 743');

            // A caption wider than a small snapshot ends in an ellipsis inside it
            const fits = await page.evaluate(() => {
                const canvas = document.createElement('canvas');
                canvas.width = 200;
                canvas.height = 150;
                const ctx = canvas.getContext('2d');
                const line = FOVView._fitText(ctx, 'x'.repeat(500), 100);
                return line.endsWith('…') && ctx.measureText(line).width <= 100;
            });
            assert.ok(fits, 'long line shortened with an ellipsis');
        },
    },
    {
        issue: 343, name: 'Viewfinder: Snapshot Save downloads <designation>.jpg, Copy puts a PNG on the clipboard, and the image has no context menu',
        run: async page => {
            await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: URL });
            await openViewfinder(page, 'Sh 2-248');
            await page.click('#fov-snapshot-btn');

            const download = page.waitForEvent('download');
            await page.click('#fov-snapshot-save');
            assert.strictEqual((await download).suggestedFilename(), 'Sh_2-248.jpg');

            await page.click('#fov-snapshot-copy');
            await toast(page, 'success', 'Snapshot copied');
            const types = await page.evaluate(async () => (await navigator.clipboard.read()).flatMap(item => item.types));
            assert.deepStrictEqual(types, ['image/png'], 'clipboard holds the image');

            const menuBlocked = await page.evaluate(() => {
                const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
                return !document.querySelector('.fov-snapshot-overlay img').dispatchEvent(e);
            });
            assert.ok(menuBlocked, 'right-click menu suppressed on the image');
            await page.click('#fov-snapshot-close');
            assert.strictEqual(await page.locator('.fov-snapshot-overlay').count(), 0, 'Close removes the overlay');

            // A designation with a character file names can't hold
            const name = await page.evaluate(() => {
                FOVView.currentTarget = { object: 'A/B: C' };
                return FOVView.snapshotFileName();
            });
            assert.strictEqual(name, 'A_B__C.jpg');
        },
    },
    {
        issue: 344, name: 'Desktop: No to a newer database on astryx.tools changes nothing, Best Months included',
        run: async page => {
            await addLocations(page, 'Test Site');
            await calculateBestMonths(page, 'Test Site');
            const before = { ...await targetState(page), bestMonths: await bestMonthsSnapshot(page, 'Test Site', true) };
            await serveRemoteTargets(page);
            page.answers.push(false);
            assert.strictEqual(await offerRemoteUpdate(page), false);
            assert.match(page.dialogs.at(-1) ?? '', new RegExp(`newer target database is available \\(${REMOTE_COUNT} targets`));
            assert.ok(!page.remoteRequests.some(u => u.endsWith('.csv')), 'nothing downloaded before Yes');
            assert.deepStrictEqual({ ...await targetState(page), bestMonths: await bestMonthsSnapshot(page, 'Test Site', true) }, before);
        },
    },
    {
        issue: 344, name: 'Desktop: Yes loads the newer database from astryx.tools and reloads',
        run: async page => {
            const remote = await serveRemoteTargets(page);
            page.answers.push(true);
            await untilReady(page, () => offerRemoteUpdate(page).catch(() => 'reloading'));
            assert.deepStrictEqual(await targetState(page), { count: REMOTE_COUNT, version: String(remote.version) });
            assert.strictEqual(await page.evaluate(() => DataManager.getTargets().length), REMOTE_COUNT);
        },
    },
    {
        issue: 344, name: 'Desktop: astryx.tools unreachable, an older or same version, or an unknown format asks nothing',
        run: async page => {
            const before = await targetState(page);
            await page.route(`${REMOTE_DATA}**`, route => route.abort());
            assert.strictEqual(await offerRemoteUpdate(page), false, 'unreachable');
            await page.unroute(`${REMOTE_DATA}**`);
            await serveRemoteTargets(page, { meta: { version: Number(before.version) } });
            assert.strictEqual(await offerRemoteUpdate(page), false, 'same version');
            await page.unroute(`${REMOTE_DATA}**`);
            const { format } = JSON.parse(fs.readFileSync('src/data/targets-meta.json', 'utf8'));
            await serveRemoteTargets(page, { meta: { format: format + 1 } });
            assert.strictEqual(await offerRemoteUpdate(page), false, 'unknown format');
            assert.deepStrictEqual(page.dialogs, [], 'no question asked');
            assert.deepStrictEqual(await targetState(page), before);
        },
    },
    {
        issue: 344, name: 'Desktop: a truncated or miscounted download leaves the targets as they were',
        run: async page => {
            const before = await targetState(page);
            await serveRemoteTargets(page, { meta: { count: REMOTE_COUNT + 1 } });
            page.answers.push(true);
            assert.strictEqual(await offerRemoteUpdate(page), false, 'count mismatch');
            await toast(page, 'error', 'Failed to update target database');
            await page.unroute(`${REMOTE_DATA}**`);
            await serveRemoteTargets(page, { csv: '"Object","Catalogue","Type","RA"\n"M 1","Messier"' });
            page.answers.push(true);
            assert.strictEqual(await offerRemoteUpdate(page), false, 'truncated');
            assert.deepStrictEqual(await targetState(page), before);
        },
    },
    {
        issue: 344, name: 'Desktop: Check for Target Updates finds the newer database on astryx.tools',
        run: async page => {
            const remote = await serveRemoteTargets(page);
            await page.evaluate(() => { DataManager.remoteTargetsEnabled = () => true; });
            await untilReady(page, () => openMenuItem(page, 'check-target-updates'));
            assert.deepStrictEqual(await targetState(page), { count: REMOTE_COUNT, version: String(remote.version) });
        },
    },
    {
        issue: 450, name: 'After a restore reloads the app, the backup-restore tutorial resumes at the step it was on',
        run: async page => {
            // A real user-data backup, zipped as the app does, to feed the restore picker
            const base64 = await page.evaluate(async () => {
                const data = await BackupManager.generateBackupData(['locations']);
                const zip = new JSZip();
                zip.file('backup.json', JSON.stringify(data));
                return zip.generateAsync({ type: 'base64' });
            });
            // Start the tutorial at "Select Your Backup File" and do what it says
            await page.evaluate(async () => {
                const steps = TUTORIAL_REGISTRY.tutorials['backup-restore'].steps;
                await TutorialEngine.start('backup-restore');
                TutorialEngine._teardown();
                TutorialEngine._currentStepIndex = steps.findIndex(s => s.id === 'browse-file');
            });
            await openMenuItem(page, 'new-restore');
            await page.evaluate(() => TutorialEngine._showStep(TutorialEngine._currentStepIndex));
            await page.waitForTimeout(SETTLE_MS); // the picker wires its file input after it opens
            await page.setInputFiles('#restore-file-input', { name: 'backup.zip', mimeType: 'application/zip', buffer: Buffer.from(base64, 'base64') });
            await page.click('#modal-save-btn'); // Continue: the click step moves on
            await page.locator('#restore-stores-list input[type="checkbox"]').first().waitFor();
            await page.waitForTimeout(SETTLE_MS); // the confirm checkbox gets its handler after the list
            const stepNow = () => page.evaluate(() => TutorialEngine._currentTutorial.steps[TutorialEngine._currentStepIndex]);
            for (let n = 0; n < 10 && (await stepNow()).id !== 'restore-warning'; n++) {
                await page.locator('.tutorial-btn-next').click();
                await page.waitForTimeout(SETTLE_MS);
            }
            await page.check('#restore-confirm-checkbox');
            await page.waitForFunction(() => TutorialEngine._currentTutorial.steps[TutorialEngine._currentStepIndex].id === 'restore-targets');
            await page.locator('.tutorial-callout', { hasText: 'Restore Targets' }).waitFor(); // listening for the click
            // Restore: the app reloads, and the tutorial must come back by itself
            await untilReady(page, () => page.click('#modal-save-btn'));
            // Its panel, not _currentTutorial: start() sets that before it has read which step was saved
            await page.waitForFunction(() => TutorialEngine._panelEl, null, { timeout: TOAST_MS * 3 });
            const shown = await page.evaluate(() => TutorialEngine._currentTutorial.steps[TutorialEngine._currentStepIndex].id);
            assert.strictEqual(shown, 'restore-complete', 'resumed at the step after the Restore click');
            assert.ok(await page.locator('.tutorial-modal', { hasText: 'Restore Complete' }).count(), 'its modal is showing');
        },
    },
    {
        issue: 363, name: 'About shows the same versions as the sidebar, and no database folder on the web',
        run: async page => {
            await openMenuItem(page, 'about');
            await page.waitForFunction(() => document.getElementById('about-app-version')?.textContent !== '');
            const about = await page.evaluate(() => ({
                app: document.getElementById('about-app-version').textContent,
                schema: document.getElementById('about-schema-version').textContent,
                target: document.getElementById('about-target-version').textContent,
                folderShown: !document.getElementById('about-database-folder-row').hidden,
                sidebar: document.getElementById('app-version').textContent,
                version: APP_CONFIG.APP_VERSION,
                dbVersion: APP_CONFIG.DB_VERSION,
                targets: DataManager.targetDatabase.length,
            }));
            assert.strictEqual(about.app, about.version);
            assert.strictEqual(about.schema, `${about.dbVersion} (web)`);
            // About adds the number of targets loaded (v1.113.0)
            const [target, count] = about.target.match(/^(\S+) \((.+) targets\)$/).slice(1);
            assert.strictEqual(count, about.targets.toLocaleString('en-US'));
            assert.strictEqual(about.sidebar, `v${about.app} d${about.dbVersion} t${target}`);
            assert.ok(!about.folderShown, 'database folder hidden on the web');
        },
    },
    {
        issue: 535, name: 'Check for a New Version: hidden on the web; on desktop it says what it found, and the button opens the downloads page',
        run: async page => {
            await page.click('#help-menu-btn');
            assert.ok(!await page.isVisible('#new-version-item'), 'hidden on the web');
            assert.ok(await page.isVisible('#web-preview-item'));
            await page.click('#help-menu-btn');

            // The desktop app's item, with its answers in GitHub's place
            const downloads = 'https://github.com/sparsileg/astryx/releases/latest';
            const check = async (answer, opens = true) => {
                await page.evaluate(([reply, canOpen]) => {
                    window.opened = [];
                    window.__TAURI__ = {
                        core: { invoke: async command => {
                            if (command !== 'check_new_version') throw new Error(command);
                            if (typeof reply === 'string') throw reply;
                            return reply;
                        } },
                        opener: { openUrl: async url => {
                            if (!canOpen) throw new Error('no browser');
                            window.opened.push(url);
                        } }
                    };
                    document.getElementById('new-version-item').hidden = false;
                }, [answer, opens]);
                await openMenuItem(page, 'new-version');
                await page.waitForFunction(() => document.getElementById('new-version-status')?.textContent !== 'Asking GitHub…');
                return page.evaluate(() => ({
                    status: document.getElementById('new-version-status').textContent,
                    error: document.getElementById('new-version-error').textContent
                }));
            };
            const button = '#new-version-download-btn';

            assert.deepStrictEqual(await check({ current: '1.135.0', newer: null, downloads }),
                { status: 'You have the latest version, 1.135.0.', error: '' });
            assert.ok(!await page.isVisible(button) && !await page.isVisible('#new-version-note'));
            await closeModal(page);

            assert.deepStrictEqual(await check('Astryx could not reach GitHub.'), { status: '', error: 'Astryx could not reach GitHub.' });
            assert.ok(!await page.isVisible(button));
            await closeModal(page);

            assert.deepStrictEqual(await check({ current: '1.95.0', newer: '1.110.0', downloads }),
                { status: 'Version 1.110.0 is available. You have 1.95.0.', error: '' });
            await page.click(button);
            await modalClosed(page);
            assert.deepStrictEqual(await page.evaluate(() => window.opened), [downloads]);

            await check({ current: '1.95.0', newer: '1.110.0', downloads }, false);
            await page.click(button);
            await page.waitForFunction(url => document.getElementById('new-version-error').textContent.includes(url), downloads);
            assert.ok(await modalOpen(page), 'stays open with the address');
        },
    },
    {
        issue: 444, name: 'Keyboard: a sidebar view opens on Enter; a dropdown opens, moves, picks and closes back to its trigger; ⚙/? and a dialog take and give back the focus',
        run: async page => {
            const focused = () => page.evaluate(() => document.activeElement?.id || document.activeElement?.className);
            await page.focus('#sidebar-to-do-list');
            await page.keyboard.press('Enter');
            await page.waitForFunction(() => location.hash === '#todo');

            const themeOpen = () => page.locator('#theme-dropdown').evaluate(d => d.classList.contains('open'));
            await page.focus('#theme-dropdown-trigger');
            await page.keyboard.press('Enter');
            assert.ok(await themeOpen(), 'Enter opens the theme dropdown');
            assert.strictEqual(await page.evaluate(() => document.activeElement.textContent), 'Dark', 'on the theme in use');
            await page.keyboard.press('ArrowDown');
            assert.strictEqual(await page.evaluate(() => document.activeElement.textContent), 'Light');
            await page.keyboard.press('Escape');
            assert.ok(!await themeOpen(), 'Escape closes it');
            assert.strictEqual(await focused(), 'theme-dropdown-trigger');
            await page.keyboard.press('ArrowDown');
            await page.keyboard.press('ArrowDown');
            await page.keyboard.press('Enter');
            assert.ok(!await themeOpen(), 'a pick closes it');
            assert.strictEqual(await page.locator('#theme-dropdown-label').textContent(), 'Light');
            assert.strictEqual(await focused(), 'theme-dropdown-trigger');

            await page.focus('#setup-menu-btn');
            await page.keyboard.press('Enter');
            assert.strictEqual(await page.evaluate(() => document.activeElement.dataset.action), 'settings');
            await page.keyboard.press('Escape');
            assert.strictEqual(await focused(), 'setup-menu-btn');
            await page.focus('#help-menu-btn');
            await page.keyboard.press('Enter');
            assert.strictEqual(await page.evaluate(() => document.activeElement.dataset.action), 'start-tutorial', 'the hidden Resume item is skipped');
            await page.keyboard.press('End');
            assert.strictEqual(await page.evaluate(() => document.activeElement.dataset.action), 'about');
            await page.keyboard.press('Enter');
            assert.ok(await modalOpen(page), 'About opens');
            const dialog = await page.evaluate(() => ({
                role: document.activeElement.getAttribute('role'),
                label: document.getElementById(document.activeElement.getAttribute('aria-labelledby'))?.textContent,
            }));
            assert.deepStrictEqual(dialog, { role: 'dialog', label: 'About' }, 'the dialog has the focus');
            await page.keyboard.press('Escape');
            await modalClosed(page);
            assert.strictEqual(await focused(), 'help-menu-btn', 'the focus is back on ?');
        },
    },
    {
        issue: 445, name: 'Routing: a stray % after ?, an unknown view, and an error in a view leave the app running',
        run: async page => {
            const view = () => page.evaluate(() => ({ hash: location.hash, todo: App.currentView === ToDoView, app: document.getElementById('app').children.length }));
            await page.evaluate(() => { location.hash = '#todo?q=50%'; });
            await page.waitForTimeout(SETTLE_MS);
            const stray = await view();
            assert.ok(stray.todo && stray.app > 0, 'To Do opens');
            await page.evaluate(() => { location.hash = '#no-such-view'; });
            await page.waitForTimeout(SETTLE_MS);
            assert.strictEqual((await view()).hash, '#target-select', 'an unknown view goes to Target Selection');
            // A view that throws while drawing: the sidebar, the menu and the other views go on working
            await page.evaluate(() => {
                window.realToDoRender = ToDoView.render;
                ToDoView.render = () => { throw new Error('canary render failure'); };
                try { App.loadView('todo'); } catch { /* the router lets it through */ }
            });
            assert.strictEqual(await page.locator('.init-error-title').count(), 0, 'no Initialization Error page');
            await page.click('#setup-menu-btn');
            assert.ok(await page.locator('#setup-menu.active').count(), 'the ⚙ menu opens');
            await page.click('#setup-menu-btn');
            await page.evaluate(() => { ToDoView.render = window.realToDoRender; });
            await openView(page, 'todo');
            assert.ok((await view()).todo, 'the view that failed opens once fixed');
            await openView(page, 'fov');
            assert.ok(await page.evaluate(() => App.currentView === FOVView), 'another view opens');
        },
    },
    {
        issue: 445, name: 'Dropdowns: opening one closes the others, and Escape closes it without closing the dialog it is in',
        run: async page => {
            const open = () => page.evaluate(() => [...document.querySelectorAll('.astryx-dropdown.open')].map(d => d.id));
            await page.click('#theme-dropdown-trigger');
            assert.deepStrictEqual(await open(), ['theme-dropdown']);
            await page.click('#font-size-dropdown-trigger');
            assert.deepStrictEqual(await open(), ['font-size-dropdown'], 'the theme dropdown closed');
            await page.keyboard.press('Escape');
            assert.deepStrictEqual(await open(), [], 'Escape closed it');
            // In a dialog, the first Escape closes the dropdown only
            await openSettings(page);
            await page.click('#date-format-dropdown .astryx-dropdown-trigger');
            assert.deepStrictEqual(await open(), ['date-format-dropdown']);
            await showSettingsGroup(page, 'targets');
            await page.click('#global-min-altitude-dropdown .astryx-dropdown-trigger');
            assert.deepStrictEqual(await open(), ['global-min-altitude-dropdown']);
            await page.keyboard.press('Escape');
            assert.deepStrictEqual(await open(), []);
            assert.ok(await modalOpen(page), 'the dialog stays open');
            await page.keyboard.press('Escape');
            await modalClosed(page);
        },
    },
    {
        issue: 445, name: 'Toasts: two shown at once are both visible and do not overlap',
        run: async page => {
            await page.evaluate(() => {
                UIManager.showToast('first canary toast', 'success', 5000);
                UIManager.showToast('second canary toast', 'error', 5000);
            });
            await page.waitForTimeout(SETTLE_MS);
            const boxes = await page.evaluate(() => [...document.querySelectorAll('.toast')].filter(t => t.textContent.includes('canary')).map(t => {
                const r = t.getBoundingClientRect();
                return { text: t.textContent, opacity: getComputedStyle(t).opacity, top: r.top, bottom: r.bottom, width: r.width };
            }));
            assert.strictEqual(boxes.length, 2, 'both in the page');
            assert.ok(boxes.every(b => b.opacity === '1' && b.width > 0), 'both visible');
            const [upper, lower] = boxes.sort((a, b) => a.top - b.top);
            assert.ok(upper.bottom <= lower.top, 'one does not cover the other');
        },
    },
    {
        issue: 445, name: 'Theme: with Night saved, the first paint is Night, not Dark',
        run: async page => {
            await pickDropdown(page, 'theme-dropdown', 'Night');
            await page.waitForTimeout(SETTLE_MS);
            // Taken as the page starts: the theme link when the document is parsed and at the first frame
            await page.addInitScript(() => {
                window.firstPaint = [];
                const note = () => window.firstPaint.push(document.getElementById('theme-css')?.getAttribute('href'));
                document.addEventListener('DOMContentLoaded', note);
                requestAnimationFrame(note);
            });
            await reload(page);
            const seen = await page.evaluate(() => window.firstPaint);
            assert.ok(seen.length >= 2, 'both moments were seen');
            assert.ok(seen.every(href => href === 'css/themes/night.css'), `theme link at first paint: ${seen}`);
        },
    },
    {
        issue: 445, name: 'Theme: switching theme on Yearly Observability redraws the graph in the new colours',
        run: async page => {
            await addLocations(page, 'Test Site');
            await selectLocation(page, 'Test Site');
            await page.evaluate(() => VisibilityTargets.setCurrentTarget(DataManager.getTarget('M 31')));
            await openView(page, 'yearly-observability');
            const graph = () => page.evaluate(() => document.getElementById('yearly-observability-graph').innerHTML);
            await page.waitForFunction(() => document.querySelector('#yearly-observability-graph svg'));
            const dark = await graph();
            const darkBg = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bg-color').trim());
            await pickDropdown(page, 'theme-dropdown', 'Light');
            await page.waitForFunction(before => document.getElementById('yearly-observability-graph').innerHTML !== before, dark);
            const lightBg = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bg-color').trim());
            assert.notStrictEqual(lightBg, darkBg, 'the theme changed');
            assert.ok((await graph()).includes(lightBg), `the graph holds the new background ${lightBg}`);
            assert.ok(!(await graph()).includes(darkBg), `the graph holds none of the old background ${darkBg}`);
        },
    },
    {
        issue: 445, name: 'Theme: in Night no toast or tooltip text is white',
        run: async page => {
            await pickDropdown(page, 'theme-dropdown', 'Night');
            await page.waitForTimeout(SETTLE_MS);
            await page.evaluate(() => ['info', 'success', 'warning', 'error'].forEach(type => UIManager.showToast(`${type} toast`, type, 8000)));
            await page.hover('#sidebar-to-do-list');
            await page.locator('#global-tooltip:not([hidden])').waitFor();
            const colours = await page.evaluate(() => [...[...document.querySelectorAll('.toast')].filter(t => t.textContent.endsWith(' toast')), document.getElementById('global-tooltip')]
                .map(el => ({ what: el.id || el.className, colour: getComputedStyle(el).color })));
            assert.strictEqual(colours.length, 5);
            for (const { what, colour } of colours) {
                assert.ok(colour !== 'rgb(255, 255, 255)', `${what} text is ${colour}`);
            }
        },
    },
    {
        issue: 445, name: 'Views and dialogs: no duplicate IDs, console errors or leaked document listeners',
        run: async page => {
            await addLocations(page, 'Test Site');
            await selectLocation(page, 'Test Site');
            await page.evaluate(() => VisibilityTargets.setCurrentTarget(DataManager.getTarget('M 31')));
            const consoleErrors = [];
            page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });
            // Count the listeners the app adds to and removes from document from here on
            await page.evaluate(() => {
                const live = new Map();
                const key = (type, fn, options) => `${type}|${typeof options === 'object' ? !!options?.capture : !!options}`;
                const add = document.addEventListener.bind(document);
                const remove = document.removeEventListener.bind(document);
                document.addEventListener = (type, fn, options) => {
                    if (!(typeof options === 'object' && options?.once)) {
                        const set = live.get(key(type, fn, options)) ?? new Set();
                        set.add(fn);
                        live.set(key(type, fn, options), set);
                    }
                    return add(type, fn, options);
                };
                document.removeEventListener = (type, fn, options) => {
                    live.get(key(type, fn, options))?.delete(fn);
                    return remove(type, fn, options);
                };
                window.documentListeners = () => [...live.values()].reduce((n, set) => n + set.size, 0);
            });
            const listeners = () => page.evaluate(() => window.documentListeners());
            const duplicateIds = () => page.evaluate(() => {
                const seen = new Set();
                return [...document.querySelectorAll('[id]')].map(el => el.id).filter(id => seen.has(id) || !seen.add(id));
            });
            const views = await page.$$eval('.nav-item[data-view]', items => items.map(i => i.dataset.view));
            const dialogs = ['settings', 'manage-locations', 'manage-equipment', 'new-backup', 'new-restore', 'about'];
            const problems = [];
            let where = 'start';
            page.on('pageerror', e => problems.push(`page error during ${where}: ${e.message}`));
            const openDialog = async dialog => {
                await openMenuItem(page, dialog);
                await page.waitForTimeout(SETTLE_MS);
            };
            const check = (where) => duplicateIds().then(ids => { if (ids.length) problems.push(`${where}: duplicate IDs ${ids}`); });
            for (const view of views) {
                // Twice: handlers a view installs once on its first visit are not leaks
                where = view;
                await openView(page, view);
                await check(view);
                await openView(page, 'target-select');
                const before = await listeners();
                await openView(page, view);
                await openView(page, 'target-select');
                const after = await listeners();
                if (after !== before) problems.push(`${view}: document listeners ${before} -> ${after} over a visit`);
                await openView(page, view);
                for (const dialog of dialogs) {
                    where = `${dialog} over ${view}`;
                    await openDialog(dialog);
                    await check(where);
                    await page.keyboard.press('Escape');
                    await modalClosed(page);
                }
            }
            // A dialog opened and closed twice leaves no listener behind
            for (const dialog of dialogs) {
                const cycle = async () => {
                    await openDialog(dialog);
                    await page.keyboard.press('Escape');
                    await modalClosed(page);
                };
                await cycle();
                const before = await listeners();
                await cycle();
                const after = await listeners();
                if (after !== before) problems.push(`${dialog}: document listeners ${before} -> ${after} over an open and close`);
            }
            assert.deepStrictEqual(problems, []);
            assert.deepStrictEqual(consoleErrors, [], 'console errors');
        },
    },
    {
        issue: 530, name: 'Target notes: Astryx\'s note shows, my own is added, marked, filtered on, kept over a reload, shown on a twin and deleted',
        run: async page => {
            const NOTE = 'First line <b>\nSecond line';
            const openDetails = async name => {
                await openView(page, 'target-select');
                await page.fill('#target-name', name);
                const row = page.locator('#target-filter-results .target-result-row', { has: page.getByText(name, { exact: true }) }).first();
                await row.locator('.target-name').click();
                await page.waitForSelector('#target-detail-notes');
            };
            const marker = name => page.evaluate(n => TargetNotesView.markerKind(DataManager.getTarget(n)), name);
            const myText = () => page.locator('.target-note-mine .target-note-text').innerText();

            await openDetails('IC 63');
            assert.match(await page.locator('.target-note-astryx .target-note-text').innerText(), /Gamma Cassiopeiae/);
            assert.strictEqual(await page.locator('.target-note-astryx .target-note-edit').count(), 0, 'Astryx\'s note has no Edit');
            await closeModal(page);

            // A target Astryx has no note for; Cancel saves nothing
            await openDetails('NGC 1023');
            assert.strictEqual(await page.locator('.target-note').count(), 0);
            await page.click('.target-note-add');
            await page.fill('#target-note-textarea', 'not kept');
            await page.click('.target-note-cancel');
            assert.strictEqual(await marker('NGC 1023'), null);
            await page.click('.target-note-add');
            await page.fill('#target-note-textarea', NOTE);
            await page.click('.target-note-save');
            await page.waitForSelector('.target-note-mine .target-note-text');
            assert.strictEqual(await myText(), NOTE);
            await closeModal(page);
            assert.strictEqual(await page.locator('#target-filter-results .target-note-marker[title="Your note"]').count() > 0, true, 'the open results list gets the marker');

            // The filter, with every catalog, type, size and magnitude let through
            await page.fill('#target-name', '');
            await page.fill('#target-filter-size', '');
            await page.fill('#target-filter-magnitude', '');
            await pickDropdown(page, 'target-filter-notes', 'My Note');
            await page.waitForTimeout(SETTLE_MS);
            assert.deepStrictEqual(await page.$$eval('#target-filter-results .target-name', els => els.map(e => e.textContent.trim())), ['NGC 1023']);
            // The marker opens the details
            await page.click('#target-filter-results .target-note-marker');
            await page.waitForSelector('#target-detail-notes');
            await closeModal(page);

            await reload(page);
            await openDetails('NGC 1023');
            assert.strictEqual(await myText(), NOTE, 'kept over a reload');
            await page.click('.target-note-edit');
            await page.fill('#target-note-textarea', '');
            await page.click('.target-note-save');
            await page.waitForSelector('.target-note-add');
            assert.strictEqual(await marker('NGC 1023'), null, 'an empty note is deleted');
            await closeModal(page);

            await openDetails('M 42');
            await page.click('.target-note-add');
            await page.fill('#target-note-textarea', 'Mine');
            await page.click('.target-note-save');
            await page.waitForSelector('.target-note-mine .target-note-text');
            await closeModal(page);
            await openDetails('NGC 1976');
            assert.match(await page.locator('.target-note-mine').innerText(), /Written for M 42/);
            await closeModal(page);
        },
    },
    {
        issue: 534, name: 'Notes contain: the web has a line in its place; the text narrows a search, survives a change of view, and Show all and Reset clear it',
        run: async page => {
            const showRow = () => page.evaluate(() => { document.getElementById('target-filter-notes-text-desktop').hidden = false; });
            const names = () => page.$$eval('#target-filter-results .target-name', els => els.map(e => e.textContent.trim()));
            const count = async () => Number((await page.textContent('#target-filter-results-count')).match(/of (\d+)/)?.[1] ?? 0);
            await openView(page, 'target-select');
            assert.strictEqual(await page.isVisible('#target-filter-notes-text-web'), true);
            assert.strictEqual(await page.isVisible('#target-filter-notes-text'), false);
            await showRow();
            await page.waitForTimeout(SETTLE_MS);
            const all = await count();
            await page.fill('#target-filter-notes-text', 'DUAL-BAND');
            await page.waitForTimeout(SETTLE_MS);
            const some = await count();
            assert.ok(some > 0 && some < all, `${some} of ${all}`);

            await page.fill('#target-filter-notes-text', 'gamma cassiopeiae');
            await page.fill('#target-name', 'IC 63');
            await page.waitForTimeout(SETTLE_MS);
            assert.deepStrictEqual(await names(), ['IC 63']);
            await openView(page, 'yearly-observability');
            await openView(page, 'target-select');
            assert.strictEqual(await page.inputValue('#target-filter-notes-text'), 'gamma cassiopeiae');
            await showRow();
            await page.fill('#target-name', 'NGC 1023');
            await page.waitForTimeout(SETTLE_MS);
            assert.deepStrictEqual(await names(), []);
            await page.click('#target-filter-show-all-btn');
            await page.waitForTimeout(SETTLE_MS);
            assert.strictEqual(await page.inputValue('#target-filter-notes-text'), '');
            assert.ok((await names()).includes('NGC 1023'));
            // Reset clears the search too, one still waiting to run included
            await page.fill('#target-filter-notes-text', 'mosaic');
            await page.fill('#target-name', 'NGC 1023');
            await page.click('#target-filter-reset-btn');
            await page.waitForTimeout(SETTLE_MS);
            assert.strictEqual(await page.inputValue('#target-name'), '');
            assert.strictEqual(await page.evaluate(() => localStorage.getItem('lastSearchQuery')), '');
            assert.strictEqual(await page.inputValue('#target-filter-notes-text'), '');
            assert.strictEqual(await count(), all);
        },
    },
    {
        issue: 532, name: 'An asteroid from the check, made the current target, is followed in the Viewfinder, and kept over a restart',
        run: async page => {
            await addLocations(page, 'Test Site');
            await selectLocation(page, 'Test Site');
            await openViewfinder(page, 'M 31');
            await openView(page, 'seqplan');
            const NAME = '2026 AB12';
            // The web app has no orbits: a report as the desktop app's check makes it
            const requests = [];
            page.on('request', r => requests.push(r.url()));
            await page.evaluate(name => {
                const elements = { epochJD: 2461200.5, e: 0.0796, a: 2.7656, i: 10.588, node: 80.249, argperi: 73.3, meanAnomaly: 231.5 };
                const location = DataManager.getLocation(SettingsManager.getSelectedLocation());
                const start = dateToJD(new Date());
                const place = getMinorPlanetTrack(elements, location)(start + 1 / 24);
                const equipment = SeqPlanAsteroids._equipment();
                const found = [[{ ...elements, meanAnomaly: 229 }, '4321 Somebody', 11.2], [elements, name, 12.1]].map(([orbit, n, magnitude]) => ({
                    name: n, elements: orbit, magnitude, arcsecPerHour: 31, closestDeg: 0.1, allTime: true, fromJD: start, toJD: start + 2 / 24
                }));
                document.getElementById('seq-plan-asteroids-desktop').hidden = false;
                SeqPlanAsteroids._wire();
                SeqPlanAsteroids.report = {
                    equipment, location, date: FOVView.nightDate, epochJD: 2461200.5, downloadedAt: Date.now(),
                    targets: [{ target: { name: 'Field', ...place, body: null, imagingStartJD: start, imagingEndJD: start + 2 / 24, exposureTime: 300 },
                        limit: 17, center: place, found }]
                };
                document.getElementById('seq-plan-asteroids-report').innerHTML = SeqPlanAsteroids._reportHtml(SeqPlanAsteroids.report);
            }, NAME);
            const card = page.locator('#seq-plan-asteroids-report');
            assert.match(await card.locator('tbody tr').first().innerText(), /2026 AB12[^]*Yes/, 'in the frame first');
            await card.locator('tbody tr').first().locator('[data-action="make-current-asteroid"]').click();
            await page.waitForSelector('#fov-canvas');
            await page.waitForTimeout(SETTLE_MS);
            const state = () => page.evaluate(() => ({
                hash: location.hash, object: VisibilityTargets.currentTarget?.object, date: FOVView.nightDate,
                ra: FOVView.currentTarget?.ra, sidebar: document.getElementById('sidebar-current-target').textContent
            }));
            const first = await state();
            assert.strictEqual(first.hash, '#fov');
            assert.strictEqual(first.object, NAME);
            assert.ok(first.sidebar.includes(NAME), 'named in the sidebar');
            assert.ok(Number.isFinite(first.ra) && first.ra !== 0);
            await page.keyboard.press('ArrowRight');
            await page.waitForTimeout(SETTLE_MS);
            const next = await state();
            assert.ok(next.date > first.date && next.ra !== first.ra, 'it moves with the night');

            await reload(page);
            assert.strictEqual((await state()).object, NAME, 'kept over a restart');
            await page.evaluate(() => UIManager.openObjectDetailModal(VisibilityTargets.currentTarget));
            await page.waitForSelector('#target-detail-notes', { state: 'attached' });
            await page.waitForTimeout(SETTLE_MS);
            assert.strictEqual(await page.locator('#target-notes-section').isVisible(), false);
            assert.strictEqual(await page.locator('.modal button[title*="target database"]:disabled').count(), 2, 'no Pin or To Do');
            assert.match(await page.locator('#detail-orbit').textContent(), /^JPL, epoch/);
            await closeModal(page);
            for (const view of ['daily-visibility', 'yearly-observability']) {
                await openView(page, view);
                await page.waitForTimeout(SETTLE_MS);
            }
            assert.deepStrictEqual(requests.filter(u => u.includes('minorplanetcenter')), []);
        },
    },
    {
        issue: 538, name: 'Session sub times: hidden on the web; on desktop the end is worked out until typed, a wrong one is refused, and the Asteroids dialog uses them',
        run: async page => {
            await addLocations(page, 'Test Site');
            const [projectId] = await seedImagingLog(page, 1);
            const sessionId = await page.evaluate(async id => (await ImagingLogManager.createSession({
                projectId: id, date: '2026-09-03', location: 'Test Site', telescope: 'T', sensor: 'S', filter: 'L', subLength: 180, numExposures: 120
            })).id, projectId);
            const edit = async () => {
                await page.evaluate(id => ImagingLogView.showSessionModal(id), sessionId);
                await page.waitForFunction(() => document.getElementById('session-num-exposures')?.value === '120');
            };
            const save = async () => {
                await page.click('#modal-save-btn');
                await modalClosed(page);
            };
            await edit();
            assert.ok(!await page.isVisible('#session-first-sub-start'), 'hidden on the web');
            await closeModal(page);

            // The desktop app's form, over the web's database
            await page.evaluate(() => {
                window.__TAURI__ = { core: { invoke: async command => { throw new Error(command); } } };
                DataManager.getImagingTelescopes = () => ({ T: { focalLength: 360, aperture: 60, multiplier: 1 } });
                DataManager.getFilters = () => ({ L: {} });
                DataManager.getImagingSensors = () => ({ S: { resolutionX: 3008, resolutionY: 3008, pixelSizeX: 3.76, pixelSizeY: 3.76 } });
            });
            const asteroids = async () => {
                await page.evaluate(id => SessionAsteroids.open(id), sessionId);
                await page.waitForFunction(() => document.getElementById('session-asteroids-target-label')?.textContent === 'M 1');
            };
            await asteroids();
            assert.match(await page.textContent('#session-asteroids-missing'), /Enter First sub started and Last sub ended/);
            assert.ok(await page.isDisabled('#session-asteroids-btn'), 'no check without the times');
            await page.click('#session-asteroids-edit');
            await page.waitForFunction(() => document.getElementById('session-num-exposures')?.value === '120');

            const end = () => page.inputValue('#session-last-sub-end');
            const dates = () => page.$$eval('.session-sub-date', els => els.map(e => e.textContent));
            assert.deepStrictEqual([await end(), await dates()], ['', ['', '']]);
            await page.fill('#session-first-sub-start', '18:30');
            assert.strictEqual(await end(), '00:54');
            const shown = await dates();
            assert.ok(/3/.test(shown[0]) && /4/.test(shown[1]) && shown[0] !== shown[1], shown.join());
            await page.fill('#session-num-exposures', '10');
            assert.strictEqual(await end(), '19:02');
            // Typed, it stays; emptied, it's worked out again
            await page.fill('#session-last-sub-end', '18:00');
            await page.fill('#session-num-exposures', '120');
            assert.strictEqual(await end(), '18:00');
            await page.click('#modal-save-btn');
            await toast(page, 'error', 'Last sub ended must be after');
            await page.fill('#session-last-sub-end', '');
            await page.fill('#session-first-sub-start', '18:31');
            assert.strictEqual(await end(), '00:55');
            await page.fill('#session-last-sub-end', '01:20');
            await save();

            // Saved, and the end that was typed is still typed
            await edit();
            assert.deepStrictEqual([await page.inputValue('#session-first-sub-start'), await end()], ['18:31', '01:20']);
            await page.fill('#session-first-sub-start', '18:40');
            assert.strictEqual(await end(), '01:20');
            await closeModal(page);

            await asteroids();
            assert.match(await page.textContent('#session-asteroids-times'), /started 18:31 on .*ended 01:20 on /);
            assert.ok(!await page.isVisible('#session-asteroids-edit'));
            assert.strictEqual(await page.evaluate(() => Math.round((SessionAsteroids._request().targets[0].imagingEndJD
                - SessionAsteroids._request().targets[0].imagingStartJD) * 1440)), 409);
        },
    },
    {
        issue: 454, name: 'A restored backup with markup in every text field puts none of it in any view, dialog or Imaging Log tab',
        run: async page => {
            const canary = '<b class="canary">"\'&';
            // Fields the app reads as dates, times, versions or zones, not text to show
            const kept = new Set(['version', 'platform', 'exportDate', 'targetVersion', 'created', 'modified', 'changed', 'date', 'addedDate',
                'timeZone', 'moonSet', 'moonRise', 'mag', 'subr', 'size_max', 'size_min', 'bin', 'ra', 'dec']);
            const hostile = (value, key) => Array.isArray(value) ? value.map(v => hostile(v, key))
                : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, hostile(v, k)]))
                    : typeof value === 'string' && value !== '' && !kept.has(key) ? canary : value;
            const fixture = JSON.parse(fs.readFileSync('tests/fixtures/backup/web-userdata.json', 'utf8'));
            const data = hostile(fixture, '');
            // Ids and names the stores key on must stay distinct per record
            for (const store of ['locations', 'telescopes', 'sensors', 'filters', 'pinnedTargets']) {
                data[store].forEach((record, i) => { record.name = `${canary} ${i}`; });
            }
            data.toDoTargets.forEach((record, i) => { record.targetId = `${canary} ${i}`; });
            data.targetNotes.forEach((record, i) => { record.designation = `${canary} ${i}`; });
            data.targetDatabase.forEach((record, i) => { record.object = `${canary} ${i}`; });
            data.imagingPrograms.forEach((record, i) => { record.name = `${canary} ${i}`; });
            data.settings = fixture.settings;
            await page.evaluate(async backup => {
                const keys = BackupManager.RESTORE_STORES.map(s => s.key).filter(k => k !== 'settings');
                await BackupManager.restoreStores(keys, backup);
            }, data);
            await reload(page);
            const found = [];
            let shownAsText = 0;
            const look = async where => {
                const n = await page.locator('.canary').count();
                if (n) found.push(`${where}: ${n}`);
                if (await page.evaluate(c => document.body.innerText.includes(c), canary)) shownAsText++;
            };
            await look('start');
            const views = await page.$$eval('.nav-item[data-view]', items => items.map(i => i.dataset.view));
            for (const view of views) {
                await openView(page, view);
                await look(view);
                if (view === 'imaging-log') {
                    for (const tab of ['projects', 'programs', 'reports', 'activity']) {
                        await page.click(`.imaging-log-tab-btn[data-tab="${tab}"]`);
                        await page.waitForTimeout(SETTLE_MS);
                        await look(`imaging log ${tab}`);
                    }
                    // A project's own page and the session dialog
                    await page.click('.imaging-log-tab-btn[data-tab="projects"]');
                    const card = page.locator('#imaging-log-projects-tab .project-card, #imaging-log-projects-tab [data-project-id]').first();
                    if (await card.count()) {
                        await card.click();
                        await page.waitForTimeout(SETTLE_MS);
                        await look('a project');
                    }
                }
            }
            for (const dialog of ['settings', 'manage-locations', 'manage-equipment', 'new-backup', 'new-restore']) {
                const tabs = dialog === 'manage-equipment' ? ['telescopes', 'sensors', 'filters'] : [null];
                for (const tab of tabs) {
                    if (dialog === 'manage-equipment') await openEquipmentTab(page, tab);
                    else await openMenuItem(page, dialog);
                    await page.waitForTimeout(SETTLE_MS);
                    await look(`${dialog} ${tab ?? ''}`);
                    await page.keyboard.press('Escape');
                    await modalClosed(page);
                }
            }
            assert.deepStrictEqual(found, [], 'canary markup became elements');
            assert.ok(shownAsText >= 4, `the canary text showed in only ${shownAsText} places, so the check may not be reaching the stored strings`);
        },
    },
    {
        issue: 466, name: 'Log Analysis: Learned from your nights opens from the keyboard, lists guiding, each rig and the timings, and Reset asks first and saves',
        run: async page => {
            await page.evaluate(async () => {
                for (const day of [10, 11, 12, 13, 14]) {
                    await SettingsManager.addLearnedAfDuration({ start: `2025/10/${day} 20:00:00`, telescope: 'RedCat 51', sensor: 'ASI2600MM', afS: 100 + day });
                }
                await SettingsManager.addLearnedAfDuration({ start: '2025/10/09 20:00:00', telescope: 'Other <i>', sensor: 'ASI2600MM', afS: 60 });
                await SettingsManager.addLearnedGuideRms({ start: '2025/10/14 20:00:00', rmsPx: 1.2 });
                await SettingsManager.addLearnedNight({ start: '2025/10/14 20:00:00', subGapS: 3.2, ditherS: 21 }, { subGapS: 3.2, ditherS: 21 });
            });
            await openView(page, 'log-analysis');
            const body = page.locator('#log-learned-body');
            assert.ok(await body.isHidden(), 'collapsed at first');
            await page.focus('#log-learned-toggle');
            await page.keyboard.press('Enter');
            await body.waitFor();
            assert.strictEqual(await page.getAttribute('#log-learned-toggle', 'aria-expanded'), 'true');
            const rows = () => page.$$eval('.log-learned-table:first-of-type tbody tr', trs => trs.map(tr => [...tr.cells].slice(0, 6).map(td => td.textContent.trim())));
            const before = await rows();
            assert.deepStrictEqual(before.map(r => [r[0], r[1], r[5]]), [
                ['Guiding, all rigs (imaging px)', '1', '4 more nights before it\'s used'],
                ['Other <i> + ASI2600MM', '1', '4 more nights before it\'s used'],
                ['RedCat 51 + ASI2600MM', '5', 'In use'],
            ]);
            assert.strictEqual(before[2][2], '112 s');
            const timings = () => page.$$eval('.log-learned-table:last-of-type tbody tr', trs => trs.map(tr => [...tr.cells].slice(0, 5).map(td => td.textContent.trim())));
            assert.deepStrictEqual((await timings()).map(r => [r[0], r[1], r[2], r[4]]), [
                ['Sub Gap', '1', '3.2 s', 'In use'],
                ['Dither Duration', '1', '21 s', 'In use'],
            ]);

            // No keeps everything; Yes forgets that rig, and the change is saved
            page.answers.push(false);
            await page.click('.log-learned-table:first-of-type tbody tr:nth-child(2) [data-learned-reset]');
            await page.waitForTimeout(SETTLE_MS);
            assert.strictEqual((await rows()).length, 3);
            page.answers.push(true);
            await page.click('.log-learned-table:first-of-type tbody tr:nth-child(2) [data-learned-reset]');
            await toast(page, 'success', 'Learned figures forgotten');
            assert.deepStrictEqual((await rows()).map(r => r[0]), ['Guiding, all rigs (imaging px)', 'RedCat 51 + ASI2600MM']);
            assert.match(page.dialogs.at(-1), /^Forget the learned autofocus figures for Other <i> \+ ASI2600MM\?/);
            await reload(page);
            const stored = await page.evaluate(async () => (await DBManager.get(APP_CONFIG.STORES.SETTINGS, 'app-settings')).data);
            assert.deepStrictEqual(stored.learnedAfDuration.map(n => n.telescope), Array(5).fill('RedCat 51'));

            // Reset All forgets guiding, every rig and the timings
            await openView(page, 'log-analysis');
            await page.click('#log-learned-toggle');
            page.answers.push(true);
            await page.click('[data-learned-reset="all"]');
            await toast(page, 'success', 'Learned figures forgotten');
            assert.deepStrictEqual((await rows()).map(r => [r[0], r[1]]), [['Guiding, all rigs (imaging px)', '0']]);
            assert.deepStrictEqual((await timings()).map(r => [r[0], r[1], r[2], r[4]]), [
                ['Sub Gap', '0', '5 s', 'Default (5 s)'],
                ['Dither Duration', '0', '25 s', 'Default (25 s)'],
            ]);
            assert.strictEqual(await page.locator('[data-learned-reset]').count(), 0);
        },
    },
    {
        issue: 471, name: 'A tooltip doesn\'t outlive the pointer on its control, or the control',
        async run(page) {
            await page.evaluate(() => {
                const host = document.createElement('div');
                host.id = 'tip-host';
                host.setAttribute('data-tooltip', 'tip');
                host.style.cssText = 'position:fixed;left:100px;top:100px;width:200px;height:40px;display:flex;z-index:10000;background:gray';
                for (let i = 0; i < 4; i++) {
                    const part = host.appendChild(document.createElement('span'));
                    part.style.cssText = 'flex:1';
                }
                document.body.appendChild(host);
            });
            const tip = page.locator('#global-tooltip');
            const delay = await page.evaluate(() => APP_CONFIG.TOOLTIP_DELAY_MS);
            // A quick sweep across the parts and off
            for (const x of [110, 160, 210, 260, 400]) await page.mouse.move(x, 120);
            await page.waitForTimeout(delay + SETTLE_MS);
            assert.strictEqual(await tip.isHidden(), true, 'shown after the pointer left');
            // Resting on it shows it; removing the control closes it at the next move
            await page.mouse.move(110, 120);
            await page.mouse.move(160, 120);
            await tip.waitFor({ state: 'visible' });
            await page.evaluate(() => document.getElementById('tip-host').remove());
            await page.mouse.move(400, 300);
            assert.strictEqual(await tip.isHidden(), true, 'still shown with its control gone');
        },
    },
    {
        issue: 473, name: 'Close Passes: a search reports passes, Save PDF downloads the report, and a row opens the Viewfinder on the pass',
        run: async page => {
            await addLocations(page, 'Test Site');
            await selectLocation(page, 'Test Site');
            await openView(page, 'utilities');
            assert.strictEqual(await page.locator('#close-pass-location-name').textContent(), 'Test Site');
            assert.strictEqual(await page.locator('#close-pass-pdf-btn').count(), 0, 'no Save PDF before a report');
            await pickDropdown(page, 'close-pass-separation', '2°');
            await pickDropdown(page, 'close-pass-look-ahead', 'One week');
            await page.uncheck('#close-pass-visible-only');
            await page.click('#close-pass-find-btn');
            await page.locator('.close-pass-table tbody tr').first().waitFor({ timeout: ACTION_MS * 4 });
            const summary = await page.locator('.close-pass-summary').allTextContents();
            assert.ok(summary[0].includes('within 2°, one week from'), summary[0]);
            assert.ok(summary.some(l => l.includes('Minor planets are left out')), 'the web app says minor planets are left out');
            assert.strictEqual(await page.locator('#close-pass-find-btn').textContent(), 'Find close passes');

            await page.click('#close-pass-pdf-btn');
            await page.waitForTimeout(SETTLE_MS);
            assert.ok(page.downloads.some(f => /^close-passes_\d{4}-\d{2}-\d{2}_120arcmin\.pdf$/.test(f)), page.downloads.join(', '));

            const pass = await page.evaluate(() => {
                const p = ClosePassView.report.passes[0];
                return { object: p.a.object, date: p.date, jd: p.jd };
            });
            await page.locator('.close-pass-table tbody tr').first().locator('td').nth(1).click();
            await page.waitForTimeout(SETTLE_MS);
            const shown = await page.evaluate(() => ({
                hash: location.hash, object: VisibilityTargets.currentTarget?.object, date: FOVView.nightDate, jd: FOVView.sky?.jd
            }));
            assert.deepStrictEqual(shown, { hash: '#fov', ...pass });

            // Back in Utilities, the report and the choices are as they were
            await openView(page, 'utilities');
            assert.ok(await page.locator('.close-pass-table tbody tr').count() > 0, 'report kept');
            assert.strictEqual(await page.locator('#close-pass-separation-label').textContent(), '2°');
            assert.strictEqual(await page.isChecked('#close-pass-visible-only'), false);
        },
    },
    {
        issue: 473, name: 'Close Passes: Stop ends a search and says so',
        run: async page => {
            await addLocations(page, 'Test Site');
            await selectLocation(page, 'Test Site');
            await openView(page, 'utilities');
            await pickDropdown(page, 'close-pass-look-ahead', 'Three years');
            // The planets alone take under a second here: 10 ms a night
            // longer, so there's time to stop it
            await page.evaluate(() => {
                const window = ClosePassCalculations.window.bind(ClosePassCalculations);
                ClosePassCalculations.window = (...args) => {
                    const until = Date.now() + 10;
                    while (Date.now() < until) { /* wait */ }
                    return window(...args);
                };
            });
            await page.click('#close-pass-find-btn');
            await page.locator('#close-pass-progress').waitFor({ state: 'visible' });
            await page.click('#close-pass-find-btn');
            await toast(page, 'info', 'Close pass search stopped');
            assert.strictEqual(await page.locator('#close-pass-progress').isHidden(), true, 'progress hidden');
            assert.strictEqual(await page.locator('#close-pass-find-btn').textContent(), 'Find close passes');
            assert.strictEqual(await page.locator('.close-pass-table').count(), 0, 'no report');
        },
    },
    {
        issue: 493, name: 'Locations and equipment are managed from the dropdowns that choose them',
        run: async page => {
            const lastItem = menu => page.locator(`#${menu} .astryx-dropdown-item`).last();
            // The sidebar's location dropdown, empty on a first run, ends in "Manage locations…"
            await page.click('#location-dropdown-trigger');
            assert.strictEqual(await lastItem('location-dropdown-menu').textContent(), 'Manage locations…');
            await lastItem('location-dropdown-menu').click();
            assert.ok(await modalOpen(page), 'Manage Locations opens');
            assert.strictEqual(await page.locator('#modal-title').textContent(), 'Manage Locations');
            assert.strictEqual(await page.locator('#location-dropdown').evaluate(d => d.classList.contains('open')), false, 'the dropdown closed');
            await fillLocation(page, 'Test Site', 'Test Site');
            await toast(page, 'success', 'Test Site');
            await closeModal(page);
            // The row is never a pick: the label and the saved location are as they were
            assert.strictEqual((await page.locator('#location-dropdown-label').textContent()).trim().replace(/\s+/g, ' '), 'Select a location...');
            await page.click('#location-dropdown-trigger');
            assert.deepStrictEqual(await page.locator('#location-dropdown-menu .astryx-dropdown-item').allTextContents(),
                ['Test Site', 'Manage locations…'], 'refilled, the row still last');
            await page.keyboard.press('Escape');

            // The dust mote calculator: each dropdown opens its own tab, and
            // equipment saved there is in the menu at once
            await openView(page, 'utilities');
            await page.click('#dust-telescope-trigger');
            await lastItem('dust-telescope-menu').click();
            assert.strictEqual(await page.locator('#modal-title').textContent(), 'Manage Equipment');
            await page.waitForTimeout(SETTLE_MS);
            assert.strictEqual(await page.locator('#equipment-panel-telescopes').isVisible(), true, 'Telescopes tab');
            await saveTelescope(page, 'Test Refractor', 480);
            await closeModal(page);
            await pickDropdown(page, 'dust-telescope', 'Test Refractor');
            assert.strictEqual(await page.inputValue('#dust-focal-ratio'), '6.0');
            await page.click('#dust-sensor-trigger');
            await lastItem('dust-sensor-menu').click();
            await page.waitForTimeout(SETTLE_MS);
            assert.strictEqual(await page.locator('#equipment-panel-sensors').isVisible(), true, 'Sensors tab');
            await closeModal(page);

            // The Viewfinder's two dropdowns
            await page.evaluate(() => VisibilityTargets.changeCurrentTarget(DataManager.getTarget('M 31')));
            await openView(page, 'fov');
            await page.click('#fov-sensor-trigger');
            assert.strictEqual(await lastItem('fov-sensor-menu').textContent(), 'Manage equipment…');
            await lastItem('fov-sensor-menu').click();
            await page.waitForTimeout(SETTLE_MS);
            assert.strictEqual(await page.locator('#equipment-panel-sensors').isVisible(), true, 'Sensors tab');
            await closeModal(page);
            assert.strictEqual(await page.locator('#fov-sensor-label').textContent(), 'Select sensor...', 'label unchanged');
            await page.click('#fov-telescope-trigger');
            await lastItem('fov-telescope-menu').click();
            await page.waitForTimeout(SETTLE_MS);
            assert.strictEqual(await page.locator('#equipment-panel-telescopes').isVisible(), true, 'Telescopes tab');
            await closeModal(page);
        },
    },
    {
        issue: 493, name: 'The ⚙ and ? menus: one closes the other, Maintenance unfolds, and both buttons work in the collapsed sidebar',
        run: async page => {
            const active = id => page.locator(`#${id}`).evaluate(m => m.classList.contains('active'));
            await page.click('#setup-menu-btn');
            assert.ok(await active('setup-menu'), '⚙ opens its menu');
            await page.click('#help-menu-btn');
            assert.ok(await active('help-menu') && !await active('setup-menu'), '? opens its menu and closes ⚙');
            assert.strictEqual(await page.locator('#setup-menu-btn').getAttribute('aria-expanded'), 'false');
            await page.click('#help-menu-btn');
            await page.click('#setup-menu-btn');
            await page.click('#setup-menu [data-action="maintenance"]');
            assert.ok(await page.locator('#setup-menu [data-action="reload-target-database"]').isVisible(), 'Maintenance unfolds');
            assert.ok(await active('setup-menu'), 'unfolding leaves the menu open');
            await page.locator('.main-content').dispatchEvent('click');
            assert.ok(!await active('setup-menu'), 'a click outside closes it');

            await page.click('#sidebar-toggle');
            await page.waitForTimeout(SETTLE_MS * 3);
            for (const [button, menu, action] of [['setup-menu-btn', 'setup-menu', 'settings'], ['help-menu-btn', 'help-menu', 'about']]) {
                const box = await page.locator(`#${button}`).boundingBox();
                assert.ok(box && box.x >= 0 && box.x + box.width <= 31, `${button} inside the collapsed strip`);
                await page.click(`#${button}`);
                await page.click(`#${menu} [data-action="${action}"]`);
                await page.waitForTimeout(SETTLE_MS);
                assert.ok(await modalOpen(page), `${action} opens from the collapsed sidebar`);
                await closeModal(page);
            }
        },
    },
    {
        issue: 493, name: 'A long equipment list scrolls under "Manage equipment…", which stays in sight',
        run: async page => {
            await page.evaluate(async () => {
                for (let i = 1; i <= 20; i++) await DataManager.saveTelescope(`Scope ${i}`, { focalLength: 400 + i, aperture: 80 });
                document.dispatchEvent(new CustomEvent('telescopes-updated'));
            });
            for (const [view, id] of [['fov', 'fov-telescope'], ['utilities', 'dust-telescope']]) {
                await openView(page, view);
                await page.click(`#${id}-trigger`);
                const inSight = await page.locator(`#${id}-menu`).evaluate(menu => {
                    const row = menu.querySelector('.dropdown-manage-item').getBoundingClientRect();
                    const box = menu.getBoundingClientRect();
                    return menu.scrollHeight > menu.clientHeight && row.top >= box.top && row.bottom <= box.bottom;
                });
                assert.ok(inSight, `${id}: the menu scrolls and the row is in sight`);
                await page.keyboard.press('Escape');
            }
        },
    },
    {
        issue: 493, name: 'Best Months after a Min Altitude change: the toast\'s Cancel stops the remaining locations, and the next start finishes them',
        run: async page => {
            await addLocations(page, 'Test Site', 'Dark Site');
            await selectLocation(page, 'Test Site');
            await calculateBestMonths(page, 'Test Site');
            await calculateBestMonths(page, 'Dark Site');
            const altitudes = () => page.evaluate(() => ['Test Site', 'Dark Site'].map(n => SettingsManager.getBestMonthsAltitude(n)));
            await openSettings(page);
            await fillSettingsAndSave(page, { minSize: '1' });
            await page.click('#progress-toast .progress-toast-cancel');
            await page.waitForFunction(() => !BestMonths.isCalculating, null, { timeout: BEST_MONTHS_MS * 2 });
            await toast(page, 'warning', 'Best Months for Test Site cancelled');
            assert.deepStrictEqual(await altitudes(), [MIN_ALTITUDE, MIN_ALTITUDE], 'neither location recalculated');
            await reload(page);
            await page.waitForFunction(() => !BestMonths.isCalculating, null, { timeout: BEST_MONTHS_MS * 2 });
            assert.deepStrictEqual(await altitudes(), [20, 20], 'both recalculated at the next start');
        },
    },
    {
        issue: 496, name: 'User Guide: the menu opens it; contents, links, Back and Forward, and the chapter buttons move through it',
        run: async page => {
            const hash = () => page.evaluate(() => decodeURIComponent(location.hash));
            const heading = () => page.locator('#guide-doc h1').first().textContent();
            await openMenuItem(page, 'guide');
            await page.waitForSelector('#guide-doc h1');
            assert.strictEqual(await heading(), 'Introduction');
            assert.ok(await page.isDisabled('#guide-back') && await page.isDisabled('#guide-forward'), 'nothing to go back or forward to');

            await page.click('#guide-toc button[data-section="getting-started"]');
            await page.click('#guide-toc button[data-section="getting-started/settings"]');
            await page.waitForTimeout(SETTLE_MS);
            assert.strictEqual(await hash(), '#guide?s=getting-started/settings');
            assert.strictEqual(await heading(), 'Getting Started');
            assert.ok(await page.locator('#getting-started\\/settings').isVisible(), 'the section is in sight');
            assert.strictEqual(await page.locator('#guide-toc li li button.cur').getAttribute('data-section'), 'getting-started/settings', 'the contents mark it');

            // A link in the text to another chapter
            const link = page.locator('#guide-doc a[href^="#"]').filter({ hasNotText: 'Getting Started' }).first();
            const to = (await link.getAttribute('href')).slice(1);
            await link.click();
            await page.waitForTimeout(SETTLE_MS);
            assert.strictEqual(await hash(), `#guide?s=${to}`);
            await page.click('#guide-back');
            await page.waitForTimeout(SETTLE_MS);
            assert.strictEqual(await hash(), '#guide?s=getting-started/settings', 'Back');
            assert.ok(await page.isEnabled('#guide-forward'));
            await page.click('#guide-forward');
            await page.waitForTimeout(SETTLE_MS);
            assert.strictEqual(await hash(), `#guide?s=${to}`, 'Forward');

            await page.evaluate(() => { location.hash = '#guide?s=getting-started'; });
            await page.waitForTimeout(SETTLE_MS);
            assert.match(await page.textContent('#guide-next-chapter'), /3\. Your First Night/);
            await page.click('#guide-next-chapter');
            await page.waitForTimeout(SETTLE_MS);
            assert.strictEqual(await heading(), 'Your First Night');
            await page.click('#guide-prev-chapter');
            await page.waitForTimeout(SETTLE_MS);
            assert.strictEqual(await heading(), 'Getting Started');
            await openView(page, 'todo');
            assert.ok(!await page.locator('#app').evaluate(a => a.classList.contains('guide-open')), 'leaving the guide gives the main area back');
        },
    },
    {
        issue: 496, name: 'User Guide: search reads a typo as a guide word, steps through the matches, and opens a result',
        run: async page => {
            await page.evaluate(() => { location.hash = '#guide'; });
            await page.waitForSelector('#guide-doc h1');
            await page.keyboard.press('Control+f');
            assert.strictEqual(await page.evaluate(() => document.activeElement.id), 'guide-search', 'Ctrl+F finds in the guide');
            await page.keyboard.type('horizn profile');
            await page.keyboard.press('Enter');
            await page.waitForSelector('#guide-results:not([hidden])');
            assert.strictEqual(await page.textContent('#guide-corrected-query'), 'horizon profile');
            assert.ok(!await page.isVisible('#guide-contents'), 'the results take the contents\' place');
            assert.strictEqual(await page.evaluate(() => decodeURIComponent(location.hash)), '#guide?s=introduction&q=horizn+profile', 'the reader stays where they were');
            const first = page.locator('#guide-hits button').first();
            const firstId = await first.getAttribute('data-section');
            await first.click();
            await page.waitForTimeout(SETTLE_MS);
            assert.strictEqual(await page.evaluate(() => decodeURIComponent(location.hash)), `#guide?s=${firstId}&q=horizn+profile`, 'a result opens');
            await page.focus('#guide-search');
            const step = () => page.textContent('#guide-step-count');
            assert.match(await step(), /^Match 1 of \d+/);
            await page.keyboard.press('Enter');
            assert.match(await step(), /^Match 2 of/, 'Enter: the next match');
            await page.keyboard.press('Shift+Enter');
            assert.match(await step(), /^Match 1 of/, 'Shift+Enter: the one before');
            await page.click('#guide-next-match');
            assert.match(await step(), /^Match 2 of/);
            assert.strictEqual(await page.locator('#guide-doc mark.now').count(), 1, 'one match is the current one');
            assert.match((await page.locator('#guide-doc mark.now').textContent()).toLowerCase(), /^(horizon|profile)/, 'a word searched for');

            const other = page.locator('#guide-hits button').nth(1);
            const id = await other.getAttribute('data-section');
            await other.click();
            await page.waitForTimeout(SETTLE_MS);
            assert.strictEqual(await page.locator('#guide-hits button.cur').getAttribute('data-section'), id, 'the result opened is marked');
            await page.click('#guide-show-contents');
            await page.waitForTimeout(SETTLE_MS);
            assert.ok(await page.isVisible('#guide-contents') && !await page.isVisible('#guide-results'), 'Contents goes back to the contents');
            assert.strictEqual(await page.locator('#guide-doc mark').count(), 0, 'and the marks go');
        },
    },
    {
        issue: 496, name: 'F1: help for the view, and over a dialog its help, which Escape closes leaving the dialog as it was',
        run: async page => {
            await openView(page, 'todo');
            await page.keyboard.press('F1');
            await helpTitled(page, 'To Do List');
            assert.ok(await page.isVisible('#help-popup-open'), 'it offers the whole guide');
            await page.click('#help-popup-open');
            await page.waitForTimeout(SETTLE_MS);
            assert.ok(await page.isHidden('#help-popup'));
            assert.strictEqual(await page.evaluate(() => decodeURIComponent(location.hash)), '#guide?s=todo-list');

            await openMenuItem(page, 'help-here');
            await helpTitled(page, 'Getting Help as You Go');
            await page.click('#help-popup-close');

            await openSettings(page);
            await showSettingsGroup(page, 'targets');
            await page.fill('#filter-min-size', '7');
            await page.keyboard.press('F1');
            await helpTitled(page, 'Settings');
            assert.ok(await page.isHidden('#help-popup-open'), 'nothing leaves the dialog');
            const onTop = await page.evaluate(() => document.elementFromPoint(innerWidth / 2, innerHeight / 2).closest('#help-popup') !== null);
            assert.ok(onTop, 'over the dialog');
            // A link inside goes to that section, and Back returns
            await page.locator('#help-popup-body a[href^="#"]').first().click();
            await page.waitForFunction(() => document.getElementById('help-popup-title').textContent !== 'Settings');
            await page.click('#help-popup-back');
            await helpTitled(page, 'Settings');
            await page.keyboard.press('Escape');
            assert.ok(await page.isHidden('#help-popup'), 'Escape closes the help');
            assert.ok(await modalOpen(page), 'and leaves the dialog open');
            assert.strictEqual(await page.inputValue('#filter-min-size'), '7', 'with what was typed');
            assert.strictEqual(await page.evaluate(() => document.activeElement.id), 'filter-min-size', 'the focus back where it was');
        },
    },
    {
        issue: 496, name: 'User Guide: a picture opens full size and closes; the text follows the theme and the text size',
        run: async page => {
            await page.evaluate(() => { location.hash = '#guide?s=viewfinder'; });
            await page.waitForSelector('#guide-doc figure.shot img');
            const img = page.locator('#guide-doc figure.shot img').first();
            const src = await img.getAttribute('src');
            assert.ok(await img.evaluate(i => i.complete && i.naturalWidth > 0), 'the picture loads');
            await img.click();
            await page.waitForSelector('#guide-zoom:not([hidden])');
            assert.ok((await page.locator('#guide-zoom-img').evaluate(i => i.src)).endsWith(src), 'the same picture');
            assert.ok((await page.textContent('#guide-zoom-caption')).length > 0, 'with its caption');
            await page.keyboard.press('Escape');
            assert.ok(await page.isHidden('#guide-zoom'));

            const looks = () => page.evaluate(() => {
                const p = document.querySelector('#guide-doc p');
                const probe = document.createElement('div');
                probe.style.color = 'var(--text-color)';
                probe.style.backgroundColor = 'var(--sidebar-bg)';
                document.body.append(probe);
                const want = getComputedStyle(probe);
                const out = {
                    size: getComputedStyle(p).fontSize, color: getComputedStyle(p).color, text: want.color,
                    side: getComputedStyle(document.querySelector('.guide-side')).backgroundColor, bg: want.backgroundColor,
                };
                probe.remove();
                return out;
            });
            const dark = await looks();
            await page.evaluate(() => Promise.all([SettingsManager.updateFontSize(20), SettingsManager.updateTheme('light')]));
            await page.waitForTimeout(SETTLE_MS);
            const light = await looks();
            assert.strictEqual(light.size, '20px', 'the text size');
            assert.strictEqual(light.color, light.text, 'the theme\'s text colour');
            assert.notStrictEqual(light.color, dark.color, 'which changed with the theme');
            assert.strictEqual(light.side, light.bg, 'and the contents on the theme\'s sidebar colour');
        },
    },
    {
        issue: 496, name: 'User Guide: when its file can\'t be read, the guide and F1 say so and offer the PDF',
        run: async page => {
            await page.route('**/help/astryx-guide.json', route => route.fulfill({ status: 404, body: '' }));
            await page.evaluate(() => { location.hash = '#guide'; });
            await page.waitForSelector('#guide-message:not([hidden])');
            assert.match(await page.textContent('#guide-message-text'), /404/);
            assert.ok(await page.isVisible('#guide-message-pdf'), 'it offers the PDF');
            await openView(page, 'todo');
            await page.keyboard.press('F1');
            await page.waitForFunction(() => /could not be read: 404/.test(document.getElementById('help-popup-body').textContent));
            await page.keyboard.press('Escape');
        },
    },
    {
        issue: 497, name: 'Viewfinder: holding a step button steps until released, even when the view is rebuilt during the press',
        run: async page => {
            await page.evaluate(() => VisibilityTargets.changeCurrentTarget(DataManager.getTarget('M 42')));
            await openView(page, 'fov');
            const night = () => page.evaluate(() => FOVView.nightDate);
            const press = async (rebuild) => {
                const box = await page.locator('#fov-next-day').boundingBox();
                await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
                await page.mouse.down();
                await page.waitForTimeout(STEP_HOLD_MS);
                if (rebuild) await page.evaluate(() => FOVView.render());
                await page.mouse.up();
                await page.mouse.move(0, 0);
            };
            const before = await night();
            await press(false);
            const held = await night();
            assert.ok(held > before, 'holding steps the night');
            await page.waitForTimeout(STEP_HOLD_MS);
            assert.strictEqual(await night(), held, 'and stops on release');
            await press(true);
            const rebuilt = await night();
            await page.waitForTimeout(STEP_HOLD_MS);
            assert.strictEqual(await night(), rebuilt, 'and stops on release after the view is rebuilt mid-press');
            assert.strictEqual(await page.evaluate(() => DateInput.value(document.getElementById('fov-date'))), rebuilt, 'the date box shows that night');
        },
    },
    {
        issue: 498, name: 'Imaging Log: a project refuses a second name of an object, names the twins it already holds, and its search finds other names',
        run: async page => {
            const addTarget = async name => {
                await page.locator('#project-target-search').fill(name);
                await page.locator(`.target-search-result[data-target-id="${name}"]`).click();
            };
            await openView(page, 'imaging-log');
            await page.evaluate(() => ImagingLogView.showProjectModal());
            await page.waitForSelector('#project-target-search');
            await addTarget('LBN 807');
            await addTarget('IC 410');
            await toast(page, 'error', 'IC 410 is LBN 807 (Tadpole Nebula), already in the project');
            await addTarget('IC 417');
            assert.deepStrictEqual(await page.evaluate(() => [...ImagingLogView.selectedTargets]), ['LBN 807', 'IC 417'], 'a different object is added');
            await page.click('#modal-close');

            // A project saved before the check, with three names of the Tadpole
            await page.evaluate(() => ImagingLogManager.createProject({ name: 'Old Tadpole', status: 'Planning', targetDesignations: ['IC 410', 'Sh 2-236', 'LBN 807'] }));
            await page.evaluate(() => ImagingLogView.renderProjectList());
            const card = page.locator('.project-card', { hasText: 'Old Tadpole' });
            assert.match(await card.locator('.project-card-twins').getAttribute('title'), /IC 410, Sh 2-236 and LBN 807 are the same object/);
            await card.locator('[data-action="edit-project"]').click();
            await page.waitForSelector('.project-twins-note');
            assert.match(await page.textContent('.project-twins-note'), /IC 410, Sh 2-236 and LBN 807 are the same object\. One name is enough/);
            await page.click('.selected-target-item:has-text("Sh 2-236") [data-action="remove-target-from-project"]');
            await page.click('.selected-target-item:has-text("LBN 807") [data-action="remove-target-from-project"]');
            assert.strictEqual(await page.locator('.project-twins-note').count(), 0, 'the note goes with the extra names');
            await page.click('#modal-save-btn');
            await toast(page, 'success', 'updated');
            assert.strictEqual(await card.locator('.project-card-twins').count(), 0, 'and from the card once saved');

            // The project now holds IC 410 only
            await page.locator('#imaging-log-project-search').fill('Sh 2-236');
            await page.waitForTimeout(await page.evaluate(() => APP_CONFIG.SEARCH_DEBOUNCE_MS) + SETTLE_MS);
            assert.deepStrictEqual(await page.locator('.project-card-title').allInnerTexts().then(t => t.map(s => s.replace('🔗', '').trim())), ['Old Tadpole'],
                'found by another name of its target');
        },
    },
    {
        issue: 527, name: 'The Moon filter: Narrowband lifts a nebula and not a galaxy, is remembered, and both views share it',
        run: async page => {
            // Full Moon, December 24, 2026
            const FULL_MOON = '12/24/2026';
            const moonScores = () => page.evaluate(() => Object.fromEntries(OptimizerView.currentResults.map(r => [r.id, r.scores.moon])));
            await addLocations(page, 'Test Site');
            await selectLocation(page, 'Test Site');
            await page.evaluate(async () => {
                for (const name of ['M 42', 'M 31']) await ToDoManager.addToToDoList(DataManager.getTarget(name).object);
                VisibilityTargets.setCurrentTarget(DataManager.getTarget('M 42'));
            });
            await openView(page, 'optimizer');
            await page.fill('#optimizer-date', FULL_MOON);
            await page.press('#optimizer-date', 'Enter');
            await page.waitForTimeout(SETTLE_MS);
            const broadband = await moonScores();
            assert.ok(broadband['M 42'] < 60, `M 42 at full Moon: ${JSON.stringify(broadband)}`);
            await pickDropdown(page, 'optimizer-moon-filter', 'Narrowband');
            await page.waitForTimeout(SETTLE_MS);
            const filtered = await moonScores();
            assert.ok(filtered['M 42'] > broadband['M 42'] + 20, `M 42: ${broadband['M 42']} to ${filtered['M 42']}`);
            assert.strictEqual(filtered['M 31'], broadband['M 31'], 'M 31');

            // Yearly Observability has the same choice, and changing it there changes the Optimizer's
            await openView(page, 'yearly-observability');
            assert.strictEqual(await page.textContent('#yo-moon-filter-label'), 'Narrowband');
            await pickDropdown(page, 'yo-moon-filter', 'Broadband');
            await openView(page, 'optimizer');
            assert.strictEqual(await page.textContent('#optimizer-moon-filter-label'), 'Broadband');
            assert.strictEqual((await moonScores())['M 42'], broadband['M 42'], 'reranked on return');

            // Remembered after a restart
            await pickDropdown(page, 'optimizer-moon-filter', 'Narrowband');
            await page.waitForTimeout(SETTLE_MS);
            await reload(page);
            assert.strictEqual(await page.evaluate(() => SettingsManager.settings.moonFilter), 'narrowband');
        },
    },
];

// ---------------------------------------------------------------------------

if (await portInUse()) {
    console.log(`Port ${PORT} is already in use; stop whatever serves it and run again`);
    process.exit(1);
}
// npx runs serve as a child process; give both their own process group and
// stop the group, or serve outlives the run and keeps the port
const server = spawn('npx', ['serve', 'src', '--listen', String(PORT)], { stdio: 'ignore', detached: true });
const results = [];
try {
    await waitForServer();
    const browser = await chromium.launch();
    for (const check of CHECKS.filter(c => !ONLY || String(c.issue) === ONLY)) {
        const label = `#${check.issue} ${check.name}`;
        const page = await freshApp(browser);
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        try {
            await check.run(page);
            assert.deepStrictEqual(errors, [], 'page errors');
            results.push(`ok    ${label}`);
        } catch (e) {
            // The first line, plus Playwright's call log: which element it was waiting for, and what was in the way
            const lines = e.name === 'AssertionError' ? e.message.split('\n').filter(l => l.trim())
                : e.message.split('\n').filter((l, i) => i === 0 || /waiting for|intercepts|not visible|not enabled/.test(l));
            results.push(`FAIL  ${label}\n      ${[...new Set(lines.map(l => l.trim()))].slice(0, 12).join('\n      ')}`);
        }
        console.log(results.at(-1));
        await page.context().close();
    }
    await browser.close();
} finally {
    process.kill(-server.pid);
}
const failed = results.filter(r => r.startsWith('FAIL')).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
