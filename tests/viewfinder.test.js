/**
 * viewfinder.test.js
 * Viewfinder: Wider mode's drag listeners and Field Coverage (Issue #331).
 */

const { test } = require('node:test');
const assert = require('node:assert');
const { loadApp, get } = require('./lib/app-context');

const context = loadApp(['js/config.js', 'js/dropdown.js', 'js/utils-time.js', 'js/fov-calculations.js', 'js/fov-canvas.js', 'js/fov-annotation.js', 'js/fov-controller.js']);
Object.assign(context, { AbortController, DOMException });
// setupEventListeners wires the night's date box (Issue #469); its own tests are date-input.test.js
context.DateInput = { set() {}, attach() {}, attachStepButtons() {} };
const { FOVCalculations, FOVCanvas, FOVView } = get(context, '({ FOVCalculations, FOVCanvas, FOVView })');
// The real sky projection, for the tests that don't stub FOVHips
const FOVHipsReal = get(loadApp(['js/config.js', 'js/fov-hips.js']), 'FOVHips');

// A canvas that counts the listeners added to it
const fakeCanvas = () => ({ added: [], addEventListener(type) { this.added.push(type); }, style: {}, classList: { add() {}, remove() {} } });

test('Wider reloads keep one set of drag listeners on the canvas (Issue #331)', () => {
    const canvas = fakeCanvas();
    FOVCanvas.canvas = canvas;
    const calls = [];
    for (let i = 0; i < 5; i++) FOVCanvas.setupDragListeners(() => calls.push(i));
    assert.deepStrictEqual([...canvas.added].sort(), ['pointercancel', 'pointerdown', 'pointermove', 'pointerup']);
    FOVCanvas._onDrag();
    assert.deepStrictEqual(calls, [4], 'only the latest callback runs');

    // Back to Actual replaces the canvas (removeDragListeners); the next Wider load sets up the new one
    const next = fakeCanvas();
    FOVCanvas.canvas = next;
    FOVCanvas.setupDragListeners(() => {});
    assert.deepStrictEqual([...next.added].sort(), ['pointercancel', 'pointerdown', 'pointermove', 'pointerup']);
});

test('Field Coverage: a round target and a nearly round one differ by under 0.1% (Issue #331)', () => {
    const fov = { fovWidthArcmin: 60, fovHeightArcmin: 40 };
    FOVView.isTargetInView = () => true;
    const coverage = (sizeMax, sizeMin) => {
        FOVView.currentTarget = { size_max: String(sizeMax), size_min: String(sizeMin), pos_angle: 0 };
        return FOVView.getFieldCoverage(fov);
    };
    const round = coverage(10, 10);
    const oval = coverage(10, 9.99);
    // The oval's area is smaller by just its 0.1% smaller side, not the 27% the square gave
    assert.ok(Math.abs(round - oval) / round <= 0.0011, `${round} vs ${oval}`);
    assert.ok(Math.abs(round - Math.PI * 25 / 2400 * 100) < 1e-9, 'circle area, π·r²');
});

test('Without a position angle the target is a circle its major axis wide, and Field Coverage follows it (Issue #467)', () => {
    const fov = { fovWidthArcmin: 60, fovHeightArcmin: 40 };
    FOVView.isTargetInView = () => true;
    FOVView.currentTarget = { size_max: '10', size_min: '4', pos_angle: null };
    assert.deepStrictEqual({ ...FOVView.targetShape() }, { majorArcmin: 10, minorArcmin: 10, positionAngle: null });
    assert.ok(Math.abs(FOVView.getFieldCoverage(fov) - Math.PI * 25 / 2400 * 100) < 1e-9);
    FOVView.currentTarget = { size_max: '10', size_min: '4', pos_angle: 35 };
    assert.deepStrictEqual({ ...FOVView.targetShape() }, { majorArcmin: 10, minorArcmin: 4, positionAngle: 35 });
    FOVView.currentTarget = { size_max: '', size_min: '', pos_angle: 35 };
    assert.strictEqual(FOVView.targetShape(), null);
});

test('A position angle points the major axis north through east on the sky image, the camera turning it (Issue #467)', () => {
    const fov = get(loadApp(['js/config.js', 'js/astro-core.js', 'js/fov-hips.js', 'js/fov-calculations.js']), 'FOVCalculations');
    const deg = rad => rad * 180 / Math.PI;
    // Same within the 180° an axis has either way
    const sameAxis = (a, b) => Math.abs(((a - b) % 180 + 270) % 180 - 90) < 0.01;
    const center = { raDeg: 150, decDeg: 30 };
    const target = { ra: 10, dec: 30 };
    // North is up (−y): canvas −90°. East is left (−x): canvas 180°
    assert.ok(sameAxis(deg(fov.getAxisAngles(center, target, 0, 0).sky), -90));
    assert.ok(sameAxis(deg(fov.getAxisAngles(center, target, 90, 0).sky), 180));
    // 45° is up and to the left
    assert.ok(sameAxis(deg(fov.getAxisAngles(center, target, 45, 0).sky), -135));
    // Turning the camera 30° turns the sky, and the axis, 30° the other way in the frame
    const turned = fov.getAxisAngles(center, target, 45, 30);
    assert.ok(sameAxis(deg(turned.sky), -135));
    assert.ok(sameAxis(deg(turned.frame), -165));
    // Off the center near the pole, north on the image leans toward the pole, and the axis with it
    const nearPole = fov.getAxisAngles({ raDeg: 0, decDeg: 85 }, { ra: 6, dec: 83 }, 0, 0);
    assert.ok(!sameAxis(deg(nearPole.sky), -90), deg(nearPole.sky));
});

test('the Viewfinder follows its telescope and sensor being edited or deleted (Issue #393)', async () => {
    const elements = {}, listeners = {};
    const element = () => ({ textContent: '', innerHTML: '', dataset: {}, appendChild() {}, addEventListener() {} });
    context.document = {
        getElementById: id => (elements[id] ??= element()),
        createElement: element,
        addEventListener: (type, handler) => { listeners[type] = handler; },
        removeEventListener: () => {},
    };
    const telescopes = { Refractor: { focalLength: 400, aperture: 80, multiplier: 1 } };
    const sensors = { Camera: { pixelSizeX: 3.76, pixelSizeY: 3.76, resolutionX: 6248, resolutionY: 4176 } };
    context.DataManager = {
        getTelescopes: () => telescopes, getTelescope: name => telescopes[name],
        getSensors: () => sensors, getSensor: name => sensors[name],
        getImagingTelescopes: () => telescopes, getImagingSensors: () => sensors,
    };
    const selected = { telescope: 'Refractor', sensor: 'Camera' };
    context.SettingsManager = {
        getSelectedTelescope: () => selected.telescope, setSelectedTelescope: async name => { selected.telescope = name; },
        getSelectedSensor: () => selected.sensor, setSelectedSensor: async name => { selected.sensor = name; },
    };
    const { calculate, clearResults } = FOVView;
    let calculations = 0, cleared = 0;
    FOVView.calculate = () => { calculations++; };
    FOVView.clearResults = () => { cleared++; };
    try {
        FOVView.populateTelescopeDropdown();
        FOVView.populateSensorDropdown();

        // Edited: recalculated with the equipment as saved now
        await listeners['telescopes-updated']();
        assert.strictEqual(calculations, 1);
        assert.strictEqual(elements['fov-telescope-label'].textContent, 'Refractor');

        // Deleted: the selection and its label are cleared
        delete telescopes.Refractor;
        await listeners['telescopes-updated']();
        assert.strictEqual(calculations, 2);
        assert.strictEqual(selected.telescope, null);
        assert.strictEqual(elements['fov-telescope-label'].textContent, 'Select telescope...');
        assert.strictEqual(selected.sensor, 'Camera');
        delete sensors.Camera;
        await listeners['sensors-updated']();
        assert.strictEqual(selected.sensor, null);
        assert.strictEqual(elements['fov-sensor-label'].textContent, 'Select sensor...');

        // With nothing selected the results clear, and the snapshot caption names no equipment
        FOVView.calculate = calculate;
        await FOVView.calculate();
        assert.strictEqual(cleared, 1);
    } finally {
        Object.assign(FOVView, { calculate, clearResults });
        FOVView._telescopesHandler = FOVView._sensorsHandler = null;
    }
});

// A stub DOM whose elements keep their listeners, for the Viewfinder's own code
const stubDocument = () => {
    const elements = {};
    const element = () => ({
        textContent: '', innerHTML: '', value: '', checked: false, dataset: {}, style: {}, listeners: {},
        classList: { add() {}, remove() {}, toggle() {} },
        appendChild() {}, setAttribute() {}, querySelectorAll: () => [],
        // A dropdown's trigger and menu, for Dropdown.wire
        querySelector: () => element(),
        addEventListener(type, handler) { this.listeners[type] = handler; },
    });
    return {
        elements,
        getElementById: id => (elements[id] ??= element()),
        createElement: element, querySelector: () => null,
        addEventListener() {}, removeEventListener() {}, dispatchEvent() {},
    };
};

test('a sky image still downloading from a previous visit never replaces the new one (Issue #391)', async () => {
    context.VisibilityTargets = { currentTarget: null, loadLastTarget() {} };
    context.document = stubDocument();
    context.window = { addEventListener() {}, removeEventListener() {} };
    // init() reads the remembered Annotate setting (Issue #465), and
    // tonight at the selected location (Issue #469)
    context.SettingsManager = { ...context.SettingsManager, getFovAnnotate: () => false,
        getFovAnnotateSteps: () => ({ circleStep: 4, nameStep: 4 }), getSelectedLocation: () => null };
    context.DataManager = { ...context.DataManager, getLocation: () => null };
    const builds = [];
    context.FOVHips = { buildImage: ({ raDeg }) => new Promise(resolve => builds.push(() => resolve(`sky-of-ra-${raDeg}`))) };
    context.Image = class { set src(url) { this.url = url; this.onload(); } };
    const saved = { ...FOVView };
    const savedCanvasInit = FOVCanvas.init;
    context.DSSCache = {
        get: async () => FOVView.currentTarget.cached ?? null,
        save: async () => {},
    };
    Object.assign(FOVView, {
        frameCenter: () => ({ raDeg: FOVView.currentTarget.ra * 15, decDeg: FOVView.currentTarget.dec }),
        drawActual() {}, populateTelescopeDropdown() {}, populateSensorDropdown() {},
        setupEventListeners() {}, syncSelections() {},
    });
    FOVCanvas.init = () => {};
    try {
        const fov = { fovWidth: 1, fovHeight: 0.7 };
        FOVView.currentTarget = { ra: 2.545, dec: 61.45 };       // IC 1805, not cached
        const slow = FOVView.fetchAndRenderDSS(fov);
        await new Promise(setImmediate);
        assert.strictEqual(builds.length, 1);

        // Leave the view and come back to M 31, whose image is cached
        FOVView.destroy();
        FOVView.init();
        FOVView.currentTarget = { ra: 0.712, dec: 41.27, cached: 'sky-of-m31' };
        await FOVView.fetchAndRenderDSS(fov);
        assert.strictEqual(FOVCanvas.dssImage.url, 'sky-of-m31');

        builds[0]();
        await slow;
        assert.strictEqual(FOVCanvas.dssImage.url, 'sky-of-m31', 'IC 1805 replaced M 31');
    } finally {
        Object.assign(FOVView, saved);
        delete context.DSSCache;
        FOVCanvas.init = savedCanvasInit;
        FOVCanvas.dssImage = null;
    }
});

test('starting a second sky image aborts the first one\'s download, caches nothing for it and shows no error (Issue #463)', async () => {
    context.document = stubDocument();
    const downloads = [];
    context.FOVHips = {
        buildImage: ({ raDeg }, onProgress, signal) => new Promise((resolve, reject) => {
            downloads.push({ raDeg, signal });
            signal.addEventListener('abort', () => reject(new DOMException('The operation was aborted.', 'AbortError')));
            if (raDeg === 83.8) resolve('sky-second');
        })
    };
    context.Image = class { set src(url) { this.url = url; this.onload(); } };
    const saved = [];
    context.DSSCache = { get: async () => null, save: async (key, url) => { saved.push(url); } };
    const toasts = [];
    context.UIManager = { showToast: (message, type) => toasts.push({ message, type }) };
    const savedView = { ...FOVView };
    Object.assign(FOVView, {
        frameCenter: () => ({ raDeg: FOVView.currentTarget.ra * 15, decDeg: FOVView.currentTarget.dec }),
        drawActual() {}, lastDSSFailureToastKey: null,
    });
    try {
        const fov = { tanWidthArcmin: 60, tanHeightArcmin: 40 };
        FOVView.currentTarget = { ra: 2.545, dec: 61.45 };
        const first = FOVView.fetchAndRenderDSS(fov);
        await new Promise(setImmediate);
        assert.strictEqual(downloads.length, 1);
        assert.strictEqual(downloads[0].signal.aborted, false);

        FOVView.currentTarget = { ra: 83.8 / 15, dec: -5.4 };
        await FOVView.fetchAndRenderDSS(fov);
        await first;
        assert.strictEqual(downloads[0].signal.aborted, true, 'the first download is aborted');
        assert.strictEqual(downloads[1].signal.aborted, false, 'the second is not');
        assert.deepStrictEqual(saved, ['sky-second'], 'only the second is cached');
        assert.deepStrictEqual(toasts, [], 'no error toast');
        assert.strictEqual(FOVCanvas.dssImage.url, 'sky-second');

        // Leaving the Viewfinder aborts a download under way too
        FOVView.currentTarget = { ra: 2.545, dec: 61.45 };
        const third = FOVView.fetchAndRenderDSS(fov);
        await new Promise(setImmediate);
        FOVView.destroy();
        await third;
        assert.strictEqual(downloads[2].signal.aborted, true);
        assert.deepStrictEqual(toasts, []);
        assert.strictEqual(saved.length, 1);
    } finally {
        Object.assign(FOVView, savedView);
        delete context.DSSCache;
        delete context.UIManager;
        FOVCanvas.dssImage = null;
    }
});

test('a target at RA 0h or Dec 0° still gets a sky image (Issue #433)', async () => {
    context.document = stubDocument();
    const builds = [];
    context.FOVHips = { buildImage: ({ raDeg, decDeg }) => { builds.push([raDeg, decDeg]); return Promise.resolve('sky'); } };
    context.Image = class { set src(url) { this.url = url; this.onload(); } };
    context.DSSCache = { get: async () => null, save: async () => {} };
    const saved = { ...FOVView };
    Object.assign(FOVView, {
        frameCenter: () => ({ raDeg: FOVView.currentTarget.ra * 15, decDeg: FOVView.currentTarget.dec }),
        drawActual() {},
    });
    try {
        const fov = { fovWidth: 1, fovHeight: 0.7 };
        for (const target of [{ ra: 0, dec: 30 }, { ra: 5.5, dec: 0 }]) {
            FOVView.currentTarget = target;
            await FOVView.fetchAndRenderDSS(fov);
        }
        assert.deepStrictEqual(builds, [[0, 30], [82.5, 0]]);
    } finally {
        Object.assign(FOVView, saved);
        delete context.DSSCache;
        FOVCanvas.dssImage = null;
    }
});

test('a sky image whose every server timed out blames a slow connection, not the servers (Issue #432)', async () => {
    context.document = stubDocument();
    context.DSSCache = { get: async () => null, save: async () => {} };
    const toasts = [];
    context.UIManager = { showToast: (message, type) => toasts.push({ message, type }) };
    const saved = { ...FOVView };
    Object.assign(FOVView, { frameCenter: () => ({ raDeg: 83.8, decDeg: -5.4 }), _widerCenter: { raDeg: 83.8, decDeg: -5.4 }, lastDSSFailureToastKey: null });
    try {
        const fov = { tanWidthArcmin: 60, tanHeightArcmin: 40 };
        FOVView.currentTarget = { ra: 5.59, dec: -5.4 };
        context.FOVHips = { buildImage: async () => { throw Object.assign(new Error('no answer'), { timedOut: true }); } };
        await FOVView.fetchAndRenderDSS(fov);
        context.FOVHips = { buildImage: async () => { throw Object.assign(new Error('HTTP 503'), { timedOut: false }); } };
        await FOVView.fetchAndRenderDSSLarge(fov);
        assert.deepStrictEqual(toasts.map(t => t.type), ['error', 'error']);
        assert.match(toasts[0].message, /connection may be slow/);
        assert.match(toasts[1].message, /no sky survey server answered/);
    } finally {
        Object.assign(FOVView, saved);
        delete context.DSSCache;
        delete context.UIManager;
    }
});

test('ticking an overlay checkbox redraws without building the sky image again (Issue #391)', () => {
    context.document = stubDocument();
    const saved = { ...FOVView };
    let calculations = 0, draws = 0;
    // Redrawn from the last calculation's field (redrawView)
    Object.assign(FOVView, { calculate() { calculations++; }, drawActual() { draws++; }, largerMode: false, lastFOVData: {} });
    try {
        FOVView.setupEventListeners();
        for (const id of ['fov-show-target', 'fov-show-moon', 'fov-show-crosshair']) {
            context.document.elements[id].listeners.change({ target: { checked: true } });
        }
        assert.strictEqual(calculations, 0);
        assert.strictEqual(draws, 3);
        assert.strictEqual(FOVView.showTarget, true);
    } finally {
        Object.assign(FOVView, saved);
        delete FOVView.lastFOVData;     // set by calculate(), not declared
    }
});

test('rotation stays in (−180°, 180°] whether typed or turned, and ↺/↻ turn one degree from the keyboard (Issue #433)', () => {
    context.document = stubDocument();
    const saved = { ...FOVView };
    const savedAngle = FOVCanvas.dragBoxAngle;
    Object.assign(FOVView, { drawActual() {}, largerMode: false });
    try {
        FOVView.setupEventListeners();
        const { elements } = context.document;
        const input = elements['fov-rotation-input'];
        const keyClick = { detail: 0 };

        FOVCanvas.dragBoxAngle = 179;
        elements['fov-rotate-cw'].listeners.click(keyClick);
        assert.strictEqual(FOVCanvas.dragBoxAngle, 180);
        elements['fov-rotate-cw'].listeners.click(keyClick);
        assert.strictEqual(FOVCanvas.dragBoxAngle, -179);
        assert.strictEqual(input.value, -179);

        // A pointer's click has already turned on pointerdown
        elements['fov-rotate-ccw'].listeners.click({ detail: 1 });
        assert.strictEqual(FOVCanvas.dragBoxAngle, -179);
        elements['fov-rotate-ccw'].listeners.click(keyClick);
        elements['fov-rotate-ccw'].listeners.click(keyClick);
        assert.strictEqual(FOVCanvas.dragBoxAngle, 179);

        input.value = '400';
        input.listeners.input();
        assert.strictEqual(FOVCanvas.dragBoxAngle, 40);
        input.listeners.change();
        assert.strictEqual(input.value, 40);
        input.value = '-180';
        input.listeners.input();
        assert.strictEqual(FOVCanvas.dragBoxAngle, 180);
        input.value = '';
        input.listeners.input();
        assert.strictEqual(FOVCanvas.dragBoxAngle, 0);
    } finally {
        Object.assign(FOVView, saved);
        FOVCanvas.dragBoxAngle = savedAngle;
    }
});

test('the snapshot closes on Escape and when the Viewfinder is left (Issue #433)', () => {
    const doc = stubDocument();
    const keydown = [];
    let removed = 0;
    const element = doc.createElement;
    Object.assign(doc, {
        addEventListener(type, handler) { if (type === 'keydown') keydown.push(handler); },
        removeEventListener(type, handler) { if (type === 'keydown') keydown.splice(keydown.indexOf(handler), 1); },
        body: { appendChild() {} },
        createElement: () => ({
            ...element(), getContext: () => ({ drawImage() {} }), toDataURL: () => '', remove() { removed++; },
        }),
    });
    context.document = doc;
    const saved = { ...FOVView };
    const savedCanvas = FOVCanvas.canvas;
    FOVCanvas.canvas = { width: 10, height: 10 };
    Object.assign(FOVView, { drawSnapshotCaption() {}, snapshotCaptionLines: () => [], canCopySnapshot: () => false });
    try {
        FOVView.takeSnapshot();
        keydown[0]({ key: 'Enter' });
        assert.strictEqual(removed, 0);
        keydown[0]({ key: 'Escape' });
        assert.strictEqual(removed, 1);
        assert.strictEqual(keydown.length, 0, 'the key listener goes with it');

        FOVView.takeSnapshot();
        FOVView.destroy();
        assert.strictEqual(removed, 2);
        assert.strictEqual(keydown.length, 0);
    } finally {
        Object.assign(FOVView, saved);
        FOVCanvas.canvas = savedCanvas;
    }
});

test('Wider works without the DSS image, and ticking or unticking it there keeps the mode and the dragged frame (Issue #536)', async () => {
    const doc = stubDocument();
    context.document = doc;
    context.FOVHips = FOVHipsReal;
    const option = mode => ({ dataset: { mode }, disabled: false, active: false,
        classList: { toggle(name, on) { if (name === 'active') option[mode].active = on; } }, closest() { return this; } });
    option.actual = option('actual');
    option.larger = option('larger');
    const toggle = doc.getElementById('fov-mode-toggle');
    toggle.querySelectorAll = () => [option.actual, option.larger];
    doc.querySelector = selector => selector.includes('larger') ? option.larger : null;

    const frame = { tanWidthArcmin: 60, tanHeightArcmin: 40 };
    const saved = { ...FOVView };
    const canvas = { width: FOVCanvas.width, height: FOVCanvas.height, dragBox: FOVCanvas.dragBox, dragBoxAngle: FOVCanvas.dragBoxAngle,
        largeImage: FOVCanvas.largeImage, removeDragListeners: FOVCanvas.removeDragListeners, setupDragListeners: FOVCanvas.setupDragListeners,
        renderBackground: FOVCanvas.renderBackground, drawDragBox: FOVCanvas.drawDragBox, clear: FOVCanvas.clear,
        drawNorthMarker: FOVCanvas.drawNorthMarker, drawAnnotations: FOVCanvas.drawAnnotations };
    let drawn = [], onDrag = null, answer = null;
    Object.assign(FOVCanvas, { width: 900, height: 600, dragBox: null, dragBoxAngle: 0, largeImage: null,
        removeDragListeners() { FOVCanvas.dragBox = null; FOVCanvas.largeImage = null; },
        setupDragListeners(callback) { onDrag = callback; },
        clear() { drawn = []; }, renderBackground() { drawn.push('sky'); }, drawDragBox() { drawn.push('frame'); },
        drawNorthMarker() {}, drawAnnotations() {} });
    context.DSSCache = { get: () => new Promise(resolve => { answer = resolve; }), save: async () => {} };
    context.Image = class { set src(url) { this.onload(); } };
    Object.assign(FOVView, { largerMode: false, wideField: false, showDSS: false, annotate: false, lastFOVData: frame,
        currentTarget: { ra: 5, dec: 20 }, _offsetCenter: null, _frameDragged: false, _boxDragged: false, _targetInView: true,
        displayTargetInfo() {}, displayResults() {}, getFieldCoverage: () => null, drawActual() { drawn = ['actual']; },
        // calculate() with the equipment chosen
        calculate() {
            if (this.largerMode) { FOVCanvas.largeImage = null; this.startWider(frame); this.redrawLargeMode(frame); }
            else this.drawActual(frame);
        } });
    const drag = (dx, dy) => { FOVCanvas.dragBox.x += dx; FOVCanvas.dragBox.y += dy; onDrag(); };
    const box = () => ({ ...FOVCanvas.dragBox });
    try {
        FOVView.setupEventListeners();
        const click = opt => toggle.listeners.click({ target: opt });
        const dss = checked => doc.elements['fov-show-dss'].listeners.change({ target: { checked } });
        const overlay = () => doc.elements['fov-show-crosshair'].listeners.change({ target: { checked: true } });

        FOVView.updateWiderAvailability();
        assert.strictEqual(option.larger.disabled, false);
        click(option.larger);
        assert.ok(FOVView.largerMode && option.larger.active && !option.actual.active, 'the switch names Wider');
        assert.deepStrictEqual(drawn, ['frame'], 'the frame over a black sky');
        drag(0, -100);
        const put = box();
        // 100 of 600 px up, the view 120′ high
        assert.ok(Math.abs(FOVView._shownCenter.decDeg - 20 - 20 / 60) < 1e-3, 'the center follows the frame');

        // The image comes behind the frame, wherever it is by then
        let done = dss(true);
        assert.deepStrictEqual(drawn, ['frame']);
        drag(50, 0);
        put.x += 50;
        answer('sky');
        await done;
        assert.deepStrictEqual(drawn, ['sky', 'frame']);
        assert.deepStrictEqual(box(), put, 'the image leaves the frame where it is');

        // Unticked, it's gone for good, and the frame stays
        await dss(false);
        assert.ok(FOVView.largerMode && option.larger.active, 'still in Wider');
        for (const redraw of [() => {}, overlay, () => drag(0, 0)]) {
            redraw();
            assert.deepStrictEqual(drawn, ['frame']);
        }
        assert.deepStrictEqual(box(), put);

        // Unticked while it downloads, it never arrives
        done = dss(true);
        await dss(false);
        answer('sky');
        await done;
        assert.deepStrictEqual(drawn, ['frame']);

        // Actual opens where the frame was left
        const center = { ...FOVView._shownCenter };
        click(option.actual);
        assert.deepStrictEqual(drawn, ['actual']);
        assert.deepStrictEqual({ ...FOVView.frameCenter() }, center);

        FOVView.wideField = true;
        FOVView.updateWiderAvailability();
        assert.strictEqual(option.larger.disabled, true, 'not in the 15° field');
    } finally {
        Object.assign(FOVView, saved);
        Object.assign(FOVCanvas, canvas);
        delete FOVView.lastFOVData;
        delete context.DSSCache;
    }
});

test('Without the DSS image, Wider follows a moving target from night to night until its frame is dragged (Issue #536)', () => {
    context.document = stubDocument();
    context.FOVHips = FOVHipsReal;
    const frame = { tanWidthArcmin: 60, tanHeightArcmin: 40 };
    const saved = { view: { ...FOVView }, width: FOVCanvas.width, height: FOVCanvas.height, dragBox: FOVCanvas.dragBox,
        setup: FOVCanvas.setupDragListeners, vt: context.VisibilityTargets };
    let ra = 5;
    Object.assign(FOVCanvas, { width: 900, height: 600, setupDragListeners() {} });
    Object.assign(FOVView, { largerMode: true, wideField: false, showDSS: false, lastFOVData: frame, _offsetCenter: null,
        _frameDragged: false, currentTarget: { ra, dec: 10, moving: true }, placeTarget: () => ({ ra, dec: 10, moving: true }),
        updateTonightButton() {}, displayTargetInfo() {}, redrawView() {} });
    context.VisibilityTargets = { currentTarget: {} };
    try {
        FOVView.startWider(frame);
        ra = 5.1;
        FOVView.setNight('2027-01-01');
        assert.ok(Math.abs(FOVView._widerCenter.raDeg - 76.5) < 1e-9, 'follows the target');

        FOVCanvas.dragBox.x += 90;
        FOVView._boxDragged = true;
        const put = { ...FOVView.dragBoxCenter(frame) };
        ra = 5.2;
        FOVView.setNight('2027-01-02');
        assert.deepStrictEqual({ ...FOVView.dragBoxCenter(frame) }, put, 'a dragged frame stays');
    } finally {
        Object.assign(FOVView, saved.view);
        delete FOVView.lastFOVData;
        Object.assign(FOVCanvas, { width: saved.width, height: saved.height, dragBox: saved.dragBox, setupDragListeners: saved.setup });
        context.VisibilityTargets = saved.vt;
    }
});

test('Turning the camera in Wider keeps a dragged frame on its place in the sky, and opens Wider around it when that goes off the canvas (Issue #537)', () => {
    context.document = stubDocument();
    context.FOVHips = FOVHipsReal;
    const frame = { tanWidthArcmin: 60, tanHeightArcmin: 40 };
    const saved = { view: { ...FOVView }, width: FOVCanvas.width, height: FOVCanvas.height, dragBox: FOVCanvas.dragBox,
        angle: FOVCanvas.dragBoxAngle, setup: FOVCanvas.setupDragListeners };
    let opened = 0;
    Object.assign(FOVCanvas, { width: 900, height: 600, dragBoxAngle: 0, setupDragListeners() {} });
    Object.assign(FOVView, { largerMode: true, wideField: false, _offsetCenter: null, _frameDragged: false,
        currentTarget: { ra: 5, dec: 60 }, redrawView() {}, calculate() { opened++; this.startWider(frame); } });
    try {
        FOVView.startWider(frame);
        const middle = { ...FOVCanvas.dragBox };
        FOVView.turnCamera(-161);
        assert.deepStrictEqual({ ...FOVCanvas.dragBox }, middle, 'a frame not dragged stays in the middle');

        // 100 px right at 0°; the camera at 90° turns the sky, and the frame, to 100 px up
        FOVView.turnCamera(0);
        FOVCanvas.dragBox.x += 100;
        FOVView._boxDragged = true;
        const spot = FOVView.dragBoxCenter(frame);
        FOVView.turnCamera(90);
        assert.ok(Math.abs(FOVCanvas.dragBox.x - middle.x) < 1e-6 && Math.abs(FOVCanvas.dragBox.y - (middle.y - 100)) < 1e-6);
        for (let deg = 91; deg <= 180; deg++) FOVView.turnCamera(deg);
        assert.ok(separationArcmin(FOVView.dragBoxCenter(frame), spot) < 0.01, 'on the same sky');
        assert.strictEqual(opened, 0);

        // 400 px to the side is off a canvas 600 px high once it's turned upright
        FOVCanvas.dragBox.x = middle.x + 400;
        const far = FOVView.dragBoxCenter(frame);
        FOVView.turnCamera(90);
        assert.strictEqual(opened, 1);
        assert.deepStrictEqual({ ...FOVCanvas.dragBox }, middle);
        assert.ok(separationArcmin(FOVView._widerCenter, far) < 0.01, 'Wider opens around the frame');
    } finally {
        Object.assign(FOVView, saved.view);
        Object.assign(FOVCanvas, { width: saved.width, height: saved.height, dragBox: saved.dragBox, dragBoxAngle: saved.angle, setupDragListeners: saved.setup });
    }
});

// Angular distance in arcminutes between two {raDeg, decDeg}
const separationArcmin = (a, b) => {
    const r = Math.PI / 180;
    const cos = Math.sin(a.decDeg * r) * Math.sin(b.decDeg * r)
        + Math.cos(a.decDeg * r) * Math.cos(b.decDeg * r) * Math.cos((a.raDeg - b.raDeg) * r);
    return Math.acos(Math.min(1, cos)) / r * 60;
};

test('A frame placed in Wider opens in Actual where it was placed, at any declination (Issue #390)', () => {
    const FOVHips = FOVHipsReal;
    context.FOVHips = FOVHipsReal;
    const r = Math.PI / 180;
    // 400 mm on APS-C, the Wider image 3x the field each way
    const fovData = { tanWidthArcmin: 3.36 * 60, tanHeightArcmin: 2.25 * 60 };
    const canvas = { width: 900, height: 603 };
    const box = { width: 300, height: 201 };
    const saved = { canvas: FOVCanvas.canvas, width: FOVCanvas.width, height: FOVCanvas.height, dragBox: FOVCanvas.dragBox, widerCenter: FOVView._widerCenter };
    // Put the frame's center on a sky position, through the image's projection
    const placeOn = (center, spot) => {
        const plane = FOVHips.skyToTan(center.raDeg * r, center.decDeg * r, spot.raDeg * r, spot.decDeg * r);
        const xArcsec = plane.xi / r * 3600, yArcsec = plane.eta / r * 3600;
        FOVCanvas.dragBox = {
            ...box,
            x: canvas.width / 2 - xArcsec / (fovData.tanWidthArcmin * 60 * 3 / canvas.width) - box.width / 2,
            y: canvas.height / 2 - yArcsec / (fovData.tanHeightArcmin * 60 * 3 / canvas.height) - box.height / 2
        };
        FOVView._widerCenter = center;
        return FOVView.dragBoxCenter(fovData);
    };
    try {
        FOVCanvas.canvas = canvas;
        FOVCanvas.width = canvas.width;
        FOVCanvas.height = canvas.height;
        // Heart to Soul, the issue's two-panel mosaic (catalog positions)
        const heart = { raDeg: 2.545 * 15, decDeg: 61.457 };
        const soul = { raDeg: 2.853 * 15, decDeg: 60.402 };
        assert.ok(separationArcmin(placeOn(heart, soul), soul) < 0.1, 'IC 1805 to IC 1848');
        // One frame north-east, and a corner of the Wider image, up to ±85°
        for (const decDeg of [0, 30, 60, 70, 80, 85, -85]) {
            const center = { raDeg: 100, decDeg };
            for (const [east, north] of [[1, 1], [1.4, 1.4], [-1, 0]]) {
                const plane = { xi: east * 3.36 * r, eta: north * 2.25 * r };
                const { ra, dec } = FOVHips.tanToSky(center.raDeg * r, decDeg * r, plane.xi, plane.eta);
                const spot = { raDeg: ((ra / r) + 360) % 360, decDeg: dec / r };
                const got = placeOn(center, spot);
                assert.ok(separationArcmin(got, spot) < 0.1, `Dec ${decDeg}, ${east}/${north} frames: ${separationArcmin(got, spot)}′`);
            }
        }
    } finally {
        FOVCanvas.canvas = saved.canvas;
        FOVCanvas.width = saved.width;
        FOVCanvas.height = saved.height;
        FOVCanvas.dragBox = saved.dragBox;
        FOVView._widerCenter = saved.widerCenter;
    }
});

test('The target is placed in the frame by the frame image\'s projection (Issue #390)', () => {
    const { FOVCalculations } = get(context, '({ FOVCalculations })');
    context.FOVHips = FOVHipsReal;
    // Same RA, 1° north: straight up the frame, 60′, at any declination
    for (const dec of [0, 60, 80]) {
        const offset = FOVCalculations.getTargetFrameOffset({ raDeg: 40, decDeg: dec }, { ra: 40 / 15, dec: dec + 1 }, 0);
        assert.ok(Math.abs(offset.skyX) < 1e-9 && Math.abs(offset.skyY + Math.tan(Math.PI / 180) * 180 / Math.PI * 60) < 1e-6, `Dec ${dec}`);
    }
    // At Dec 80, 1h of RA east is 2.6° on the sky but the projection puts it at tan(2.6°)
    const r = Math.PI / 180;
    const center = { raDeg: 40, decDeg: 80 };
    const offset = FOVCalculations.getTargetFrameOffset(center, { ra: 40 / 15 + 1 / 15, dec: 80 }, 0);
    const xi = Math.cos(80 * r) * Math.sin(r) / (Math.sin(80 * r) ** 2 + Math.cos(80 * r) ** 2 * Math.cos(r));
    assert.ok(Math.abs(offset.skyX + xi / r * 60) < 1e-6);
    // Turning the camera moves the target around the center, never nearer or farther
    const turned = FOVCalculations.getTargetFrameOffset(center, { ra: 40 / 15 + 1 / 15, dec: 80 }, 90);
    assert.ok(Math.abs(Math.hypot(turned.frameX, turned.frameY) - Math.hypot(offset.skyX, offset.skyY)) < 1e-9);
    // The far side of the sky is never in the frame
    const far = FOVCalculations.getTargetFrameOffset({ raDeg: 0, decDeg: 0 }, { ra: 12, dec: 0 }, 0);
    assert.strictEqual(FOVCalculations.isInFrame(far, { tanWidthArcmin: 60, tanHeightArcmin: 40 }), false);
});

test('the Center box carries 60.0 seconds into the minutes and wraps RA at 24 h (Issue #403)', () => {
    assert.deepStrictEqual({ ...FOVView.formatCenterCoords({ raDeg: 5.58332 * 15, decDeg: -5.3999917 }) },
        { ra: '05h 35m 00.0s', dec: '-05° 24′ 00.0″' });
    assert.deepStrictEqual({ ...FOVView.formatCenterCoords({ raDeg: 359.99999, decDeg: 22.5 }) },
        { ra: '00h 00m 00.0s', dec: '+22° 30′ 00.0″' });
    // Near a whole hour and a whole degree the carry reaches them (Issue #434)
    assert.deepStrictEqual({ ...FOVView.formatCenterCoords({ raDeg: (6 - 0.01 / 3600) * 15, decDeg: 10 - 0.01 / 3600 }) },
        { ra: '06h 00m 00.0s', dec: '+10° 00′ 00.0″' });
    assert.deepStrictEqual({ ...FOVView.formatCenterCoords({ raDeg: (23 + 59 / 60 + 59.94 / 3600) * 15, decDeg: -(89 + 59 / 60 + 59.96 / 3600) }) },
        { ra: '23h 59m 59.9s', dec: '-90° 00′ 00.0″' });
});

test('Every overlay drawn over the sky takes its color and blend from the theme (Issue #407)', () => {
    // Night's values: a theme whose every overlay is red, drawn without the difference blend
    const theme = {
        '--fov-background': '#000000', '--fov-frame': '#993333', '--fov-marker': '#cc4444',
        '--fov-marker-blend': 'source-over', '--fov-outline-shadow': '#000000',
        '--fov-target-fill': 'rgba(204, 68, 68, 0.2)', '--fov-target-outline': 'rgba(221, 85, 85, 0.9)',
        '--fov-moon-fill': 'rgba(221, 102, 68, 0.2)', '--fov-moon-ring': '#771a1a',
        '--fov-moon-dash': 'rgba(221, 102, 68, 0.9)', '--fov-wider-shade': 'rgba(10, 0, 0, 0.6)',
        '--fov-annotation': 'rgba(204, 68, 68, 0.9)', '--fov-annotation-current': '#e06050',
        '--fov-annotation-halo': 'rgba(0, 0, 0, 0.85)',
    };
    const used = new Set();
    const ctx = new Proxy({ measureText: text => ({ width: text.length * 6 }) }, {
        get: (obj, key) => key in obj ? obj[key] : () => {},
        set: (obj, key, value) => {
            if (['fillStyle', 'strokeStyle', 'globalCompositeOperation'].includes(key)) used.add(value);
            obj[key] = value;
            return true;
        },
    });
    const saved = { canvas: FOVCanvas.canvas, ctx: FOVCanvas.ctx, dragBox: FOVCanvas.dragBox, showMoon: FOVCanvas.showMoon,
        showCrosshair: FOVCanvas.showCrosshair, dssImage: FOVCanvas.dssImage,
        document: context.document, getComputedStyle: context.getComputedStyle, SettingsManager: context.SettingsManager };
    try {
        context.document = { documentElement: {} };
        context.SettingsManager = { scaledPx: px => px };
        context.getComputedStyle = () => ({ getPropertyValue: name => ` ${theme[name] ?? ''}` });
        FOVCanvas.canvas = { width: 300, height: 200 };
        ctx.canvas = FOVCanvas.canvas;
        FOVCanvas.width = 300;
        FOVCanvas.height = 200;
        FOVCanvas.ctx = ctx;
        FOVCanvas.dssImage = null;
        FOVCanvas.showMoon = true;
        FOVCanvas.showCrosshair = true;

        // Actual, with the target, the Moon and Annotate's markers (Issue #465)
        const annotated = (label, frameX, current) => ({ label, frameX, frameY: 0, sizeArcmin: 5, current, labeled: true });
        FOVCanvas.render({ tanWidthArcmin: 60, tanHeightArcmin: 40 }, { size_max: 20, size_min: 10, skyX: 0, skyY: 0 },
            [annotated('M 1', 0, true), annotated('M 2', 20, false)]);
        // Wider: its shade, frame and crosshair
        FOVCanvas.clear();
        FOVCanvas.initDragBox();
        FOVCanvas.drawDragBox();
        FOVCanvas.drawNorthMarker();

        assert.deepStrictEqual([...used].sort(), [...new Set(Object.values(theme))].sort());
    } finally {
        Object.assign(FOVCanvas, { canvas: saved.canvas, ctx: saved.ctx, dragBox: saved.dragBox, showMoon: saved.showMoon,
            showCrosshair: saved.showCrosshair, dssImage: saved.dssImage });
        context.document = saved.document;
        context.getComputedStyle = saved.getComputedStyle;
        context.SettingsManager = saved.SettingsManager;
    }
});

test('The box dragged in the 15° field is where it was put, at any camera angle, and turning the field off opens there', () => {
    context.FOVHips = FOVHipsReal;
    const frame = { tanWidthArcmin: 48, tanHeightArcmin: 48 };
    const saved = { view: { ...FOVView }, width: FOVCanvas.width, height: FOVCanvas.height,
        dragBox: FOVCanvas.dragBox, angle: FOVCanvas.dragBoxAngle, remove: FOVCanvas.removeDragListeners };
    // Where the field draws the box for the frame's center
    const place = () => {
        const { raDeg, decDeg } = FOVView.frameCenter();
        FOVCanvas.placeDragBox(FOVCalculations.getTargetFrameOffset(FOVView.viewCenter(), { ra: raDeg / 15, dec: decDeg },
            FOVCanvas.dragBoxAngle), frame, FOVView.viewFOVData(frame));
    };
    Object.assign(FOVCanvas, { width: 600, height: 600, removeDragListeners() { FOVCanvas.dragBox = null; } });
    Object.assign(FOVView, { calculate() {}, updateWiderAvailability() {}, updateTonightButton() {}, displayTargetInfo() {},
        redrawView() {}, drawActual: place, lastFOVData: frame, largerMode: false, showDSS: true });
    const vt = context.VisibilityTargets;
    context.VisibilityTargets = { currentTarget: {} };
    try {
        for (const [dec, angle] of [[0, 0], [41, 30], [-70, -125], [80, 180]]) {
            const target = { ra: 0.1, dec, moving: true };
            Object.assign(FOVView, { currentTarget: target, placeTarget: () => ({ ra: 0.2, dec, moving: true }),
                _offsetCenter: null, _wideCenter: null, _frameDragged: false, wideField: false });
            FOVCanvas.dragBoxAngle = angle;
            FOVView.setWideField(true);
            place();
            // A 48′ frame in 15° across 600 px: 32 px, in the middle
            assert.ok(Math.abs(FOVCanvas.dragBox.width - 32) < 1e-9 && Math.abs(FOVCanvas.dragBox.x - 284) < 1e-6);
            // Dragged up by a third of the field; the box is then drawn where it was put
            FOVCanvas.dragBox.x = 384;
            FOVCanvas.dragBox.y = 84;
            FOVView.dragRealFrame();
            assert.ok(Math.abs(FOVCanvas.dragBox.x - 384) < 1e-6 && Math.abs(FOVCanvas.dragBox.y - 84) < 1e-6, `Dec ${dec}, ${angle}°`);
            const put = { ...FOVView.frameCenter() };
            assert.ok(Math.abs(separationArcmin(put, { raDeg: 1.5, decDeg: dec })
                - Math.atan(Math.hypot(100, 200) * 1.5 / 60 * Math.PI / 180) * 180 / Math.PI * 60) < 0.01);
            if (angle === 0) assert.ok(put.decDeg > dec && put.raDeg > 300, 'up is north, right is west');

            // Another night moves the target; a dragged box and the field stay
            FOVView.setNight('2027-01-01');
            assert.deepStrictEqual({ ...FOVView.frameCenter() }, put);
            assert.ok(Math.abs(FOVView.viewCenter().raDeg - 1.5) < 1e-9);
            FOVView.setWideField(false);
            assert.deepStrictEqual({ ...FOVView.viewCenter() }, put, 'off opens on the box');
            // On again, the field is centered on it
            FOVView.setWideField(true);
            assert.deepStrictEqual({ ...FOVView.viewCenter() }, put);
            FOVView.recenter();
            assert.ok(Math.abs(FOVView.viewCenter().raDeg - 3) < 1e-9 && Math.abs(FOVView.frameCenter().raDeg - 3) < 1e-9);

            // Not dragged, the box follows the target over the held field
            FOVView.currentTarget = target;
            FOVView.setNight('2027-01-02');
            assert.ok(Math.abs(FOVView.frameCenter().raDeg - 3) < 1e-9 && Math.abs(FOVView.viewCenter().raDeg - 1.5) < 1e-9);
            FOVView.setWideField(false);
            assert.ok(Math.abs(FOVView.viewCenter().raDeg - 3) < 1e-9, 'off centers on the target');
        }
    } finally {
        Object.assign(FOVView, saved.view);
        Object.assign(FOVCanvas, { width: saved.width, height: saved.height, dragBox: saved.dragBox,
            dragBoxAngle: saved.angle, removeDragListeners: saved.remove });
        context.VisibilityTargets = vt;
    }
});

test('The sky image and canvas use the tangent-plane extent sensor / focal length (Issue #433)', () => {
    // A 36 x 24 mm sensor: the true plane width is sensor / f, wider than the
    // angle's own 2 atan(sensor / 2f) read as a length, by 4% at 50 mm
    const sensor = { resolutionX: 6000, resolutionY: 4000, pixelSizeX: 6, pixelSizeY: 6 };
    const rad = Math.PI / 180;
    for (const [focalLength, wanted] of [[135, 0.001], [50, 0.04], [14, 0.29]]) {
        const fov = FOVCalculations.calculateFOV({ focalLength, aperture: 50, multiplier: 1 }, sensor);
        assert.ok(Math.abs(fov.tanWidthArcmin - 36 / focalLength / rad * 60) < 1e-9, `${focalLength} mm`);
        // The frame's edge sits at tan(half the angle), so a point at the
        // edge of the plane image is that far out
        const edge = Math.tan(fov.fovWidth / 2 * rad);
        assert.ok(Math.abs(fov.tanWidthArcmin / 60 * rad / 2 - edge) < 1e-9);
        // The old image took the angle as the plane's width: how much less sky
        const shown = 1 - (fov.fovWidth * rad / 2) / edge;
        assert.ok(Math.abs(shown - wanted) < 0.005, `${focalLength} mm: ${shown}`);
    }
    // A target at the frame's edge is in the frame, just inside, and out just past it
    const fov = FOVCalculations.calculateFOV({ focalLength: 14, aperture: 50, multiplier: 1 }, sensor);
    const half = fov.tanWidthArcmin / 2;
    assert.strictEqual(FOVCalculations.isInFrame({ frameX: half * 0.99, frameY: 0 }, fov), true);
    assert.strictEqual(FOVCalculations.isInFrame({ frameX: half * 1.01, frameY: 0 }, fov), false);
});

test('The view draws in CSS pixels on a canvas of devicePixelRatio times as many, and on any other canvas at its size (Issue #433)', () => {
    const transforms = [];
    const ctxFor = canvas => new Proxy({ canvas }, {
        get: (obj, key) => key in obj ? obj[key] : () => {},
        set: (obj, key, value) => { obj[key] = value; return true; },
    });
    const draw = ctx => { ctx.setTransform = (...m) => transforms.push(m); };
    const view = { width: 300, height: 200, style: {}, parentElement: { clientWidth: 300 } };
    const other = { width: 1200, height: 800 };
    other.getContext = () => ctxFor(other);
    const saved = { canvas: FOVCanvas.canvas, ctx: FOVCanvas.ctx, width: FOVCanvas.width, height: FOVCanvas.height,
        document: context.document, getComputedStyle: context.getComputedStyle, window: context.window };
    try {
        context.document = { documentElement: {} };
        context.getComputedStyle = () => ({ getPropertyValue: () => '' });
        context.window = { devicePixelRatio: 2, innerHeight: 10000 };
        FOVCanvas.canvas = view;
        FOVCanvas.width = 0;
        FOVCanvas.height = 0;
        FOVCanvas.sizeToFrame({ tanWidthArcmin: 90, tanHeightArcmin: 60 });
        assert.deepStrictEqual([FOVCanvas.width, FOVCanvas.height, view.width, view.height], [300, 200, 600, 400]);
        assert.deepStrictEqual([view.style.width, view.style.height], ['300px', '200px']);

        FOVCanvas.ctx = ctxFor(view);
        draw(FOVCanvas.ctx);
        FOVCanvas.clear();
        FOVCanvas.drawOn(other, () => {
            const ctx = FOVCanvas.ctx;
            assert.strictEqual(ctx.canvas, other);
            draw(ctx);
            FOVCanvas.clear();
        });
        assert.strictEqual(FOVCanvas.ctx.canvas, view, 'the view is drawn on again afterwards');
        assert.deepStrictEqual(transforms, [[2, 0, 0, 2, 0, 0], [4, 0, 0, 4, 0, 0]]);
    } finally {
        Object.assign(FOVCanvas, { canvas: saved.canvas, ctx: saved.ctx, width: saved.width, height: saved.height });
        context.document = saved.document;
        context.getComputedStyle = saved.getComputedStyle;
        context.window = saved.window;
    }
});

test('the snapshot caption is drawn in the snapshot\'s own pixels, inside it, after the view redrawn at its scale (Issue #433)', () => {
    let transform = [2, 0, 0, 2, 0, 0];           // as the view's redraw leaves it
    const boxes = [];
    const ctx = {
        setTransform(...m) { transform = m; },
        measureText: text => ({ width: text.length * 10 }),
        fillRect(x, y, w, h) { boxes.push([x, y, w, h].map((v, i) => v * transform[i % 2 === 0 ? 0 : 3])); },
        fillText() {},
    };
    const canvas = { width: 1200, height: 800, getContext: () => ctx };
    const saved = { document: context.document, getComputedStyle: context.getComputedStyle };
    try {
        context.document = { body: {} };
        context.getComputedStyle = () => ({ fontFamily: 'sans-serif' });
        FOVView.drawSnapshotCaption(canvas, ['M 31 · Andromeda Galaxy', 'Rotation 0°']);
    } finally {
        Object.assign(context, saved);
    }
    const [[x, y, w, h]] = boxes;
    assert.ok(x >= 0 && y >= 0 && x + w <= canvas.width && y + h <= canvas.height, `caption box ${[x, y, w, h]} inside 1200 × 800`);
});
