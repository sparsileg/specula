/**
 * backup.test.js
 * The web backup end to end (Issue #423): what a backup holds, a web
 * backup comparing identical to the same data as desktop returns it, the
 * newer/older verdict, the settings a restore keeps, and the web restore's
 * writes and error path. tests/fixtures/backup/web-userdata.json is a
 * backup as the web writes it; backup.rs restores the same file on desktop.
 */

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { loadApp, get } = require('./lib/app-context');

const context = loadApp([
    'js/config.js',
    'js/utils-time.js',
    'js/settings-manager.js',
    'js/backup-manager-web.js',
], [], { globals: { window: {} } });
const { APP_CONFIG, SettingsManager, BackupManagerWeb } =
    get(context, '({ APP_CONFIG, SettingsManager, BackupManagerWeb })');

const WEB_BACKUP = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'backup', 'web-userdata.json'), 'utf8'));
const backup = () => structuredClone(WEB_BACKUP);
const STORE = key => BackupManagerWeb.RESTORE_STORES.find(s => s.key === key);

// The database: settings records by id, every other store a list
let db;
let written;
context.DBManager = {
    databaseInfo: () => ({ platform: 'web', letter: 'd', schemaVersion: APP_CONFIG.DB_VERSION, folder: null }),
    get: async (store, key) => db.settings[key],
    getAll: async store => structuredClone(db[store] ?? []),
    writeStores: async writes => { written = writes; },
};
const toasts = [];
context.UIManager = { showToast: (message, type) => toasts.push({ message, type }), markDataChanged: async () => {} };

/** A database holding the fixture's data, as the web holds it */
function loadFixture(data = backup()) {
    // get reads by key alone: the tutorial bookmark sits beside the settings records
    db = { settings: { 'app-settings': data.settings, 'target-version': { id: 'target-version', value: data.targetVersion },
        'tutorial-bookmark': data.tutorialBookmark } };
    BackupManagerWeb.RESTORE_STORES.filter(s => s.isArray).forEach(store => {
        db[APP_CONFIG.STORES[store.storesKey]] = data[store.backupKey];
    });
    SettingsManager.settings = { ...SettingsManager.settings, ...data.settings.data };
    written = null;
}

/** The fixture as desktop returns it: blank numbers null, records and keys in another order, no bestMonthCalculated */
function desktopShaped() {
    const data = backup();
    data.imagingSessions = data.imagingSessions.map(session => Object.fromEntries(
        Object.entries(session).reverse().map(([key, value]) => [key, value === '' ? null : value])));
    // Desktop has no column for the old bestMonthCalculated flag
    data.targetDatabase.forEach(target => delete target.bestMonthCalculated);
    BackupManagerWeb.RESTORE_STORES.filter(s => s.isArray).forEach(store => data[store.backupKey].reverse());
    return data;
}

test('A backup holds the chosen stores, its version fields, and targets without Best Months (Issue #423)', async () => {
    loadFixture();
    const made = await BackupManagerWeb.generateBackupData(['locations', 'imagingSessions', 'targets']);
    assert.deepStrictEqual(Object.keys(made).sort(),
        ['backupFormat', 'dbVersion', 'exportDate', 'imagingSessions', 'locations', 'platform', 'targetDatabase', 'targetVersion', 'version']);
    assert.strictEqual(made.version, APP_CONFIG.APP_VERSION);
    assert.strictEqual(made.platform, 'web');
    assert.strictEqual(made.targetVersion, WEB_BACKUP.targetVersion);
    assert.deepStrictEqual(made.locations, WEB_BACKUP.locations);
    const withBestMonth = made.targetDatabase.find(t => t.object === 'NGC 7000');
    for (const field of ['bestMonth', 'peakAltitude', 'visibilityStart', 'visibilityEnd']) {
        assert.ok(!(field in withBestMonth), `${field} is stripped`);
    }
    assert.strictEqual(withBestMonth.common, 'North America Nebula');
});

test('Every store of a web backup is offered; settings without an id are not (Issue #423)', () => {
    const data = backup();
    assert.ok(BackupManagerWeb.RESTORE_STORES.every(store => BackupManagerWeb.storeInBackup(store, data)));
    // Record keys are checked in backup-restore.test.js
    assert.strictEqual(BackupManagerWeb.backupFileProblem(data, false), null);
    delete data.settings.id;
    assert.strictEqual(BackupManagerWeb.storeInBackup(STORE('settings'), data), false);
    delete data.imagingPrograms;
    assert.strictEqual(BackupManagerWeb.storeInBackup(STORE('imagingPrograms'), data), false);
});

test('A web backup compares identical to the same data as desktop holds it (Issue #423)', async () => {
    loadFixture(desktopShaped());
    // As a backup is written today: the fixture's older target still has its Best Months
    const today = backup();
    today.targetDatabase = today.targetDatabase.map(({ bestMonth, peakAltitude, bestMonthCalculated, ...rest }) => rest);
    const comparison = await BackupManagerWeb.compareBackupToCurrent(today);
    assert.ok(Object.values(comparison.identical).every(Boolean), JSON.stringify(comparison.identical));
    assert.strictEqual(comparison.verdict, 'identical');
});

test('Settings that belong to the machine or the backup timer don\'t make a backup differ (Issue #423)', async () => {
    loadFixture();
    db.settings['app-settings'] = structuredClone(db.settings['app-settings']);
    Object.assign(db.settings['app-settings'].data, { backupFolder: '/home/someone/Astryx', lastBackupTimestamp: 1, lastChangeTimestamp: 2 });
    const comparison = await BackupManagerWeb.compareBackupToCurrent(backup());
    assert.strictEqual(comparison.identical.settings, true);
});

test('When the data differs, the side whose data changed last is newer (Issue #423)', async () => {
    const changed = backup();
    changed.telescopes[0].focalLength = 300;

    loadFixture();
    SettingsManager.settings.lastChangeTimestamp = WEB_BACKUP.settings.data.lastChangeTimestamp - 1;
    let comparison = await BackupManagerWeb.compareBackupToCurrent(changed);
    assert.strictEqual(comparison.identical.telescopes, false);
    assert.strictEqual(comparison.identical.locations, true);
    assert.strictEqual(comparison.verdict, 'newer');

    SettingsManager.settings.lastChangeTimestamp = WEB_BACKUP.settings.data.lastChangeTimestamp + 1;
    comparison = await BackupManagerWeb.compareBackupToCurrent(changed);
    assert.strictEqual(comparison.verdict, 'older');

    // Without settings, the backup's export date is its change time
    delete changed.settings;
    SettingsManager.settings.lastChangeTimestamp = Date.parse(WEB_BACKUP.exportDate) - 1;
    comparison = await BackupManagerWeb.compareBackupToCurrent(changed);
    assert.strictEqual(comparison.backupChange, Date.parse(WEB_BACKUP.exportDate));
    assert.strictEqual(comparison.verdict, 'newer');
});

test('Restored settings keep this machine\'s backup folder and backup time, even unset (Issue #423)', () => {
    loadFixture();
    SettingsManager.settings.backupFolder = '/home/someone/Astryx';
    SettingsManager.settings.lastBackupTimestamp = undefined;
    const restored = BackupManagerWeb.restoredSettingsData(WEB_BACKUP.settings);
    assert.strictEqual(restored.backupFolder, '/home/someone/Astryx');
    assert.strictEqual(restored.lastBackupTimestamp, null, 'not the backup\'s');
    assert.strictEqual(restored.theme, 'night');
    assert.strictEqual(restored.lastChangeTimestamp, WEB_BACKUP.settings.data.lastChangeTimestamp);
});

test('A web restore writes each chosen store whole, keeping the target version with settings (Issue #423)', async () => {
    loadFixture();
    db.settings['target-version'] = { id: 'target-version', value: 'this machine\'s' };
    db.settings['target-meta'] = { id: 'target-meta', value: { version: 'this machine\'s', catalogues: [] } };
    await BackupManagerWeb.restoreStores(['settings', 'imagingSessions', 'targets'], backup());
    const settingsWrite = written.find(w => w.storeName === 'settings' && w.clear);
    // ...and its catalogue table (Issue #477)
    assert.deepStrictEqual([...settingsWrite.records.map(r => r.id)], ['app-settings', 'target-version', 'target-meta']);
    assert.strictEqual(settingsWrite.records[1].value, 'this machine\'s', 'settings alone leave the target version');
    assert.deepStrictEqual(JSON.parse(JSON.stringify(written.find(w => w.storeName === 'imagingSessions').records)), WEB_BACKUP.imagingSessions);
    // Targets bring back their own target version, written after the settings
    const versionWrite = written.filter(w => w.storeName === 'settings').at(-1);
    assert.deepStrictEqual(JSON.parse(JSON.stringify(versionWrite)),
        { storeName: 'settings', clear: false, records: [{ id: 'target-version', value: WEB_BACKUP.targetVersion }] });
});

test('The tutorial bookmark goes with the settings, is restored as the store\'s one record, and a different one makes the backup differ (Issue #503)', async () => {
    loadFixture();
    const made = await BackupManagerWeb.generateBackupData(['settings', 'tutorialBookmark']);
    assert.deepStrictEqual(made.tutorialBookmark, WEB_BACKUP.tutorialBookmark);
    delete db.settings['tutorial-bookmark'];
    assert.ok(!('tutorialBookmark' in await BackupManagerWeb.generateBackupData(['settings', 'tutorialBookmark'])), 'none, none written');

    await BackupManagerWeb.restoreStores(['tutorialBookmark'], backup());
    assert.deepStrictEqual(JSON.parse(JSON.stringify(written)),
        [{ storeName: 'tutorialProgress', clear: true, records: [WEB_BACKUP.tutorialBookmark] }]);

    const comparison = await BackupManagerWeb.compareBackupToCurrent(backup());
    assert.strictEqual(comparison.identical.tutorialBookmark, false);
    assert.strictEqual(comparison.identical.locations, true);
});

test('A failed web restore says nothing changed, restarts the auto-backup and doesn\'t reload (Issue #423)', async () => {
    loadFixture();
    let restarted = 0;
    let reloaded = 0;
    context.BackupManager = { initAutoBackup: async () => { restarted++; } };
    context.BestMonths = { cancelCalculation: () => {} };
    context.TutorialEngine = { saveForReload: async () => {} };
    context.localStorage = { setItem: () => {} };
    context.location = { reload: () => { reloaded++; } };
    context.clearTimeout = clearTimeout;
    context.DBManager.writeStores = async () => { throw new Error('Imaging Sessions record 2: disk full'); };
    const original = BackupManagerWeb.getSelectedRestoreStores;
    try {
        BackupManagerWeb.getSelectedRestoreStores = () => [];
        toasts.length = 0;
        await BackupManagerWeb.handleRestoreExecute(null, backup());
        assert.deepStrictEqual(toasts.map(t => t.type), ['warning'], 'nothing selected: a warning, nothing restored');

        BackupManagerWeb.getSelectedRestoreStores = () => ['imagingSessions'];
        toasts.length = 0;
        await BackupManagerWeb.handleRestoreExecute(null, backup());
        const error = toasts.find(t => t.type === 'error');
        assert.match(error.message, /nothing was changed: Imaging Sessions record 2: disk full/);
        assert.strictEqual(restarted, 1);
        assert.strictEqual(reloaded, 0);
    } finally {
        BackupManagerWeb.getSelectedRestoreStores = original;
        context.DBManager.writeStores = async writes => { written = writes; };
    }
});

test('The backup dialog\'s counts and size estimates do nothing once the dialog is gone (Issue #445)', async () => {
    loadFixture();
    context.document = { getElementById: () => null };
    try {
        BackupManagerWeb.updateBackupCounts({});
        await BackupManagerWeb.updateBackupSizeEstimates();
    } finally {
        delete context.document;
    }
});

test('Learned guiding and autofocus nights go into a backup with Settings, count in the comparison, and come back whole on restore (Issue #466)', async () => {
    loadFixture();
    // Learning saves the settings record, as the app does
    context.DBManager.put = async (store, record) => { db.settings[record.id] = structuredClone(record); };
    const learnedOf = data => JSON.parse(JSON.stringify({ learnedGuideRms: data.learnedGuideRms, learnedAfDuration: data.learnedAfDuration }));
    try {
        await SettingsManager.addLearnedGuideRms({ start: '2025/10/10 20:00:00', rmsPx: 1.5 });
        await SettingsManager.addLearnedAfDuration({ start: '2025/10/10 20:00:00', telescope: 'RedCat 51', sensor: 'ASI2600MM', afS: 120 });
        const before = learnedOf(SettingsManager.settings);
        assert.strictEqual(before.learnedAfDuration.length, 1);
        const made = await BackupManagerWeb.generateBackupData(['settings']);
        assert.deepStrictEqual(learnedOf(made.settings.data), before);
        assert.strictEqual((await BackupManagerWeb.compareBackupToCurrent(made)).identical.settings, true);

        // Learned since the backup: the comparison sees it, so they aren't ignored settings
        for (const key of ['learnedGuideRms', 'learnedAfDuration']) {
            assert.ok(!APP_CONFIG.BACKUP_COMPARE_IGNORED_SETTINGS.includes(key), key);
        }
        await SettingsManager.addLearnedAfDuration({ start: '2025/10/11 20:00:00', telescope: 'Other', sensor: 'ASI2600MM', afS: 60 });
        assert.strictEqual((await BackupManagerWeb.compareBackupToCurrent(made)).identical.settings, false);

        // A restore writes the backup's settings record whole: the night learned since is gone
        await BackupManagerWeb.restoreStores(['settings'], made);
        const restored = written.find(w => w.storeName === 'settings' && w.clear).records.find(r => r.id === 'app-settings');
        assert.deepStrictEqual(learnedOf(restored.data), before);
    } finally {
        delete context.DBManager.put;
        delete SettingsManager.settings.learnedGuideRms;
        delete SettingsManager.settings.learnedAfDuration;
    }
});
