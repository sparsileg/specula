/**
 * asteroids.test.js
 * The asteroids in a field (Issue #531): the orbits file, the search against
 * each asteroid's own track, magnitudes, the magnitude limit, asking JPL for
 * newer orbits, the check of a target, a session's times, the track in the
 * Viewfinder, which asteroids are in the frame, and one made the current
 * target (Issue #532).
 *
 * The orbits are the Minor Planet Center's from fixtures/mpc/ (see
 * minor-planet.test.js), and copies of them that are elsewhere.
 */

const { test } = require('node:test');
const assert = require('node:assert');
const { loadApp, get } = require('./lib/app-context');
const { SITES } = require('./lib/sites');

const NOW = '2026-12-25T00:00:00Z';
const DAY_MS = 86400000;
const stored = {};
let invoke = async () => { throw new Error('no desktop app'); };
const context = loadApp([
    'js/config.js',
    'js/settings-manager.js',
    'js/ui-manager.js',
    'js/utils-time.js',
    'js/utils-html.js',
    'js/astro-core.js',
    'js/astro-moon.js',
    'js/astro-sun.js',
    'js/astro-target.js',
    'js/astro-minor-planet.js',
    'js/astro-planet.js',
    'js/astro-asteroid.js',
    'js/minor-planet-orbits.js',
    'js/asteroid-orbits.js',
    'js/fov-calculations.js',
    'js/daily-visibility-calculations.js',
    'js/fov-hips.js',
    'js/fov-annotation.js',
    'js/fov-controller.js',
    'js/seqplan-calculations.js',
    'js/time-input.js',
    'js/asteroid-check-view.js',
    'js/imaging-log-manager.js',
    'js/session-asteroids-view.js',
], [], {
    now: NOW,
    globals: {
        TextDecoder,
        window: { __TAURI__: { core: { invoke: (...args) => invoke(...args) } } },
        localStorage: {
            getItem: key => stored[key] ?? null,
            setItem: (key, value) => { stored[key] = value; },
        },
    },
});
const app = get(context, `({ APP_CONFIG, MinorPlanetOrbits, AsteroidOrbits, AsteroidCheck, SessionAsteroids, FOVCalculations,
    FOVView, FOVAnnotation,
    asteroidOrbitTable, asteroidCandidates, findAsteroidsInField, getAsteroidMagnitude, getMagnitudeLimit,
    getDarkestSkyMag, getMinorPlanetPosition, getMinorPlanetTrack, getAngularSeparation, getMoonPosition })`);

const orbitOf = name => app.MinorPlanetOrbits.parse(require(`./fixtures/mpc/get-orb-${name}.json`));
const CERES = orbitOf('ceres');
const VESTA = orbitOf('vesta');
const APOPHIS = orbitOf('apophis');
const ASTEROIDS = [
    { name: '1 Ceres', elements: CERES, H: 3.34, G: 0.12 },
    { name: '4 Vesta', elements: VESTA, H: 3.25, G: 0.32 },
    { name: '99942 Apophis', elements: APOPHIS, H: 19.09, G: 0.24 },
    // Half a degree behind Ceres in its orbit, and much fainter
    { name: '2026 AB12', elements: { ...CERES, meanAnomaly: CERES.meanAnomaly - 0.5 }, H: 12, G: 0.15 },
];

/** The file src-tauri/src/commands/asteroids.rs writes */
function orbitsFile(asteroids, epochJD = 2461200.5) {
    const names = Buffer.from(asteroids.map(a => a.name).join(''));
    const header = Buffer.alloc(32);
    header.write('AXASTER1');
    header.writeUInt32LE(asteroids.length, 8);
    header.writeUInt32LE(names.length, 12);
    header.writeDoubleLE(epochJD, 16);
    header.writeDoubleLE(Date.parse(NOW), 24);
    const column = (Type, value) => Buffer.from(Type.from(asteroids, value).buffer);
    let end = 0;
    const file = Buffer.concat([
        header,
        ...['epochJD', 'e', 'a', 'i', 'node', 'argperi', 'meanAnomaly'].map(k => column(Float64Array, a => a.elements[k])),
        column(Float32Array, a => a.H),
        column(Float32Array, a => a.G),
        column(Uint32Array, a => (end += Buffer.byteLength(a.name))),
        names,
    ]);
    return file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);
}

const orbits = app.AsteroidOrbits.parse(orbitsFile(ASTEROIDS));
const table = app.asteroidOrbitTable(orbits);
const START = 2461400.6;
const END = START + 3 / 24;
const at = (elements, jd) => app.getMinorPlanetPosition(elements, jd, SITES.home);
const search = (field, start = START, end = END, maxMagnitude = 25) =>
    app.findAsteroidsInField(orbits, table, field, start, end, SITES.home, maxMagnitude);
const names = found => Array.from(found, f => orbits.name(f.index));

test('the orbits file is read as it was written', () => {
    assert.strictEqual(orbits.count, 4);
    assert.strictEqual(orbits.epochJD, 2461200.5);
    assert.strictEqual(orbits.downloadedAt, Date.parse(NOW));
    assert.deepStrictEqual([0, 1, 2, 3].map(orbits.name), ASTEROIDS.map(a => a.name));
    assert.strictEqual(orbits.meanAnomaly[1], VESTA.meanAnomaly);
    assert.strictEqual(orbits.G[1], Math.fround(0.32));
    assert.strictEqual(app.AsteroidOrbits.parse(new ArrayBuffer(0)), null);
    assert.throws(() => app.AsteroidOrbits.parse(new ArrayBuffer(64)), /isn't one this Astryx reads/);
});

test('an asteroid is found where its own track has it, at any time of the year', () => {
    for (let start = 2461000.6; start < 2461800; start += 37) {
        const end = start + 4 / 24;
        for (const { name, elements } of ASTEROIDS) {
            const { ra, dec } = at(elements, start + 1 / 24);
            const found = search({ ra, dec, radiusDeg: 0.05 }, start, end, 40);
            assert.ok(names(found).includes(name), `${name} at ${start}`);
        }
    }
});

test('the closest distance, the times in the field and the speed are the track\'s', () => {
    // A field Ceres leaves: centred on where it is at the start
    const { ra, dec } = at(CERES, START);
    const end = START + 0.5;
    const moved = app.getAngularSeparation(ra, dec, at(CERES, end).ra, at(CERES, end).dec);
    const [ceres] = search({ ra, dec, radiusDeg: moved / 2 }, START, end);
    assert.strictEqual(orbits.name(ceres.index), '1 Ceres');
    assert.ok(ceres.closestDeg < 1e-6 && ceres.closestJD === START);
    assert.strictEqual(ceres.fromJD, START);
    assert.ok(Math.abs(ceres.toJD - (START + 0.25)) < 0.02, 'gone about halfway through');
    assert.ok(Math.abs(ceres.arcsecPerHour - moved * 3600 / 12) < 2, `${ceres.arcsecPerHour}″ an hour`);
    assert.strictEqual(ceres.approximate, false);
});

test('an asteroid outside the field, or too faint, isn\'t listed', () => {
    const { ra, dec } = at(CERES, START);
    const away = { ra, dec: dec + 1, radiusDeg: 0.5 };
    assert.ok(!names(search(away)).includes('1 Ceres'));
    const wide = { ra, dec, radiusDeg: 3 };
    assert.deepStrictEqual(names(search(wide)), ['1 Ceres', '2026 AB12'], 'brightest first');
    assert.deepStrictEqual(names(search(wide, START, END, 12)), ['1 Ceres']);
});

test('magnitudes follow the H, G system', () => {
    // Fully lit at 1 AU from both: the absolute magnitude itself
    assert.ok(Math.abs(app.getAsteroidMagnitude(10, 0.15, 1, 1, 0) - 10) < 1e-6);
    // Five times the distance product: 5 log 5 fainter, still fully lit
    assert.ok(Math.abs(app.getAsteroidMagnitude(10, 0.15, 5, 4, 1) - (10 + 5 * Math.log10(20))) < 1e-6);
    // At 20° phase with G 0.15, about 1 magnitude dimmer
    const distance = 2 * Math.cos(20 * Math.PI / 180);
    const dimming = app.getAsteroidMagnitude(0, 0.15, 1, distance, 1) - 5 * Math.log10(distance);
    assert.ok(dimming > 0.9 && dimming < 1.2, `${dimming}`);
});

test('the magnitude limit is as worked out in the issue, and moves the right way', () => {
    const limit = (apertureMm, focalLength, exposureS, skyMag = 20.8) => app.getMagnitudeLimit({
        apertureMm, exposureS, skyMag, arcsecPerPixel: 206.265 * 3.76 / focalLength });
    // The issue's table, to the nearest half: 60mm f/6 and 115mm f/7 with 3.76µm pixels under Bortle 4
    const close = (value, expected) => assert.ok(Math.abs(value - expected) < 0.15, `${value}, not ${expected}`);
    close(limit(60, 360, 300), 18.5);
    close(limit(115, 805, 300), 19.5);
    close(limit(60, 360, 30), 17);
    close(limit(115, 805, 30), 18);
    assert.ok(limit(60, 360, 300, 18) < limit(60, 360, 300) - 0.5, 'a bright sky shows less');
});

test('the sky is the location\'s Bortle class without the Moon, and brighter near it', () => {
    const { ra, dec } = app.getMoonPosition(START);
    const location = { ...SITES.home, bortle: 4 };
    const far = [ra + 12, -dec];
    let moonless = null;
    let moonlit = null;
    for (let n = 0; n < 24; n++) {
        const start = START + n / 24;
        const sky = app.getDarkestSkyMag(ra + 1, dec, start, start + 1 / 24, location);
        if (sky === 20.8) moonless = sky; else moonlit = sky;
        assert.ok(app.getDarkestSkyMag(...far, start, start + 1 / 24, location) <= 20.8);
    }
    assert.strictEqual(moonless, 20.8);
    assert.ok(moonlit < 20.8);
});

test('JPL is asked for its epoch once in a while, and a newer one is offered until it is downloaded', async () => {
    let asked = 0;
    invoke = async () => { asked++; return 2461400.5; };
    assert.strictEqual(app.AsteroidOrbits.newerEpoch(orbits), null, 'never asked');
    assert.strictEqual(await app.AsteroidOrbits.checkForNewer(), null);
    assert.strictEqual(await app.AsteroidOrbits.checkForNewer(), null);
    assert.strictEqual(asked, 1);
    assert.strictEqual(app.AsteroidOrbits.newerEpoch(orbits), 2461400.5);
    assert.strictEqual(app.AsteroidOrbits.newerEpoch({ epochJD: 2461400.5 }), null);

    const key = app.APP_CONFIG.ASTEROID_EPOCH_KEY;
    stored[key] = JSON.stringify({ epochJD: 2461400.5, checkedAt: Date.parse(NOW) - 30 * DAY_MS });
    invoke = async () => { throw new Error('offline'); };
    assert.strictEqual(await app.AsteroidOrbits.checkForNewer(), 'offline');
    assert.strictEqual(app.AsteroidOrbits.newerEpoch(orbits), 2461400.5, 'what it said last time stands');
});

test('a target\'s check uses its own exposure and leaves out the minor planet being imaged', () => {
    const telescope = { focalLength: 360, aperture: 60, multiplier: 1 };
    const sensor = { resolutionX: 3008, resolutionY: 3008, pixelSizeX: 3.76, pixelSizeY: 3.76 };
    const radius = app.FOVCalculations.getCornerRadiusDegrees(telescope, sensor);
    assert.ok(Math.abs(radius - 1.273) < 0.002, `${radius}`);
    const track = app.getMinorPlanetTrack(CERES, SITES.home);
    const check = target => app.AsteroidCheck._checkTarget(
        { imagingStartJD: START, imagingEndJD: END, exposureTime: 300, ...target },
        orbits, table, { telescope, sensor }, SITES.home);

    const { ra, dec } = track(START);
    const fixed = check({ ra, dec, body: null });
    assert.deepStrictEqual(Array.from(fixed.found, f => f.name), ['1 Ceres', '2026 AB12']);
    assert.ok(fixed.limit > check({ ra, dec, body: null, exposureTime: 30 }).limit + 1);

    const ceres = { object: 'MP 1', common: 'Ceres', type: 'MPLAN' };
    const own = check({ ra: track, dec: null, body: ceres });
    assert.deepStrictEqual(Array.from(own.found, f => f.name), ['2026 AB12']);
});

test('a session is checked between its saved times, with its own equipment, and not without them (Issue #538)', () => {
    const telescope = { focalLength: 360, aperture: 60, multiplier: 1 };
    const sensor = { resolutionX: 3008, resolutionY: 3008, pixelSizeX: 3.76, pixelSizeY: 3.76 };
    context.DataManager = {
        getLocation: name => name === 'Home' ? SITES.home : undefined,
        getImagingTelescopes: () => ({ '60mm': telescope }),
        getImagingSensors: () => ({ 533: sensor }),
    };
    const { SessionAsteroids: view } = app;
    const session = { id: 1, date: '2026-01-15', location: 'Home', telescope: '60mm', sensor: '533', subLength: 300, numExposures: 24,
        firstSubStart: '23:30', lastSubEnd: '01:15' };
    view.session = session;
    view._targets = [{ name: 'M 44', ra: 8.67, dec: 19.67, body: null }];
    view._targetName = 'M 44';

    const [target] = view._request().targets;
    assert.ok(Math.abs((target.imagingEndJD - target.imagingStartJD) * 1440 - 105) < 0.01);
    assert.strictEqual(target.exposureTime, 300);
    assert.match(view._timesText(), /23:30 on .*01:15 on /);

    for (const times of [{ firstSubStart: null, lastSubEnd: null }, { lastSubEnd: null }]) {
        view.session = { ...session, ...times };
        assert.strictEqual(view._request(), null);
        assert.match(view._missing(), /First sub started/);
        assert.strictEqual(view._timesText(), '');
    }

    view.session = { ...session, telescope: 'Sold' };
    assert.match(view._missing(), /telescope and sensor/);
    view.session = { ...session, location: 'Gone' };
    assert.match(view._missing(), /Locations/);
});

test('the Viewfinder opened on an asteroid has its track, from the first sub to the last, until another target or night', () => {
    context.VisibilityTargets = { setCurrentTarget() {} };
    context.window.location = {};
    const { FOVView: view } = app;
    const place = app.getMinorPlanetTrack(CERES, SITES.home);
    const middleJD = (START + END) / 2;
    const night = '2026-01-15';
    const target = { object: 'M 44', ra: place(middleJD).ra, dec: place(middleJD).dec };
    const open = () => view.openOnAsteroid(target, { date: night, location: SITES.home, middleJD, cameraAngleDeg: 30 },
        { name: '1 Ceres', magnitude: 8.84, arcsecPerHour: 31.2, elements: CERES, fromJD: START, toJD: END });
    open();
    assert.deepStrictEqual({ ...view._listAngle }, { targetName: 'M 44', angleDeg: 30 });
    const { track, text } = view._asteroid;
    assert.ok(Math.abs(track[0].ra - place(START).ra) < 1e-9 && Math.abs(track.at(-1).dec - place(END).dec) < 1e-9);
    assert.ok(text.startsWith(`1 Ceres, magnitude 8.8, ${track[0].label} – ${track.at(-1).label}`), text);
    assert.strictEqual(view.skyTime(SITES.home, night).jd, middleJD, 'planets are placed at the middle of the time');

    const frame = { raDeg: target.ra * 15, decDeg: target.dec, tanWidthArcmin: 100, tanHeightArcmin: 100, angleDeg: 0 };
    const drawn = app.FOVAnnotation.asteroidIn(frame, view._asteroid);
    assert.ok(drawn.endsMarked && drawn.labeled && drawn.track.length === track.length);
    assert.ok(Math.hypot(drawn.frameX, drawn.frameY) < 5, 'named by the middle of the track');
    assert.strictEqual(app.FOVAnnotation.asteroidIn({ ...frame, decDeg: target.dec - 5 }, view._asteroid), null);

    context.DataManager = { getLocation: () => SITES.home };
    view.placeTarget(target);
    assert.ok(view._asteroid, 'kept on the same target and night');
    view.placeTarget({ object: 'M 45', ra: 3.79, dec: 24.1 });
    assert.strictEqual(view._asteroid, null);
});

test('an asteroid is in the frame all the time, part of it, or outside by its distance to the edge, as the frame is turned', () => {
    // 60′ square: its corners are 42′ from its center
    const frame = { tanWidthArcmin: 60, tanHeightArcmin: 60 };
    const passage = (places, angle, dec = 0) => app.FOVCalculations.getFramePassage({ raDeg: 90, decDeg: dec },
        places.map(([east, north]) => ({ ra: (90 + east / 60 / Math.cos(dec * Math.PI / 180)) / 15, dec: dec + north / 60 })), angle, frame);
    const inside = [[-5, 0], [5, 3]];
    const crossing = [[20, 0], [35, 0]];
    const betweenEdgeAndCircle = [[34, 0], [36, 1]];
    const corner = [[27, 27], [28, 28]];

    assert.deepStrictEqual({ ...passage(inside, 0) }, { inFrame: 'all', outsideArcmin: 0 });
    assert.strictEqual(passage(crossing, 0).inFrame, 'part');
    const outside = passage(betweenEdgeAndCircle, 0);
    assert.strictEqual(outside.inFrame, 'none');
    assert.ok(Math.abs(outside.outsideArcmin - 4) < 0.05, `${outside.outsideArcmin}`);
    assert.strictEqual(passage(corner, 0).inFrame, 'all');

    // Turned 45°, a corner points east, and the old corners are cut off
    assert.strictEqual(passage(inside, 45).inFrame, 'all');
    assert.strictEqual(passage(crossing, 45).inFrame, 'all');
    assert.strictEqual(passage(betweenEdgeAndCircle, 45).inFrame, 'all');
    assert.strictEqual(passage(corner, 45).inFrame, 'none');
    assert.ok(Math.abs(passage(corner, 45).outsideArcmin - (27 * Math.SQRT2 - 30)) < 0.05);

    // A positive angle turns the frame's top toward the west, as in the Viewfinder
    const long = { tanWidthArcmin: 20, tanHeightArcmin: 80 };
    const at30 = [[-15, 26]];
    const turned = angle => app.FOVCalculations.getFramePassage({ raDeg: 90, decDeg: 0 },
        at30.map(([east, north]) => ({ ra: (90 + east / 60) / 15, dec: north / 60 })), angle, long).inFrame;
    assert.strictEqual(turned(30), 'all');
    assert.strictEqual(turned(-30), 'none');
});

test('the list has the asteroids in the frame first, follows the camera angle, and says when it isn\'t known', () => {
    const telescope = { focalLength: 360, aperture: 60, multiplier: 1 };
    const sensor = { resolutionX: 3008, resolutionY: 3008, pixelSizeX: 3.76, pixelSizeY: 3.76 };
    const place = app.getMinorPlanetTrack(CERES, SITES.home);
    const middle = place((START + END) / 2);
    // The frame is 108′ square; Ceres is 62′ east of its center, off its edge but in its corner turned 45°
    const center = { ra: middle.ra - 62 / 60 / 15 / Math.cos(middle.dec * Math.PI / 180), dec: middle.dec };
    const behind = app.getMinorPlanetTrack(ASTEROIDS[3].elements, SITES.home)((START + END) / 2);
    assert.ok(app.getAngularSeparation(center.ra, center.dec, behind.ra, behind.dec) < 1.27, 'both are in the circle');

    let angle = 0;
    const check = Object.assign(Object.create(app.AsteroidCheck), { _cameraAngle: () => angle, _angleSource: 'as in the test' });
    const equipment = { telescope, sensor, telescopeName: 'T', sensorName: 'S' };
    const checked = check._checkTarget({ name: 'Field', ...center, body: null, imagingStartJD: START, imagingEndJD: END, exposureTime: 300 },
        orbits, table, equipment, SITES.home);
    assert.deepStrictEqual(Array.from(checked.found, f => f.name), ['1 Ceres', '2026 AB12'], 'brightest first');
    const report = { equipment, location: SITES.home, targets: [checked], epochJD: 2461200.5, downloadedAt: Date.parse(NOW) };
    const rows = () => Array.from(check._rows(checked, report), r => [r.asteroid.name, r.index, check._inFrameText(r.passage)]);

    const [first, last] = rows();
    assert.deepStrictEqual(first, ['2026 AB12', 1, 'Yes'], 'the fainter one, in the frame, comes first');
    assert.deepStrictEqual(last.slice(0, 2), ['1 Ceres', 0]);
    assert.match(last[2], /^Outside by \d+′$/);
    const html = check._reportHtml(report);
    assert.match(html, /camera at 0°, as in the test/);
    assert.ok(html.indexOf('2026 AB12') < html.indexOf('1 Ceres'));

    angle = 45;
    assert.deepStrictEqual(rows()[0], ['1 Ceres', 0, 'Yes']);
    angle = null;
    assert.deepStrictEqual(rows().map(r => r[2]), ['—', '—']);
    assert.match(check._reportHtml(report), /has no Rotation/);
    assert.strictEqual(check._inFrameText({ inFrame: 'none', outsideArcmin: 0.3 }), 'Outside by less than 1′');
});

test('an asteroid made the current target is the target database\'s record, or carries its orbit and is never fetched (Issue #532)', async () => {
    const { MinorPlanetOrbits } = app;
    const vesta = { object: 'MP 4', common: 'Vesta', type: 'MPLAN' };
    context.DataManager = { getTargets: () => [{ object: 'M 31', ra: 0.71, dec: 41.27 }, vesta] };
    assert.strictEqual(MinorPlanetOrbits.targetForAsteroid({ name: '4 Vesta', elements: VESTA }), vesta);
    assert.deepStrictEqual(['4 Vesta', '12345', '2019 AB12', '2019 AB', '4321 P-L', '2040 T-2', '1950 Wyse'].map(n => MinorPlanetOrbits.asteroidNumber(n)),
        ['4', '12345', null, null, null, null, '1950']);

    const target = MinorPlanetOrbits.targetForAsteroid({ name: '2026 AB12', elements: ASTEROIDS[3].elements });
    let requests = 0;
    context.fetch = async () => { requests++; throw new Error('no network'); };
    const invoked = invoke;
    invoke = async () => { requests++; throw new Error('no network'); };
    await MinorPlanetOrbits.refresh([target]);
    invoke = invoked;
    assert.strictEqual(requests, 0);

    // The same place as the list's track, and no other night's
    const track = app.getMinorPlanetTrack(target.elements, SITES.home);
    const position = MinorPlanetOrbits.positionOf(target, SITES.home);
    for (const jd of [START, START + 30]) {
        assert.ok(app.getAngularSeparation(position.ra(jd).ra, position.ra(jd).dec, track(jd).ra, track(jd).dec) < 1e-9);
    }
});
