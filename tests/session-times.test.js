/**
 * session-times.test.js
 * When a session's subs were taken (Issue #538): the date each time falls
 * on, the end worked out from the start, the stretch between them, what a
 * save refuses, and what the web's restore leaves out.
 */

const { test } = require('node:test');
const assert = require('node:assert');
const { loadApp, get } = require('./lib/app-context');
const { SITES } = require('./lib/sites');

const context = loadApp([
    'js/config.js',
    'js/settings-manager.js',
    'js/utils-time.js',
    'js/astro-core.js',
    'js/imaging-log-manager.js',
    'js/backup-manager-web.js',
], [], { now: '2026-12-26T12:00:00Z', globals: { window: {} } });
const { ImagingLogManager: log, BackupManagerWeb } = get(context, '({ ImagingLogManager, BackupManagerWeb })');
context.DataManager = { getLocation: name => name === 'Home' ? SITES.home : undefined };

const SESSION = { date: '2026-12-20', firstSubStart: '18:30', subLength: 180, numExposures: 120 };
const minutes = stretch => Math.round((stretch.endJD - stretch.startJD) * 1440);

test('A time from noon on is on the session\'s date, one before noon on the next day (Issue #538)', () => {
    assert.strictEqual(log.sessionTimeDate('2026-12-26', '18:30'), '2026-12-26');
    assert.strictEqual(log.sessionTimeDate('2026-12-26', '12:00'), '2026-12-26');
    assert.strictEqual(log.sessionTimeDate('2026-12-26', '01:15'), '2026-12-27');
    assert.strictEqual(log.sessionTimeDate('2026-12-31', '11:59'), '2027-01-01');
});

test('The end is the start, the Original Exposures\' time and 2 minutes per half hour (Issue #538)', () => {
    const end = changes => log.calculatedLastSubEnd({ ...SESSION, ...changes }, SITES.home);
    assert.strictEqual(end({}), '00:54');
    assert.strictEqual(end({ numExposures: 10 }), '19:02');
    assert.strictEqual(end({ firstSubStart: '01:15', numExposures: 10 }), '01:47');
    // Nothing to work it out from, or past the next noon
    for (const missing of [{ firstSubStart: '' }, { subLength: 0 }, { numExposures: 0 }, { numExposures: NaN }, { date: null }, { numExposures: 1000 }]) {
        assert.strictEqual(end(missing), null, JSON.stringify(missing));
    }
    assert.strictEqual(log.calculatedLastSubEnd(SESSION, undefined), null);
});

test('The end and the stretch follow a clock change during the night (Issue #538)', () => {
    // Daylight saving ended at 02:00 on 2026-11-01 in the United States
    const night = { ...SESSION, date: '2026-10-31', firstSubStart: '23:00' };
    assert.strictEqual(log.calculatedLastSubEnd(night, SITES.home), '04:24');
    assert.strictEqual(minutes(log.sessionStretch({ ...night, lastSubEnd: '04:24' }, SITES.home)), 384);
});

test('The stretch needs both times, in order (Issue #538)', () => {
    const stretch = (firstSubStart, lastSubEnd) => log.sessionStretch({ ...SESSION, firstSubStart, lastSubEnd }, SITES.home);
    assert.strictEqual(minutes(stretch('23:30', '01:15')), 105);
    assert.strictEqual(minutes(stretch('01:15', '03:00')), 105);
    for (const [start, end] of [['01:15', '23:30'], ['23:30', '23:30'], ['23:30', '13:00'], ['23:30', null], [null, '01:15'], [null, null]]) {
        assert.strictEqual(stretch(start, end), null, `${start} ${end}`);
    }
});

test('A save refuses an end without a start, or before it (Issue #538)', () => {
    const check = (firstSubStart, lastSubEnd) => log.validateSession({
        ...SESSION, projectId: 1, location: 'Home', telescope: 'T', sensor: 'S', filter: 'L', firstSubStart, lastSubEnd });
    assert.strictEqual(check(null, null).valid, true);
    assert.strictEqual(check('18:30', null).valid, true);
    assert.strictEqual(check('18:30', '00:54').valid, true);
    assert.match(check(null, '00:54').error, /Enter First sub started/);
    assert.match(check('00:54', '18:30').error, /must be after/);
    // As the web sends it, without the fields
    const { firstSubStart, ...web } = SESSION;
    assert.strictEqual(log.validateSession({ ...web, projectId: 1, location: 'Home', telescope: 'T', sensor: 'S', filter: 'L' }).valid, true);
});

test('The web restores a desktop backup\'s sessions without the times, and then compares the same (Issue #538)', async () => {
    const store = BackupManagerWeb.RESTORE_STORES.find(s => s.key === 'imagingSessions');
    const desktop = { imagingSessions: [{ id: 1, ...SESSION, lastSubEnd: '00:54' }] };
    let writes;
    context.DBManager = { writeStores: async w => { writes = w; } };
    await BackupManagerWeb.restoreStores(['imagingSessions'], desktop);
    const { firstSubStart, ...rest } = SESSION;
    assert.deepStrictEqual(JSON.parse(JSON.stringify(writes[0].records)), [{ id: 1, ...rest }]);

    const web = { imagingSessions: writes[0].records };
    assert.strictEqual(BackupManagerWeb.canonicalStore(store, desktop), BackupManagerWeb.canonicalStore(store, web));
    // On the desktop the times are data, so they differ
    context.window.__TAURI__ = {};
    assert.notStrictEqual(BackupManagerWeb.canonicalStore(store, desktop), BackupManagerWeb.canonicalStore(store, web));
    delete context.window.__TAURI__;
});
