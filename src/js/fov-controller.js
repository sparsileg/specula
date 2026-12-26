/**
 * fov-controller.js
 * Field of View view controller
 */

const FOVView = {
    followsCurrentTarget: true,     // redraws on current-target-changed
    currentTarget: null,
    // The time planets and minor planets are placed at, and the night's
    // track times: { jd, location, marks: [{ jd, label }] } (Issue #462
    // step 2); with a moving current target, its note and night's motion
    sky: null,
    // The night shown, YYYY-MM-DD: tonight on the first visit, then kept
    // through a new target, an orbit and leaving the view, until the app
    // closes; tonight left as tonight follows the calendar (Issue #469)
    nightDate: null,
    // A close pass's night and moment, { date, jd }, which planets and minor
    // planets are placed at on that night, until another night (Issue #473)
    _passTime: null,
    // The 15° field switch, kept until the app closes (Issue #469)
    wideField: false,
    // DSS image, Target size, Full moon and Crosshair: their first state,
    // and as the last visit left them, kept until the app closes
    VIEW_OPTION_DEFAULTS: { showDSS: true, showTarget: false, showMoon: false, showCrosshair: false },
    _viewOptions: null,
    showDSS: false,
    showTarget: true,
    annotate: false,                // the Annotate checkbox, remembered (Issue #465)
    annotateSteps: null,            // how many it circles and names, as steps, remembered
    annotated: [],                  // the objects last circled, for Copy visible targets
    // The camera angle an asteroid list opened its target with, until another
    // target is shown: { targetName, angleDeg } (Issue #531)
    _listAngle: null,
    _closestText: null,             // a moving target's Closest line (Issue #469)
    largerMode: false,
    actualModeState: null,
    lastToastKey: null,
    dssRenderGeneration: 0,
    // Aborts the sky image download under way (Issue #463)
    _skyRequest: null,
    lastDSSFailureToastKey: null,

    /**
     * Render the FOV view
     */
    render() {
        const template = document.getElementById('fov-template');
        const appDiv = document.getElementById('app');

        if (!template || !appDiv) {
            console.error('FOV template or app div not found');
            return;
        }

        appDiv.innerHTML = '';
        const content = template.content.cloneNode(true);
        appDiv.appendChild(content);
        this.init();

        // Rebuild for a new current target, as on a fresh visit
        if (!this._targetChangedHandler) {
            this._targetChangedHandler = () => this.render();
            document.addEventListener('current-target-changed', this._targetChangedHandler);
        }
        // The canvas labels are sized by the font size when drawn (Issue #443)
        if (!this._appearanceHandler) {
            this._appearanceHandler = () => this.refit();
            document.addEventListener('appearance-changed', this._appearanceHandler);
        }

        // Dispatch view loaded event
        document.dispatchEvent(new CustomEvent('fov-view-loaded'));
    },

    /**
     * Initialize FOV view
     */
    init() {
        // Reset DSS state on each view load
        this.showDSS = false;
        this.showTarget = true;
        this.lastToastKey = null;
        this.largerMode = false;
        // Never reset: a download from an earlier visit must stay stale (Issue #391)
        this.dssRenderGeneration++;
        this._skyRequest?.abort();
        this.actualModeState = null;
        this._offsetCenter = null;     // the frame's center once off the target
        this._frameDragged = false;    // it was dragged there, not held while the night stepped
        this._wideCenter = null;       // the 15° field's center once off the target
        this._widerCenter = null;
        this._shownCenter = null;
        this._boxDragged = false;
        this._targetInView = true;
        this.lastDSSFailureToastKey = null;
        FOVCanvas.dssImage = null;

        // Initialize canvas
        FOVCanvas.init('fov-canvas');

        // Populate dropdowns
        this.populateTelescopeDropdown();
        this.populateSensorDropdown();

        this.nightDate ??= TimeUtils.getTonightString();

        // Load current target if available
        if (typeof VisibilityTargets !== 'undefined') {
            // Always load last selected target to pick up any change since last visit
            VisibilityTargets.loadLastTarget();
            if (VisibilityTargets.currentTarget) {
                this.currentTarget = this.placeTarget(VisibilityTargets.currentTarget);
                this.displayTargetInfo();
            }
        }

        // North up, or the angle an asteroid list opened its target with (Issue #531)
        if (this._listAngle?.targetName !== VisibilityTargets.currentTarget?.object) this._listAngle = null;
        FOVCanvas.dragBoxAngle = FOVCalculations.normalizeRotation(this._listAngle?.angleDeg ?? 0);

        // Setup event listeners
        this.setupEventListeners();

        // Refit the view to its space when the window or the card resizes
        if (this._resizeObserver) this._resizeObserver.disconnect();
        if (this._windowResizeHandler) window.removeEventListener('resize', this._windowResizeHandler);
        let resizeTimer = null;
        this._windowResizeHandler = () => {
            clearTimeout(resizeTimer);
            resizeTimer = setTimeout(() => this.refit(), APP_CONFIG.RESIZE_REDRAW_DELAY_MS);
        };
        window.addEventListener('resize', this._windowResizeHandler);
        const canvasWrap = document.querySelector('.fov-canvas-wrap');
        if (canvasWrap && typeof ResizeObserver !== 'undefined') {
            let lastWidth = canvasWrap.clientWidth;
            this._resizeObserver = new ResizeObserver(() => {
                if (canvasWrap.clientWidth === lastWidth) return;
                lastWidth = canvasWrap.clientWidth;
                this._windowResizeHandler();
            });
            this._resizeObserver.observe(canvasWrap);
        }

        // The view options as the last visit left them, or their defaults
        const options = this._viewOptions ?? this.VIEW_OPTION_DEFAULTS;
        const showMoonCheckbox = document.getElementById('fov-show-moon');
        if (showMoonCheckbox) {
            showMoonCheckbox.checked = options.showMoon;
            FOVCanvas.setShowMoon(options.showMoon);
        }

        const showDSSCheckbox = document.getElementById('fov-show-dss');
        if (showDSSCheckbox) {
            showDSSCheckbox.checked = options.showDSS;
            this.showDSS = options.showDSS;
        }
        this.updateWiderAvailability();

        // A planet or minor planet has no target outline; Annotate draws
        // its track (Issue #465)
        const showTargetCheckbox = document.getElementById('fov-show-target');
        if (showTargetCheckbox) {
            const moving = Boolean(this.currentTarget?.moving);
            showTargetCheckbox.checked = options.showTarget && !moving;
            showTargetCheckbox.disabled = moving;
            this.showTarget = showTargetCheckbox.checked;
        }

        const showCrosshairCheckbox = document.getElementById('fov-show-crosshair');
        if (showCrosshairCheckbox) {
            showCrosshairCheckbox.checked = options.showCrosshair;
            FOVCanvas.showCrosshair = options.showCrosshair;
        }

        // Annotate is remembered between visits (Issue #465)
        this.annotate = SettingsManager.getFovAnnotate();
        const annotateCheckbox = document.getElementById('fov-annotate');
        if (annotateCheckbox) annotateCheckbox.checked = this.annotate;
        this.annotateSteps = SettingsManager.getFovAnnotateSteps();
        this._annotateMenusKey = null;
        document.getElementById('fov-annotate-options')?.classList.toggle('active', this.annotate);

        // Restore larger mode toggle visual state
        const modeToggle = document.getElementById('fov-mode-toggle');
        if (modeToggle) {
            modeToggle.querySelectorAll('.mode-toggle-option').forEach(el => {
                el.classList.toggle('active', el.dataset.mode === (this.largerMode ? 'larger' : 'actual'));
            });
        }

        const rotInput = document.getElementById('fov-rotation-input');
        if (rotInput) rotInput.value = FOVCanvas.dragBoxAngle;

        const dateInput = document.getElementById('fov-date');
        if (dateInput) DateInput.set(dateInput, this.nightDate);
        this.updateTonightButton();
        const wideField = document.getElementById('fov-wide-field');
        if (wideField) wideField.checked = this.wideField;
        const wideFieldLabel = document.getElementById('fov-wide-field-label');
        if (wideFieldLabel) wideFieldLabel.textContent = `${APP_CONFIG.FOV_WIDE_FIELD_DEG}° field`;

        this.syncSelections();
    },

    /**
     * Populate telescope dropdown
     */
    populateTelescopeDropdown() {
        const menu = document.getElementById('fov-telescope-menu');
        if (!menu) return;

        menu.innerHTML = '';
        const placeholder = document.createElement('div');
        placeholder.className = 'astryx-dropdown-item';
        placeholder.dataset.value = '';
        placeholder.textContent = 'Select telescope...';
        menu.appendChild(placeholder);

        // Guide scopes frame no image (Issue #506)
        const telescopes = DataManager.getImagingTelescopes();
        Object.keys(telescopes).forEach(name => {
            const item = document.createElement('div');
            item.className = 'astryx-dropdown-item';
            item.dataset.value = name;
            item.textContent = name;
            menu.appendChild(item);
        });
        // Equipment is managed from where it's chosen (Issue #493)
        Dropdown.appendManageItem(menu, 'Manage equipment…', () => UIManager.openManageEquipmentModal('telescopes'));

        // Refresh event for when telescopes are added, edited or deleted (Issue #393)
        if (!this._telescopesHandler) {
            this._telescopesHandler = () => { this.populateTelescopeDropdown(); return this.syncSelections(); };
            document.addEventListener('telescopes-updated', this._telescopesHandler);
        }
    },

    /**
     * Populate sensor dropdown
     */
    populateSensorDropdown() {
        const menu = document.getElementById('fov-sensor-menu');
        if (!menu) return;

        menu.innerHTML = '';
        const placeholder = document.createElement('div');
        placeholder.className = 'astryx-dropdown-item';
        placeholder.dataset.value = '';
        placeholder.textContent = 'Select sensor...';
        menu.appendChild(placeholder);

        const sensors = DataManager.getImagingSensors();
        Object.keys(sensors).forEach(name => {
            const item = document.createElement('div');
            item.className = 'astryx-dropdown-item';
            item.dataset.value = name;
            item.textContent = name;
            menu.appendChild(item);
        });
        Dropdown.appendManageItem(menu, 'Manage equipment…', () => UIManager.openManageEquipmentModal('sensors'));

        // Refresh event for when sensors are added, edited or deleted (Issue #393)
        if (!this._sensorsHandler) {
            this._sensorsHandler = () => { this.populateSensorDropdown(); return this.syncSelections(); };
            document.addEventListener('sensors-updated', this._sensorsHandler);
        }
    },

    /**
     * Switch between Actual and Wider: the switch, the overlays Wider turns
     * off, and the drag frame and wider image, which leaving Wider clears
     */
    setMode(larger) {
        this.largerMode = larger;
        document.getElementById('fov-mode-toggle')?.querySelectorAll('.mode-toggle-option').forEach(el => {
            el.classList.toggle('active', el.dataset.mode === (larger ? 'larger' : 'actual'));
        });
        const showTarget = document.getElementById('fov-show-target');
        const showMoon = document.getElementById('fov-show-moon');
        if (larger) {
            // Wider centers on the current center, dragged-to or target — Issue #223
            // Save current checkbox states before switching to wider
            this.actualModeState = { showTarget: showTarget?.checked, showMoon: showMoon?.checked };
            // Uncheck target and moon for wider mode
            if (showTarget) { showTarget.checked = false; this.showTarget = false; }
            if (showMoon) { showMoon.checked = false; FOVCanvas.setShowMoon(false); }
        } else {
            // Restore checkbox states when returning to actual
            if (this.actualModeState) {
                if (showTarget) { showTarget.checked = this.actualModeState.showTarget; this.showTarget = this.actualModeState.showTarget; }
                if (showMoon) { showMoon.checked = this.actualModeState.showMoon; FOVCanvas.setShowMoon(this.actualModeState.showMoon); }
            }

            this.keepDraggedFrame();
            FOVCanvas.removeDragListeners();
        }
        this.calculate();
    },

    /**
     * A frame dragged in Wider becomes the new center, and the original
     * target stops being the reference (Issue #96)
     */
    keepDraggedFrame() {
        if (!FOVCanvas.dragBox || !this.largeFOVData || !this._boxDragged) return;
        this._offsetCenter = this.dragBoxCenter(this.largeFOVData);
        this._frameDragged = true;
        this._boxDragged = false;
    },

    /**
     * Wider can't be chosen in the 15° field, three times which is too
     * wide for one sky image (Issue #469)
     */
    updateWiderAvailability() {
        const wider = document.querySelector('#fov-mode-toggle .mode-toggle-option[data-mode="larger"]');
        if (wider) wider.disabled = this.wideField;
    },

    /**
     * Turn the 15° field on or off, leaving Wider for it. On, it's centered
     * where the frame is, with the real frame outlined there if it was
     * dragged there, else on the target. Off, the frame is the one outlined
     * (Issue #469)
     */
    setWideField(on) {
        if (on) {
            if (this.largerMode) this.keepDraggedFrame();
            this._wideCenter = this._offsetCenter;
            if (!this._frameDragged) this._offsetCenter = null;
        } else {
            this._wideCenter = null;
            FOVCanvas.removeDragListeners();
        }
        this.wideField = on;
        this.updateWiderAvailability();
        if (this.largerMode) this.setMode(false);
        else this.calculate();
    },

    /**
     * The real frame dragged in the 15° field: it stays where it's put, and
     * the field stays where it is, nothing downloaded
     */
    dragRealFrame() {
        const viewData = this.viewFOVData(this.lastFOVData);
        this._wideCenter ??= this.viewCenter();
        this._offsetCenter = this.dragBoxCenter(viewData);
        this._frameDragged = true;
        this.drawActual(viewData);
    },

    /**
     * Turn the camera: the sky turns in the view, and a frame dragged in
     * Wider stays on its place in the sky. If that takes it off the canvas,
     * Wider opens again around it (Issue #537)
     */
    turnCamera(angleDeg) {
        const center = this.largerMode && this._boxDragged ? this.dragBoxCenter(this.largeFOVData) : null;
        FOVCanvas.dragBoxAngle = angleDeg;
        if (center) {
            const place = FOVCalculations.getTargetFrameOffset(this._widerCenter,
                { ra: center.raDeg / 15, dec: center.decDeg }, angleDeg);
            FOVCanvas.placeDragBox(place, this.largeFOVData, this.widerFOVData(this.largeFOVData));
            if (!FOVCanvas.dragBoxInView()) {
                this.keepDraggedFrame();
                this.calculate();
                return;
            }
        }
        this.redrawView();
    },

    /** The view Wider draws: three times the frame each way on the tangent plane */
    widerFOVData(fovData) {
        return { ...fovData, tanWidthArcmin: fovData.tanWidthArcmin * 3, tanHeightArcmin: fovData.tanHeightArcmin * 3 };
    },

    /**
     * The span and size of the sky image for a view: a square covering its
     * diagonal, so the sky can turn inside it without bare corners
     * (on the tangent plane the image is projected to, Issue #433; the span
     * in the degrees buildPixels takes, plane units read as radians)
     * @returns {{fovDeg: number, sizePx: number}}
     */
    skyImageSize({ tanWidthArcmin, tanHeightArcmin }) {
        const diagonalArcmin = Math.hypot(tanWidthArcmin, tanHeightArcmin);
        return {
            fovDeg: diagonalArcmin / 60,
            sizePx: Math.round(APP_CONFIG.FOV_DSS_FRAME_PIXELS * diagonalArcmin / Math.max(tanWidthArcmin, tanHeightArcmin))
        };
    },

    /**
     * The frame the view draws: the equipment's, or in the 15° field the
     * same shape with its long side FOV_WIDE_FIELD_DEG (Issue #469)
     */
    viewFOVData(fovData) {
        return this.wideField ? FOVCalculations.scaleToLongSide(fovData, APP_CONFIG.FOV_WIDE_FIELD_DEG * 60) : fovData;
    },

    /**
     * Center the frame on the target where it is on the night shown, with a
     * new sky image; in Wider, the Wider image (Issue #469)
     */
    recenter() {
        this._offsetCenter = null;
        this._frameDragged = false;
        this._wideCenter = null;
        this._boxDragged = false;
        this.calculate();
    },

    /**
     * Show the saved telescope and sensor selections and calculate with
     * them as they're saved now. A selection whose equipment was deleted
     * is cleared (Issue #393)
     */
    async syncSelections() {
        let telescope = SettingsManager.getSelectedTelescope();
        // Guide gear made from imaging gear isn't pickable here (Issue #506)
        if (telescope && !DataManager.getImagingTelescopes()[telescope]) {
            telescope = null;
            await SettingsManager.setSelectedTelescope(null);
        }
        let sensor = SettingsManager.getSelectedSensor();
        if (sensor && !DataManager.getImagingSensors()[sensor]) {
            sensor = null;
            await SettingsManager.setSelectedSensor(null);
        }

        const telescopeLabel = document.getElementById('fov-telescope-label');
        if (telescopeLabel) telescopeLabel.textContent = telescope ?? 'Select telescope...';
        const sensorLabel = document.getElementById('fov-sensor-label');
        if (sensorLabel) sensorLabel.textContent = sensor ?? 'Select sensor...';

        this.calculate();
    },

    /**
     * Setup event listeners
     */
    setupEventListeners() {
        // Telescope selection
        const telescopeDropdown = document.getElementById('fov-telescope-dropdown');
        if (telescopeDropdown) {
            Dropdown.wire(telescopeDropdown, {
                label: document.getElementById('fov-telescope-label'),
                onSelect: async (item) => {
                    await SettingsManager.setSelectedTelescope(item.dataset.value || null);
                    this.calculate();
                }
            });
        }

        // Sensor selection
        const sensorDropdown = document.getElementById('fov-sensor-dropdown');
        if (sensorDropdown) {
            Dropdown.wire(sensorDropdown, {
                label: document.getElementById('fov-sensor-label'),
                onSelect: async (item) => {
                    await SettingsManager.setSelectedSensor(item.dataset.value || null);
                    this.calculate();
                }
            });
        }

        // Show moon checkbox
        const showMoonCheckbox = document.getElementById('fov-show-moon');
        if (showMoonCheckbox) {
            showMoonCheckbox.addEventListener('change', (e) => {
                FOVCanvas.setShowMoon(e.target.checked);
                // Overlays only redraw; the sky image doesn't change (Issue #391)
                this.redrawView();
            });
        }

        // Target outline toggle
        const showTargetCheckbox = document.getElementById('fov-show-target');
        if (showTargetCheckbox) {
            showTargetCheckbox.addEventListener('change', (e) => {
                this.showTarget = e.target.checked;
                this.redrawView();
            });
        }

        // Crosshair toggle
        const showCrosshairCheckbox = document.getElementById('fov-show-crosshair');
        if (showCrosshairCheckbox) {
            showCrosshairCheckbox.addEventListener('change', (e) => {
                FOVCanvas.showCrosshair = e.target.checked;
                this.redrawView();
            });
        }

        // Annotate: the catalog objects in the view (Issue #465)
        const annotateCheckbox = document.getElementById('fov-annotate');
        if (annotateCheckbox) {
            annotateCheckbox.addEventListener('change', async (e) => {
                this.annotate = e.target.checked;
                document.getElementById('fov-annotate-options')?.classList.toggle('active', this.annotate);
                this.redrawView();
                await SettingsManager.setFovAnnotate(this.annotate);
            });
        }
        // How many to circle, and how many of those to name: fewer circles
        // take the names down with them
        const circlesDropdown = document.getElementById('fov-annotate-circles-dropdown');
        if (circlesDropdown) {
            Dropdown.wire(circlesDropdown, { onSelect: item => {
                const circleStep = Number(item.dataset.step);
                this.setAnnotateSteps(circleStep, Math.min(this.annotateSteps.nameStep, circleStep));
            } });
        }
        const namesDropdown = document.getElementById('fov-annotate-names-dropdown');
        if (namesDropdown) {
            Dropdown.wire(namesDropdown, { onSelect: item =>
                this.setAnnotateSteps(this.annotateSteps.circleStep, Number(item.dataset.step)) });
        }
        document.getElementById('fov-annotate-copy')?.addEventListener('click', () => this.copyAnnotated());

        // DSS background toggle
        const showDSSCheckbox = document.getElementById('fov-show-dss');
        if (showDSSCheckbox) {
            showDSSCheckbox.addEventListener('change', async (e) => {
                this.showDSS = e.target.checked;
                if (!this.showDSS) {
                    FOVCanvas.dssImage = null;
                    FOVCanvas.largeImage = null;
                    // An image still downloading is no longer wanted
                    this.dssRenderGeneration++;
                    this._skyRequest?.abort();
                    this.hideSkyLoading();
                }
                // In Wider only the image comes or goes: the frame stays
                // where it was dragged (Issue #536)
                if (this.largerMode && FOVCanvas.dragBox) {
                    this.redrawView();
                    if (this.showDSS) await this.fetchAndRenderDSSLarge(this.largeFOVData);
                } else {
                    await this.calculate();
                }
            });
        }

        // Wider mode toggle
        const modeToggle = document.getElementById('fov-mode-toggle');
        if (modeToggle) {
            modeToggle.addEventListener('click', (e) => {
                const option = e.target.closest('.mode-toggle-option');
                if (!option || option.disabled) return;
                const larger = option.dataset.mode === 'larger';
                if (larger !== this.largerMode) this.setMode(larger);
            });
        }

        // The night: a date or a step moves the planets and minor planets,
        // not the sky image (Issue #469)
        const dateInput = document.getElementById('fov-date');
        if (dateInput) {
            DateInput.attach(dateInput, date => this.setNight(date));
            DateInput.attachStepButtons('fov', dateInput, date => this.setNight(date));
            document.getElementById('fov-tonight-btn')?.addEventListener('click', () => {
                const tonight = TimeUtils.getTonightString();
                DateInput.set(dateInput, tonight);
                this.setNight(tonight);
            });
        }

        // The 15° field, and Recenter target (Issue #469)
        document.getElementById('fov-wide-field')?.addEventListener('change', e => this.setWideField(e.target.checked));
        document.getElementById('fov-recenter-btn')?.addEventListener('click', () => this.recenter());

        // Rotation controls: one range, (−180°, 180°], whatever sets the angle (Issue #433)
        const rotInput = document.getElementById('fov-rotation-input');
        const setRotation = (deg) => {
            this.turnCamera(FOVCalculations.normalizeRotation(deg));
            if (this._listAngle) this._listAngle.angleDeg = FOVCanvas.dragBoxAngle;
        };
        if (rotInput) {
            rotInput.addEventListener('input', () => {
                const typed = parseFloat(rotInput.value);
                setRotation(Number.isFinite(typed) ? typed : 0);
            });
            // Once typing is done, the field shows the angle in range (400 → 40)
            rotInput.addEventListener('change', () => { rotInput.value = FOVCanvas.dragBoxAngle; });
        }

        // ↺/↻ turn one degree on press, and keep turning while held, with
        // mouse, pen or touch; Enter or Space on the focused button turns
        // one degree, as a click with no pointer press (Issue #433)
        const holdToRotate = (button, step) => {
            if (!button) return;
            let holdTimeout = null;
            let repeatInterval = null;
            const turn = () => {
                setRotation(FOVCanvas.dragBoxAngle + step);
                if (rotInput) rotInput.value = FOVCanvas.dragBoxAngle;
            };
            // Stopped by a release anywhere, and once the button has left
            // the page, or a view rebuilt during the press turns for ever (Issue #497)
            const stop = () => {
                clearTimeout(holdTimeout);
                clearInterval(repeatInterval);
                holdTimeout = null;
                repeatInterval = null;
                document.removeEventListener('pointerup', stop);
            };
            button.addEventListener('pointerdown', (e) => {
                if (e.button !== 0) return;
                stop();
                turn();
                document.addEventListener('pointerup', stop);
                holdTimeout = setTimeout(() => {
                    repeatInterval = setInterval(() => button.isConnected ? turn() : stop(), APP_CONFIG.FOV_ROTATE_REPEAT_MS);
                }, APP_CONFIG.FOV_ROTATE_HOLD_DELAY_MS);
            });
            ['pointerleave', 'pointercancel'].forEach(type => button.addEventListener(type, stop));
            button.addEventListener('click', (e) => {
                if (e.detail === 0) turn();
            });
        };
        holdToRotate(document.getElementById('fov-rotate-ccw'), -1);
        holdToRotate(document.getElementById('fov-rotate-cw'), 1);

        // Snapshot button
        const snapshotBtn = document.getElementById('fov-snapshot-btn');
        if (snapshotBtn) {
            snapshotBtn.addEventListener('click', () => this.takeSnapshot());
        }

        // Manage telescopes button
        const manageTelBtn = document.getElementById('fov-manage-telescopes-btn');
        if (manageTelBtn) {
            manageTelBtn.addEventListener('click', () => {
                UIManager.openManageTelescopesModal();
            });
        }

        // Manage sensors button
        const manageSensBtn = document.getElementById('fov-manage-sensors-btn');
        if (manageSensBtn) {
            manageSensBtn.addEventListener('click', () => {
                UIManager.openManageSensorsModal();
            });
        }
    },

    /**
     * The target as the view draws it. Planets and minor planets are
     * placed where they are on the night shown (skyTime), and Annotate
     * draws their track from dusk to dawn (Issue #465); a minor planet
     * with no orbit yet is held back while its orbit is fetched, and the
     * view drawn again with it (Issue #462 step 2)
     * @returns {Object|null} the target, or a copy at the placed RA/Dec
     */
    placeTarget(target) {
        this._unplaced = null;
        this._closestText = null;
        if (this._asteroid?.targetName !== target?.object || this._asteroid?.date !== this.nightDate) this._asteroid = null;
        const location = DataManager.getLocation(SettingsManager.getSelectedLocation());
        this.nightDate ??= TimeUtils.getTonightStringAt(location);
        this.sky = this.skyTime(location, this.nightDate);
        if (hasFixedPosition(target)) return target;

        const position = MinorPlanetOrbits.positionOf(target, location);
        MinorPlanetOrbits.refresh([target]).then(fetched => {
            if (fetched && VisibilityTargets.currentTarget === target && App.currentView === this) this.render();
        });
        if (!position) {
            this._unplaced = target;
            return null;
        }
        const { jd, marks } = this.sky;
        const notes = [MinorPlanetOrbits.closeApproachNote(position.ra, jd), MinorPlanetOrbits.epochNote(target, jd)];
        this.sky.note = notes.filter(Boolean).join(' ') || null;
        if (marks.length) {
            const [first, last] = [position.ra(marks[0].jd), position.ra(marks.at(-1).jd)];
            this.sky.motionArcmin = getAngularSeparation(first.ra, first.dec, last.ra, last.dec) * 60;
        }
        const { ra, dec } = position.ra(jd);
        return { ...target, ra, dec, moving: true };
    },

    /**
     * When planets and minor planets are placed on a night: a close pass's
     * moment on its night (Issue #473), or the middle of the time an
     * asteroid was looked for in (Issue #531), else the time now, during tonight's
     * darkness, or else the middle of the night's darkness; and its track
     * times, dusk, each hour and dawn. With no darkness or no location,
     * local midnight and no track (Issue #469)
     * @param {Object|null} location
     * @param {string} date - the night, YYYY-MM-DD
     * @returns {{jd: number, location: Object|null, marks: Object[], date: string, tonight: boolean}}
     */
    skyTime(location, date) {
        const nowJD = dateToJD(new Date());
        const tonight = date === TimeUtils.getTonightStringAt(location);
        const passJD = [this._passTime, this._asteroid].find(moment => moment?.date === date)?.jd ?? null;
        const night = location ? DailyVisibilityCalculations.calculateTwilightTimes(date, location) : null;
        if (!night?.duskJD) {
            const [year, month, day] = date.split('-').map(Number);
            const utcMidnight = Date.UTC(year, month - 1, day + 1);
            const offsetHours = location ? TimeUtils.locationOffsetHours(new Date(utcMidnight), location) : -new Date().getTimezoneOffset() / 60;
            return { jd: passJD ?? dateToJD(new Date(utcMidnight - offsetHours * 3600000)), location, marks: [], date, tonight };
        }
        const inNight = nowJD >= night.duskJD && nowJD <= night.dawnJD;
        const step = APP_CONFIG.FOV_TRACK_STEP_HOURS / 24;
        const times = [night.duskJD];
        for (let jd = Math.ceil(night.duskJD / step) * step; jd < night.dawnJD; jd += step) {
            if (jd > night.duskJD) times.push(jd);
        }
        times.push(night.dawnJD);
        return {
            jd: passJD ?? (inNight ? nowJD : (night.duskJD + night.dawnJD) / 2),
            location,
            marks: times.map(jd => ({ jd, label: TimeUtils.formatLocalTime(jdToDate(jd), location) })),
            date,
            tonight
        };
    },

    /**
     * Show another night: the target and the planets and minor planets in
     * the frame move to it over the sky image already shown, which stays
     * put, nothing downloaded. A moving target's frame is held where it is,
     * so the target moves across it; with the DSS image off, the frame
     * follows the target instead, unless it was dragged in Wider (Issue
     * #536). In the 15° field it's the field that is held, and the frame
     * outlined in it follows the target, unless it was dragged off it
     * (Issue #469)
     * @param {string} date - YYYY-MM-DD
     */
    setNight(date) {
        this.nightDate = date;
        this._passTime = null;
        this._asteroid = null;
        this.updateTonightButton();
        const target = VisibilityTargets.currentTarget;
        if (!target) return;
        // Without the sky image there's no sky to hold still: the frame
        // follows the target, and the objects around it move past
        if (this.currentTarget?.moving) {
            if (this.wideField) {
                if (this.showDSS || this._frameDragged) this._wideCenter ??= this.viewCenter();
                else this._wideCenter = null;
            } else if (this.showDSS || (this.largerMode && (this._frameDragged || this._boxDragged))) {
                this._offsetCenter ??= this.frameCenter();
            } else {
                this._offsetCenter = null;
                this._frameDragged = false;
            }
        }
        this.currentTarget = this.placeTarget(target);
        this.displayTargetInfo();
        if (this.lastFOVData) {
            // Wider's sky goes where the frame does, unless it's being dragged about in it
            if (this.largerMode && !this._boxDragged) this.startWider(this.lastFOVData);
            this.redrawView();
        }
    },

    /**
     * Open the Viewfinder on a close pass (Issue #473): the moving object as
     * the current target, on the pass's night at its closest moment
     * @param {Object} target - the planet or minor planet
     * @param {string} date - the night, YYYY-MM-DD
     * @param {number} jd - the closest moment
     * @param {number} [cameraAngleDeg] - the angle to open at
     */
    openOnPass(target, date, jd, cameraAngleDeg = 0) {
        this.nightDate = date;
        this._listAngle = { targetName: target.object, angleDeg: cameraAngleDeg };
        this._passTime = { date, jd };
        this._asteroid = null;
        VisibilityTargets.setCurrentTarget(target);
        window.location.hash = '#fov';
    },

    /**
     * Open the Viewfinder on a target with an asteroid's track over it, from
     * where it is in the first sub to where it is in the last (Issue #531).
     * It stays until another target or night is shown.
     * @param {Object} target - the target imaged
     * @param {Object} imaged - { date (the night, YYYY-MM-DD), location,
     *   middleJD (halfway through the target's time), cameraAngleDeg }
     * @param {Object} asteroid - from findAsteroidsInField, with its name
     */
    openOnAsteroid(target, { date, location, middleJD, cameraAngleDeg }, { name, magnitude, arcsecPerHour, elements, fromJD, toJD }) {
        const place = getMinorPlanetTrack(elements, location);
        const steps = Math.max(1, Math.ceil((toJD - fromJD) * 1440 / APP_CONFIG.ASTEROID_TRACK_STEP_MINUTES));
        const track = Array.from({ length: steps + 1 }, (_, i) => {
            const jd = fromJD + (toJD - fromJD) * i / steps;
            return { ...place(jd), label: TimeUtils.formatLocalTime(jdToDate(jd), location) };
        });
        const times = `${track[0].label} – ${track.at(-1).label}`;
        this.nightDate = date;
        this._passTime = null;
        this._listAngle = { targetName: target.object, angleDeg: cameraAngleDeg };
        this._asteroid = { targetName: target.object, date, jd: middleJD, name, track,
            text: `${name}, magnitude ${magnitude.toFixed(1)}, ${times}, ${arcsecPerHour.toFixed(0)}″ an hour`,
            caption: `Asteroid ${name}  ·  Magnitude ${magnitude.toFixed(1)}  ·  Night of ${TimeUtils.formatDisplayDate(date)}, ${times}` };
        this.wideField = false;
        VisibilityTargets.setCurrentTarget(target);
        window.location.hash = '#fov';
    },

    /**
     * A minor planet's position warnings (far from its orbit's epoch, close
     * to the Earth) beside the card's title, the full text on hover. It
     * flashes when a warning appears where there was none, not as stepping
     * changes its wording (Issue #469)
     */
    showPositionWarning() {
        const box = document.getElementById('fov-position-warning');
        if (!box) return;
        const note = this.currentTarget?.moving && !this._unplaced ? this.sky?.note : null;
        const text = note ? `\u26A0\uFE0E ${note}` : '';
        const appearing = Boolean(note) && box.hidden;
        box.hidden = !note;
        box.textContent = text;
        box.title = note ?? '';
        if (appearing) {
            box.classList.remove('flash');
            void box.offsetWidth;   // restart the animation
            box.classList.add('flash');
        }
    },

    /** Tonight is greyed out while the night shown is tonight */
    updateTonightButton() {
        const button = document.getElementById('fov-tonight-btn');
        if (button) button.disabled = this.nightDate === TimeUtils.getTonightString();
    },

    /**
     * Display current target info
     */
    displayTargetInfo() {
        this.showPositionWarning();
        const targetInfoDiv = document.getElementById('fov-target-info');
        if (!targetInfoDiv) return;

        if (this._unplaced) {
            const note = document.createElement('p');
            note.className = 'fov-placeholder';
            note.textContent = `${this._unplaced.object}: ${MinorPlanetOrbits.noPositionText(this._unplaced)}`;
            targetInfoDiv.replaceChildren(note);
            return;
        }
        if (!this.currentTarget) {
            targetInfoDiv.innerHTML = '<p class="fov-placeholder">No target selected. Please select a target from Target Selection.</p>';
            return;
        }

        // Target out of the frame: the same rows, blank but for saying so,
        // so the card keeps its height; a planet's or minor planet's
        // Position line too (Issue #469)
        if (!this._targetInView) {
            const grid = document.createElement('div');
            grid.className = 'fov-target-rows';
            const rows = [['Object:', `${this.currentTarget.object} has left the frame`], ['Size:', '—']];
            if (this.currentTarget.moving) rows.push(['Position:', '—'], ['Closest:', '—']);
            if (this._asteroid) rows.push(['Asteroid:', this._asteroid.text]);
            for (const [label, value] of rows) {
                const labelEl = document.createElement('strong');
                labelEl.textContent = label;
                const valueEl = document.createElement('span');
                valueEl.className = 'fov-target-value';
                valueEl.textContent = value;
                grid.append(labelEl, valueEl);
            }
            targetInfoDiv.replaceChildren(grid);
            return;
        }

        const commonName = this.currentTarget.common ?? '';
        const sizeMax = parseFloat(this.currentTarget.size_max) || 0; // conventions: allow (NaN means no size)
        const sizeMin = parseFloat(this.currentTarget.size_min) || 0; // conventions: allow (NaN means no size)

        // The common name shares the Object line, so the card is the same
        // height for every target; a name too long for it ends in an ellipsis
        const objectText = commonName
            ? `${this.currentTarget.object} (${commonName})`
            : this.currentTarget.object;
        const rows = [
            ['Object:', objectText],
            ['Size:', sizeMax > 0 ? `${sizeMax.toFixed(1)} × ${sizeMin.toFixed(1)} arcmin` : 'Unknown']
        ];
        // When a planet or minor planet is shown where it is (Issue #462 step 2)
        if (this.currentTarget.moving) {
            const { jd, location, motionArcmin, tonight } = this.sky;
            const when = location ? TimeUtils.formatLocalTimeWithDate(jdToDate(jd), location) : MinorPlanetOrbits.formatUTC(jdToDate(jd).getTime());
            const night = tonight ? 'tonight' : 'that night';
            const motion = motionArcmin === undefined ? ''
                : motionArcmin < 1 ? `; moves less than 1′ ${night}` : `; moves ${motionArcmin.toFixed(0)}′ ${night}`;
            rows.push(['Position:', `at ${when}${motion}`]);
            rows.push(['Closest:', this._closestText ?? '—']);
        }
        if (this._asteroid) rows.push(['Asteroid:', this._asteroid.text]);
        const grid = document.createElement('div');
        grid.className = 'fov-target-rows';
        for (const [label, value] of rows) {
            const labelEl = document.createElement('strong');
            labelEl.textContent = label;
            const valueEl = document.createElement('span');
            valueEl.className = 'fov-target-value';
            valueEl.textContent = value;
            valueEl.title = value;
            if (label === 'Closest:') valueEl.id = 'fov-closest-value';
            grid.append(labelEl, valueEl);
        }
        targetInfoDiv.replaceChildren(grid);
    },

    /**
     * Calculate and render FOV
     */
    async calculate() {
        // The same selection the snapshot caption names (Issue #393)
        const telescopeName = SettingsManager.getSelectedTelescope();
        const sensorName = SettingsManager.getSelectedSensor();
        const storedTelescope = telescopeName ? DataManager.getTelescope(telescopeName) : null;
        const storedSensor = sensorName ? DataManager.getSensor(sensorName) : null;

        // Nothing to snapshot until there's a frame (Issue #433)
        const snapshotBtn = document.getElementById('fov-snapshot-btn');
        if (snapshotBtn) snapshotBtn.disabled = !storedTelescope || !storedSensor;

        if (!storedTelescope || !storedSensor) {
            this.clearResults();
            return;
        }

        // Copies with the names for display; the stored objects stay as saved (Issue #331)
        const telescope = { ...storedTelescope, name: telescopeName };
        const sensor = { ...storedSensor, name: sensorName };

        // Calculate FOV; the view draws the 15° field when it's on (Issue #469)
        const fovData = FOVCalculations.calculateFOV(telescope, sensor);
        const viewData = this.viewFOVData(fovData);

        // Field coverage while the target is in the frame
        const fieldCoverage = this.getFieldCoverage(fovData);
        if (fieldCoverage !== null) {
            // Condition 1: linear — largest target dimension vs smallest FOV dimension
            const fovSmaller = Math.min(fovData.fovWidthArcmin, fovData.fovHeightArcmin);
            const targetLarger = Math.max(parseFloat(this.currentTarget.size_max), parseFloat(this.currentTarget.size_min));
            const linearPct = (targetLarger / fovSmaller) * 100;

            // Condition 2: area
            const areaPct = fieldCoverage;

            // Toast if either condition triggered — once per unique combination
            const linearTriggered = linearPct > APP_CONFIG.FOV_LARGE_TARGET_WIDTH_PCT;
            const areaTriggered = areaPct > APP_CONFIG.FOV_LARGE_TARGET_AREA_PCT;

            if (linearTriggered || areaTriggered) {
                const toastKey = `${telescopeName}|${sensorName}|${this.currentTarget.object}`;
                if (toastKey !== this.lastToastKey) {
                    this.lastToastKey = toastKey;
                    // Suggest a focal length that would put the target at FOV_SUGGESTED_TARGET_FRACTION of the smaller FOV dimension
                    const recommendedFL = Math.round(fovData.effectiveFocalLength * (fovSmaller / targetLarger) * APP_CONFIG.FOV_SUGGESTED_TARGET_FRACTION);

                    let msg = '';
                    if (linearTriggered && areaTriggered) {
                        msg = `Target spans ${linearPct.toFixed(0)}% of field width and occupies ${areaPct.toFixed(0)}% of field area. Consider a telescope with ~${recommendedFL}mm effective focal length for more context.`;
                    } else if (linearTriggered) {
                        msg = `Target spans ${linearPct.toFixed(0)}% of field width. Consider a telescope with ~${recommendedFL}mm effective focal length for more context.`;
                    } else {
                        msg = `Target occupies ${areaPct.toFixed(0)}% of field area. Consider a telescope with ~${recommendedFL}mm effective focal length for more context.`;
                    }
                    UIManager.showToast(msg, 'info', APP_CONFIG.TOAST_LONG_DURATION_MS);
                }
            }
        }

        // Store for rotation redraws and display
        this.lastFOVData = fovData;
        this.displayResults(fovData, fieldCoverage);

        FOVCanvas.sizeToFrame(viewData);
        if (this.wideField) FOVCanvas.setupDragListeners(() => this.dragRealFrame());
        if (this.largerMode) {
            FOVCanvas.largeImage = null;
            this.startWider(fovData);
            this.redrawLargeMode(fovData);
        } else {
            this.drawActual(viewData);
        }

        // Fetch and render DSS background if enabled
        if (this.showDSS && this.currentTarget) {
            if (this.largerMode) {
                await this.fetchAndRenderDSSLarge(fovData);
            } else {
                await this.fetchAndRenderDSS(viewData);
            }
        }

    },

    /**
     * Resize the view to its space and redraw it
     */
    refit() {
        if (!this.lastFOVData) return;
        FOVCanvas.sizeToFrame(this.viewFOVData(this.lastFOVData));
        if (this.largerMode && this.largeFOVData) this.redrawLargeMode(this.largeFOVData);
        else this.drawActual(this.viewFOVData(this.lastFOVData));
    },

    /**
     * Draw the Actual view: the frame with the sky turned by the camera
     * angle; in the 15° field, fovData is that field's (viewFOVData)
     */
    drawActual(fovData) {
        if (!fovData) return;
        // Turning the camera can bring the target into the frame or take it out
        this.refreshTargetInView(fovData);
        const inView = this._targetInView;
        const offset = this.targetFrameOffset() ?? { skyX: 0, skyY: 0, frameX: 0, frameY: 0 };
        const shape = this.targetShape();
        const targetForCanvas = shape && !this.currentTarget.moving && this.showTarget && inView ? {
            ...shape,
            axis: shape.positionAngle === null ? 0 : FOVCalculations.getAxisAngles(this.viewCenter(),
                this.currentTarget, shape.positionAngle, FOVCanvas.dragBoxAngle).sky,
            skyX: offset.skyX,
            skyY: offset.skyY
        } : null;
        const annotations = this.currentTarget ? this.annotations({
            ...this.viewCenter(),
            tanWidthArcmin: fovData.tanWidthArcmin,
            tanHeightArcmin: fovData.tanHeightArcmin,
            angleDeg: FOVCanvas.dragBoxAngle
        }) : [];
        // The real frame, to drag, in the 15° field (Issue #469)
        if (this.wideField) {
            const center = this.currentTarget ? this.frameCenter() : null;
            const place = center && FOVCalculations.getTargetFrameOffset(this.viewCenter(),
                { ra: center.raDeg / 15, dec: center.decDeg }, FOVCanvas.dragBoxAngle);
            FOVCanvas.placeDragBox(place, this.lastFOVData, fovData);
        }
        FOVCanvas.render(fovData, targetForCanvas, annotations, this.wideField);

        const moonNote = document.getElementById('fov-moon-note');
        if (moonNote) {
            moonNote.classList.toggle('active', FOVCanvas.showMoon);
        }
        this.showActualModeCoords();
    },

    /**
     * Display calculation results
     */
    displayResults(fovData, fieldCoverage) {
        const resultsDiv = document.getElementById('fov-results');
        if (!resultsDiv) return;

        // The target's figures in their own column, always there; a dash
        // while the target is out of the frame or has no size (Issue #469)
        const targetSize = fieldCoverage !== null
            ? `${Math.round((this.currentTarget.size_max*60)/fovData.resolution)} × ${Math.round(((parseFloat(this.currentTarget.size_min) || parseFloat(this.currentTarget.size_max))*60)/fovData.resolution)} pixels`
            : '—';
        const coverage = fieldCoverage !== null ? `${fieldCoverage.toFixed(1)}%` : '—';

        resultsDiv.innerHTML = `
            <div class="fov-results-columns">
                <div class="fov-results-grid">
                    <strong class="tooltip-host has-tip" data-tooltip-key="fov_efl">Effective Focal Length:</strong>
                    <span>${fovData.effectiveFocalLength.toFixed(0)} mm</span>

                    <strong>Field of View:</strong>
                    <span>${fovData.fovWidth.toFixed(3)}° × ${fovData.fovHeight.toFixed(3)}°</span>

                    <strong class="tooltip-host has-tip" data-tooltip-key="fov_resolution">Resolution:</strong>
                    <span>${fovData.resolution.toFixed(2)} arcsec/pixel</span>

                    <strong class="tooltip-host has-tip" data-tooltip-key="fov_dawes">Dawes Limit:</strong>
                    <span>${fovData.dawesLimit.toFixed(2)} arcsec</span>
                </div>
                <div class="fov-results-grid">
                    <strong>Target Size:</strong>
                    <span>${targetSize}</span>

                    <strong class="tooltip-host has-tip" data-tooltip-key="fov_coverage">Field Coverage:</strong>
                    <span>${coverage}</span>
                </div>
            </div>
        `;
    },

    /**
     * Get cache key for DSS image
     */
    getDSSCacheKey(ra, dec, fovDeg, widthPx, heightPx) {
        return `${APP_CONFIG.DSS_KEY_PREFIX}${ra.toFixed(4)}_${dec.toFixed(4)}_${fovDeg.toFixed(4)}_${widthPx}x${heightPx}`;
    },

    /**
     * Get cache key for larger DSS image (3x FOV)
     */
    getDSSLargeCacheKey(ra, dec, fovDeg, widthPx, heightPx) {
        return `${APP_CONFIG.DSS_KEY_PREFIX}${ra.toFixed(4)}_${dec.toFixed(4)}_${fovDeg.toFixed(4)}_${widthPx}x${heightPx}${APP_CONFIG.DSS_LARGE_KEY_SUFFIX}`;
    },

    /**
     * Show a toast when DSS rendering totally fails — cache had nothing AND
     * the network fetch also failed (Issue #221). Cache-internal read errors
     * stay as console.warn only; this is only for the case where the user
     * would otherwise see no explanation for a blank/stale canvas.
     * Deduped per cache key so rapid retries (e.g. holding rotate) don't spam toasts.
     * When every server stopped answering partway rather than refusing, the
     * connection is the likelier cause (Issue #432).
     * @param {Error} error - from FOVHips.buildImage; `timedOut` when every
     *     mirror timed out
     */
    notifyDSSRenderFailure(cacheKey, error) {
        if (this.lastDSSFailureToastKey === cacheKey) return;
        this.lastDSSFailureToastKey = cacheKey;
        const message = error.timedOut
            ? 'Could not load the DSS sky image: the sky survey servers stopped answering in time. Your connection may be slow; try again, or on a faster connection.'
            : 'Could not load the DSS sky image: no sky survey server answered. Check your internet connection, or try again later.';
        UIManager.showToast(message, 'error', APP_CONFIG.TOAST_LONG_DURATION_MS);
    },

    /**
     * Show the sky image progress panel over the canvas, at no tiles yet
     */
    showSkyLoading() {
        const panel = document.getElementById('fov-sky-loading');
        if (!panel) return;
        document.getElementById('fov-sky-loading-text').textContent = 'Loading sky image…';
        document.getElementById('fov-sky-loading-bar').style.width = '0%';
        document.getElementById('fov-sky-loading-note').textContent = '';
        panel.classList.add('active');
    },

    hideSkyLoading() {
        document.getElementById('fov-sky-loading')?.classList.remove('active');
    },

    /**
     * Start a sky image request: aborts the one still downloading, whose
     * result nobody wants any more (Issue #463), and returns the new one's
     * signal
     */
    startSkyRequest() {
        this._skyRequest?.abort();
        this._skyRequest = new AbortController();
        return this._skyRequest.signal;
    },

    /**
     * Progress handler for one image build; ignored once a newer image is wanted
     */
    skyLoadingProgress(generation) {
        return event => {
            if (generation !== this.dssRenderGeneration) return;
            const text = document.getElementById('fov-sky-loading-text');
            const bar = document.getElementById('fov-sky-loading-bar');
            const note = document.getElementById('fov-sky-loading-note');
            if (!text || !bar || !note) return;
            if (event.building) {
                text.textContent = 'Building image…';
                bar.style.width = '100%';
                note.textContent = '';
            } else if (event.skipped) {
                note.textContent = `${event.skipped} isn't answering, trying ${event.next}…`;
            } else {
                text.textContent = `Loading sky image… ${event.loaded} of ${event.total} tiles`;
                bar.style.width = `${event.total ? 100 * event.loaded / event.total : 0}%`;
            }
        };
    },

    /**
     * Fetch DSS image and draw on canvas
     */
    async fetchAndRenderDSS(fovData) {
        // RA 0h and Dec 0° are coordinates too (Issue #433)
        if (this.currentTarget?.ra == null || this.currentTarget?.dec == null) {
            console.warn('No target coordinates for DSS fetch');
            return;
        }

        // Generation guard (Issue #221): if a newer fetchAndRenderDSS/fetchAndRenderDSSLarge
        // call starts before this one finishes, this call's result is stale and must not
        // paint the canvas — prevents rapid telescope switching from racing and showing
        // the wrong telescope's image.
        const myGeneration = ++this.dssRenderGeneration;
        const signal = this.startSkyRequest();
        this.hideSkyLoading();

        const { raDeg, decDeg } = this.viewCenter();
        const { fovDeg, sizePx } = this.skyImageSize(fovData);
        const cacheKey = this.getDSSCacheKey(raDeg, decDeg, fovDeg, sizePx, sizePx);

        // Check cache first
        let dataUrl = await DSSCache.get(cacheKey);

        if (myGeneration !== this.dssRenderGeneration) return;

        if (!dataUrl) {
            this.showSkyLoading();
            try {
                dataUrl = await FOVHips.buildImage({ raDeg, decDeg, fovDeg, width: sizePx, height: sizePx },
                    this.skyLoadingProgress(myGeneration), signal);
                await DSSCache.save(cacheKey, dataUrl);
            } catch (e) {
                // Given up on purpose: not cached, not an error (Issue #463)
                if (signal.aborted) return;
                console.warn('DSS image failed:', e);
                this.notifyDSSRenderFailure(cacheKey, e);
                return;
            } finally {
                if (myGeneration === this.dssRenderGeneration) this.hideSkyLoading();
            }
        }

        if (myGeneration !== this.dssRenderGeneration) return;

        // Draw image on canvas
        const img = new Image();
        img.onload = () => {
            if (myGeneration !== this.dssRenderGeneration) return;
            FOVCanvas.dssImage = img;
            this.drawActual(fovData);
        };
        img.src = dataUrl;
    },

    /**
     * Start Wider with the frame, to drag, in the middle of it. It's
     * centered on the current center, not the target, so each Wider → drag
     * → Actual moves one step across the sky. The sky image, if it's on,
     * comes later, behind the frame (Issue #536)
     */
    startWider(fovData) {
        this.largeFOVData = fovData;
        this._boxDragged = false;
        this._widerCenter = this.currentTarget ? this.frameCenter() : null;
        if (!this._widerCenter) {
            FOVCanvas.dragBox = null;
            return;
        }
        FOVCanvas.initDragBox();
        FOVCanvas.setupDragListeners(() => {
            this._boxDragged = true;
            this.redrawLargeMode(fovData);
        });
    },

    /**
     * Fetch the larger DSS image (3x FOV) and draw it behind Wider's frame,
     * wherever that has been dragged by then
     */
    async fetchAndRenderDSSLarge(fovData) {
        if (this.currentTarget?.ra == null || this.currentTarget?.dec == null) {
            console.warn('No target coordinates for large DSS fetch');
            return;
        }

        // Generation guard (Issue #221) — see fetchAndRenderDSS for rationale.
        const myGeneration = ++this.dssRenderGeneration;
        const signal = this.startSkyRequest();
        this.hideSkyLoading();

        const { raDeg, decDeg } = this._widerCenter;
        const { fovDeg, sizePx } = this.skyImageSize(this.widerFOVData(fovData));
        const cacheKey = this.getDSSLargeCacheKey(raDeg, decDeg, fovDeg, sizePx, sizePx);

        let dataUrl = await DSSCache.get(cacheKey);

        if (myGeneration !== this.dssRenderGeneration) return;

        if (!dataUrl) {
            this.showSkyLoading();
            try {
                dataUrl = await FOVHips.buildImage({ raDeg, decDeg, fovDeg, width: sizePx, height: sizePx },
                    this.skyLoadingProgress(myGeneration), signal);
                await DSSCache.save(cacheKey, dataUrl);
            } catch (e) {
                if (signal.aborted) return;
                console.warn('Wider DSS image failed:', e);
                this.notifyDSSRenderFailure(cacheKey, e);
                return;
            } finally {
                if (myGeneration === this.dssRenderGeneration) this.hideSkyLoading();
            }
        }

        if (myGeneration !== this.dssRenderGeneration) return;

        const img = new Image();
        img.onload = () => {
            if (myGeneration !== this.dssRenderGeneration) return;
            FOVCanvas.largeImage = img;
            this.redrawLargeMode(fovData);
        };
        img.src = dataUrl;
    },

    /**
     * Redraw the large mode canvas: the sky image, if it's on and there, + drag box
     */
    redrawLargeMode(fovData) {
        FOVCanvas.clear();
        if (FOVCanvas.largeImage) {
            FOVCanvas.renderBackground(FOVCanvas.largeImage);
        }
        FOVCanvas.drawDragBox();
        // The whole wider view is annotated (Issue #465)
        if (this._widerCenter) {
            const { tanWidthArcmin, tanHeightArcmin } = this.widerFOVData(fovData);
            const annotations = this.annotations({
                ...this._widerCenter,
                tanWidthArcmin,
                tanHeightArcmin,
                angleDeg: FOVCanvas.dragBoxAngle
            });
            FOVCanvas.drawAnnotations(annotations, FOVCanvas.width / tanWidthArcmin);
        }
        FOVCanvas.drawNorthMarker();
        // The Moon isn't drawn in Wider, so nor is its note
        document.getElementById('fov-moon-note')?.classList.remove('active');
        if (FOVCanvas.dragBox && this._widerCenter) {
            this.showCenterCoords(this.dragBoxCenter(fovData));
        }
        // Dragging the frame or stepping the night can take the target out (Issue #469)
        if (fovData) this.refreshTargetInView(fovData);
    },

    /**
     * What's drawn over a frame: the asteroid the view was opened on, whether
     * or not Annotate is ticked (Issue #531), and the objects to annotate
     */
    annotations(frame) {
        const asteroid = this._asteroid && FOVAnnotation.asteroidIn(frame, this._asteroid);
        return [...(asteroid ? [asteroid] : []), ...this.catalogAnnotations(frame)];
    },

    /**
     * The objects to annotate in a frame ({raDeg, decDeg, tanWidthArcmin,
     * tanHeightArcmin, angleDeg}), the current target marked; none with
     * Annotate unticked (Issue #465)
     */
    catalogAnnotations(frame) {
        const moving = Boolean(this.currentTarget?.moving);
        if (!this.annotate && !moving) return [];
        const objects = FOVAnnotation.annotate({ ...frame, time: this.sky }, this.currentTarget?.object ?? null);
        if (moving) this.showClosest(FOVAnnotation.closestTo(objects, this.currentTarget));
        if (!this.annotate) return [];
        const { circleStep, nameStep } = this.annotateSteps;
        this.annotated = FOVAnnotation.choose(objects, circleStep, nameStep);
        this.showAnnotateControls(objects.length);
        return this.annotated;
    },

    /**
     * The Current Target card's Closest line for a planet or minor planet:
     * the object nearest it in the view, as the night steps (Issue #469)
     * @param {{label: string, arcmin: number}|null} closest
     */
    showClosest(closest) {
        this._closestText = closest
            ? `${closest.label}, ${closest.arcmin < 10 ? closest.arcmin.toFixed(1) : closest.arcmin.toFixed(0)}′ away`
            : 'Nothing else in the view';
        const value = document.getElementById('fov-closest-value');
        if (value && this._targetInView) {
            value.textContent = this._closestText;
            value.title = this._closestText;
        }
    },

    /** Redraw the view shown, Actual or Wider */
    redrawView() {
        if (this.largerMode) this.redrawLargeMode(this.largeFOVData);
        else if (this.lastFOVData) this.drawActual(this.viewFOVData(this.lastFOVData));
    },

    async setAnnotateSteps(circleStep, nameStep) {
        this.annotateSteps = { circleStep, nameStep };
        this.redrawView();
        await SettingsManager.setFovAnnotateSteps(circleStep, nameStep);
    },

    /**
     * Annotate's count and its two dropdowns for a view with total objects;
     * the menus are rebuilt only when what they offer changes, not on every
     * redraw of a drag (Issue #465)
     */
    showAnnotateControls(total) {
        const count = document.getElementById('fov-annotate-count');
        if (count) count.textContent = `${total} ${total === 1 ? 'target' : 'targets'} in view`;
        const { circleStep, nameStep } = this.annotateSteps;
        const key = `${total}/${circleStep}/${nameStep}`;
        if (key === this._annotateMenusKey) return;
        this._annotateMenusKey = key;
        const fill = (which, step, choices) => {
            const text = choice => choice.all ? 'All' : String(choice.count);
            const picked = FOVAnnotation.countAt(step, total);
            const menu = document.getElementById(`fov-annotate-${which}-menu`);
            if (menu) {
                menu.innerHTML = choices.map(choice => `<div class="astryx-dropdown-item${choice.count === picked ? ' selected' : ''}"
                    data-step="${choice.step}">${text(choice)}</div>`).join('');
            }
            const label = document.getElementById(`fov-annotate-${which}-label`);
            const shown = choices.find(choice => choice.count === picked);
            if (label) label.textContent = shown ? text(shown) : '–';
        };
        fill('circles', circleStep, FOVAnnotation.choices(total));
        fill('names', Math.min(nameStep, circleStep), FOVAnnotation.choices(total, circleStep));
        const copy = document.getElementById('fov-annotate-copy');
        if (copy) copy.disabled = total === 0;
    },

    /** Copy the circled objects' names to the clipboard, one a line (Issue #465) */
    async copyAnnotated() {
        const names = this.annotated.map(obj => obj.label);
        try {
            await navigator.clipboard.writeText(names.join('\n') + '\n');
            UIManager.showToast(`${names.length} ${names.length === 1 ? 'target' : 'targets'} copied`, 'success');
        } catch (err) {
            console.error('Failed to copy the visible targets:', err);
            UIManager.showToast('Could not copy the targets', 'error');
        }
    },

    /**
     * The center of the Actual frame: the dragged-to center once the frame
     * has moved, otherwise the target
     * @returns {{raDeg: number, decDeg: number}}
     */
    frameCenter() {
        return this._offsetCenter ?? { raDeg: this.currentTarget.ra * 15, decDeg: this.currentTarget.dec };
    },

    /**
     * The center of the sky the Actual view shows: the frame's, or in the
     * 15° field the field's own, which the frame can be dragged about in
     * @returns {{raDeg: number, decDeg: number}}
     */
    viewCenter() {
        if (!this.wideField) return this.frameCenter();
        return this._wideCenter ?? { raDeg: this.currentTarget.ra * 15, decDeg: this.currentTarget.dec };
    },

    /**
     * RA/Dec of the drag box center, from its offset from the center of the
     * view it's dragged in: Wider, 3x the frame, or the 15° field, either's
     * sky turned by the camera angle
     * @param {Object} fovData - the frame's, or the 15° field's (viewFOVData)
     * @returns {{raDeg: number, decDeg: number}}
     */
    dragBoxCenter(fovData) {
        const box = FOVCanvas.dragBox;
        const [center, span] = this.wideField ? [this.viewCenter(), 1] : [this._widerCenter, 3];
        const arcSecPerPixelX = (fovData.tanWidthArcmin * 60 * span) / FOVCanvas.width;
        const arcSecPerPixelY = (fovData.tanHeightArcmin * 60 * span) / FOVCanvas.height;

        // Offset in the view in plane arcseconds (positive X = left, positive Y = up)
        const viewX = (FOVCanvas.width / 2 - (box.x + box.width / 2)) * arcSecPerPixelX;
        const viewY = (FOVCanvas.height / 2 - (box.y + box.height / 2)) * arcSecPerPixelY;
        // Turned to the sky (positive X = east = increasing RA, positive Y = north = increasing Dec)
        const angle = FOVCanvas.dragBoxAngle * Math.PI / 180;
        const offsetX = viewX * Math.cos(angle) - viewY * Math.sin(angle);
        const offsetY = viewX * Math.sin(angle) + viewY * Math.cos(angle);

        // The offsets are tangent-plane coordinates of the sky image, which
        // was projected about its center, so the inverse projection is exact
        // (Issue #390)
        const rad = Math.PI / 180;
        const { raDeg, decDeg } = center;
        const { ra, dec } = FOVHips.tanToSky(raDeg * rad, decDeg * rad, offsetX / 3600 * rad, offsetY / 3600 * rad);
        return {
            raDeg: ((ra / rad % 360) + 360) % 360,
            decDeg: dec / rad
        };
    },

    /**
     * Show the Actual frame's center; in the 15° field, that of the frame
     * outlined in it
     */
    showActualModeCoords() {
        if (!this.currentTarget) return;
        this.showCenterCoords(this.frameCenter());
    },

    /**
     * RA as "06h 17m 13.0s" and Dec as "+22° 31′ 05.0″", as the Center box
     * and the snapshot caption show them
     * @returns {{ra: string, dec: string}}
     */
    formatCenterCoords({ raDeg, decDeg }) {
        return {
            ra: TimeUtils.formatRAHMS(raDeg / 15),
            dec: TimeUtils.formatDecDMS(decDeg, '-')
        };
    },

    /**
     * Show RA/Dec in the Center coordinates box, and keep it for the
     * snapshot caption
     */
    showCenterCoords(center) {
        const el = document.getElementById('fov-center-coords');
        if (!el) return;
        this._shownCenter = center;
        const { ra, dec } = this.formatCenterCoords(center);
        el.textContent = `Center:\nRA:  ${ra}\nDec: ${dec}`;
        el.classList.add('active');
    },

    /**
     * The target's offset in the frame once the frame has been moved off
     * it: dragged in Wider, now or earlier, or held while the night steps
     * (Issue #469); null while the frame is centered on the target. In the
     * 15° field, its offset in that field
     */
    targetFrameOffset() {
        const dragged = this.largerMode && this._boxDragged && FOVCanvas.dragBox && this._widerCenter && this.largeFOVData;
        const center = dragged ? this.dragBoxCenter(this.largeFOVData)
            : this.wideField ? this._wideCenter : this._offsetCenter;
        if (!center || !this.currentTarget) return null;
        return FOVCalculations.getTargetFrameOffset(center, this.currentTarget, FOVCanvas.dragBoxAngle || 0);
    },

    /**
     * Whether the target still describes the frame: its center is inside
     * the frame, wherever the frame was dragged (Issue #96)
     */
    isTargetInView(fovData) {
        const offset = this.targetFrameOffset();
        return offset === null || FOVCalculations.isInFrame(offset, fovData);
    },

    /**
     * The current target's shape as the canvas draws it: an ellipse turned
     * to its position angle, or, with no angle, a circle as wide as its
     * major axis (Issue #467); null without a size
     * @returns {{majorArcmin: number, minorArcmin: number, positionAngle: number|null}|null}
     */
    targetShape() {
        const major = parseFloat(this.currentTarget?.size_max);
        if (!(major > 0)) return null;
        const minor = parseFloat(this.currentTarget.size_min);
        const positionAngle = this.currentTarget.pos_angle ?? null;
        return positionAngle !== null && minor > 0
            ? { majorArcmin: major, minorArcmin: minor, positionAngle }
            : { majorArcmin: major, minorArcmin: major, positionAngle: null };
    },

    /**
     * Percent of the field's area the target fills, as the shape the
     * canvas draws (Issues #331, #467); null without a target size or with
     * the target out of the frame
     */
    getFieldCoverage(fovData) {
        const shape = this.targetShape();
        if (!shape || !this.isTargetInView(this.viewFOVData(fovData))) return null;
        const targetArea = Math.PI * (shape.majorArcmin / 2) * (shape.minorArcmin / 2);
        return (targetArea / (fovData.fovWidthArcmin * fovData.fovHeightArcmin)) * 100;
    },

    /**
     * Whether the target is in the frame drawn (fovData, the 15° field's
     * when it's on), the cards following it, and Recenter target's state
     */
    refreshTargetInView(fovData) {
        const inView = this.isTargetInView(fovData);
        if (inView !== this._targetInView) {
            this._targetInView = inView;
            this.applyTargetInViewState();
        }
        this.updateRecenter(fovData);
    },

    /**
     * Recenter target: there once the frame is off the target, lit once
     * the target nears an edge or leaves the frame (Issue #469)
     */
    updateRecenter(fovData) {
        const button = document.getElementById('fov-recenter-btn');
        if (!button) return;
        const offset = this.targetFrameOffset();
        button.disabled = offset === null;
        button.classList.toggle('fov-recenter-needed', offset !== null
            && FOVCalculations.isNearEdge(offset, fovData, APP_CONFIG.FOV_RECENTER_EDGE_PCT / 100));
    },

    /**
     * With the target out of the frame, it no longer describes what's in
     * it: blank the Current Target card and the results' target column,
     * and turn off Target size. Back in the frame, restore them.
     */
    applyTargetInViewState() {
        this.displayTargetInfo();
        if (this.lastFOVData) this.displayResults(this.lastFOVData, this.getFieldCoverage(this.lastFOVData));
        const showTarget = document.getElementById('fov-show-target');
        if (this._targetInView) {
            if (showTarget) showTarget.disabled = Boolean(this.currentTarget?.moving);
        } else {
            if (showTarget) {
                showTarget.checked = false;
                showTarget.disabled = true;
            }
            this.showTarget = false;
        }
    },

    /**
     * The snapshot caption: target, frame center and rotation, equipment.
     * A planet or minor planet adds the night and time it is placed at, and
     * the 15° field says so after the equipment (Issue #469). An asteroid
     * the view was opened on has a line (Issue #531). Parts that
     * aren't known are left out (#343).
     * @returns {string[]}
     */
    snapshotCaptionLines() {
        const lines = [];
        const target = this.currentTarget;
        if (target) {
            const name = target.common ? `${target.object} · ${target.common}` : target.object;
            const sky = target.moving ? this.sky : null;
            const time = sky?.location ? `, ${TimeUtils.formatLocalTime(jdToDate(sky.jd), sky.location)}` : '';
            lines.push(sky ? `${name}  ·  Night of ${TimeUtils.formatDisplayDate(sky.date)}${time}` : name);
        }
        if (this._asteroid) lines.push(this._asteroid.caption);

        const rotation = FOVCalculations.normalizeRotation(FOVCanvas.dragBoxAngle);
        const rotationText = `Rotation ${Number(rotation.toFixed(1))}°`;
        if (this._shownCenter) {
            const { ra, dec } = this.formatCenterCoords(this._shownCenter);
            lines.push(`Center: RA ${ra}  Dec ${dec}  ·  ${rotationText}`);
        } else {
            lines.push(rotationText);
        }

        const telescope = SettingsManager.getSelectedTelescope();
        const sensor = SettingsManager.getSelectedSensor();
        const equipment = [telescope && `Telescope: ${telescope}`, sensor && `Camera: ${sensor}`,
            this.wideField && `${APP_CONFIG.FOV_WIDE_FIELD_DEG}° field`].filter(Boolean);
        if (equipment.length) lines.push(equipment.join('  ·  '));
        return lines;
    },

    /**
     * Draw the caption at the bottom left of the snapshot, on a box just
     * big enough for the text, so it's part of the saved image (#343). A
     * line wider than the snapshot ends in an ellipsis.
     */
    drawSnapshotCaption(canvas, lines) {
        if (lines.length === 0) return;
        const ctx = canvas.getContext('2d');
        // In the snapshot's own pixels: the view's redraw leaves its scale
        // to the snapshot's size on the context (Issue #433)
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        const fontPx = Math.max(APP_CONFIG.FOV_SNAPSHOT_CAPTION_MIN_FONT_PX,
            Math.round(canvas.width * APP_CONFIG.FOV_SNAPSHOT_CAPTION_FONT_FRACTION));
        const lineHeight = fontPx * APP_CONFIG.FOV_SNAPSHOT_CAPTION_LINE_HEIGHT;
        const padding = fontPx * APP_CONFIG.FOV_SNAPSHOT_CAPTION_PADDING_EM;
        const margin = fontPx * APP_CONFIG.FOV_SNAPSHOT_CAPTION_MARGIN_EM;
        ctx.font = `${fontPx}px ${getComputedStyle(document.body).fontFamily}`;

        const maxTextWidth = canvas.width - 2 * (margin + padding);
        const fitted = lines.map(line => this._fitText(ctx, line, maxTextWidth));
        const boxWidth = Math.max(...fitted.map(line => ctx.measureText(line).width)) + 2 * padding;
        const boxHeight = fitted.length * lineHeight + 2 * padding;
        const boxX = margin;
        const boxY = canvas.height - margin - boxHeight;

        ctx.fillStyle = APP_CONFIG.FOV_SNAPSHOT_CAPTION_BACKGROUND;
        ctx.fillRect(boxX, boxY, boxWidth, boxHeight);
        ctx.fillStyle = APP_CONFIG.FOV_SNAPSHOT_CAPTION_TEXT;
        ctx.textBaseline = 'middle';
        fitted.forEach((line, i) => {
            ctx.fillText(line, boxX + padding, boxY + padding + (i + 0.5) * lineHeight);
        });
    },

    /** The text, shortened with an ellipsis until it fits the width */
    _fitText(ctx, text, maxWidth) {
        if (ctx.measureText(text).width <= maxWidth) return text;
        let shortened = text;
        while (shortened.length > 1 && ctx.measureText(shortened + '…').width > maxWidth) {
            shortened = shortened.slice(0, -1);
        }
        return shortened.trimEnd() + '…';
    },

    /**
     * Take a snapshot of the view, captioned, and display it in a modal.
     * It's drawn again at the sky image's own size (its longer side is
     * FOV_DSS_FRAME_PIXELS), not copied from the screen-sized canvas
     * (Issue #433). In Wider that's the whole wider view with the dashed
     * frame, at the same size as an Actual snapshot rather than cropped to
     * the frame's few screen pixels.
     */
    takeSnapshot() {
        this._closeSnapshot?.();
        const k = APP_CONFIG.FOV_DSS_FRAME_PIXELS / Math.max(FOVCanvas.width, FOVCanvas.height);
        const snapCanvas = document.createElement('canvas');
        snapCanvas.width = Math.round(FOVCanvas.width * k);
        snapCanvas.height = Math.round(FOVCanvas.height * k);
        FOVCanvas.drawOn(snapCanvas, () => {
            if (this.largerMode) this.redrawLargeMode(this.lastFOVData);
            else this.drawActual(this.viewFOVData(this.lastFOVData));
        });

        this.drawSnapshotCaption(snapCanvas, this.snapshotCaptionLines());

        // Show in modal overlay
        const overlay = document.createElement('div');
        overlay.className = 'fov-snapshot-overlay';
        // Escape closes it too, and so does leaving the view (Issue #433)
        const onKeydown = (e) => {
            if (e.key === 'Escape') close();
        };
        const close = () => {
            overlay.remove();
            document.removeEventListener('keydown', onKeydown);
            this._closeSnapshot = null;
        };
        document.addEventListener('keydown', onKeydown);
        this._closeSnapshot = close;

        const img = document.createElement('img');
        img.src = snapCanvas.toDataURL('image/jpeg', APP_CONFIG.FOV_SNAPSHOT_JPEG_QUALITY);
        // The webview's own menu would save or copy the image without a
        // usable name; the Save and Copy buttons do it properly
        img.addEventListener('contextmenu', e => e.preventDefault());

        const actions = document.createElement('div');
        actions.className = 'fov-snapshot-actions';
        const button = (id, label, className, onClick) => {
            const btn = document.createElement('button');
            btn.id = id;
            btn.textContent = label;
            btn.className = className;
            btn.addEventListener('click', onClick);
            actions.appendChild(btn);
        };
        button('fov-snapshot-save', 'Save', 'btn-secondary', () => this.saveSnapshot(snapCanvas));
        if (this.canCopySnapshot()) {
            button('fov-snapshot-copy', 'Copy', 'btn-secondary', () => this.copySnapshot(snapCanvas));
        }
        button('fov-snapshot-close', 'Close', 'btn-primary', close);

        overlay.appendChild(img);
        overlay.appendChild(actions);
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) close();
        });
        document.body.appendChild(overlay);
    },

    /** The snapshot's default file name: the target's designation */
    snapshotFileName() {
        const name = this.currentTarget?.object ?? APP_CONFIG.FOV_SNAPSHOT_DEFAULT_NAME;
        // No spaces, and none of the characters a file name can't hold on
        // Windows, macOS or Linux
        return `${name.replace(/[\s\\/:*?"<>|]/g, '_')}.jpg`;
    },

    /** The canvas as a Blob of the given image type */
    _canvasBlob(canvas, type, quality) {
        return new Promise((resolve, reject) => {
            canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('the image could not be made')), type, quality);
        });
    },

    /**
     * Save the snapshot as a JPEG: through a Save dialog that starts in
     * Downloads on desktop, as a download on the web
     */
    async saveSnapshot(canvas) {
        const fileName = this.snapshotFileName();
        try {
            const blob = await this._canvasBlob(canvas, 'image/jpeg', APP_CONFIG.FOV_SNAPSHOT_JPEG_QUALITY);
            if (typeof window.__TAURI__ === 'undefined') {
                BackupManagerWeb.downloadBlob(blob, fileName);
                return;
            }
            // Start in Downloads: a bare name opens the dialog in the app's
            // working folder, the source folder under `just dev`
            const { downloadDir, join } = window.__TAURI__.path;
            const path = await window.__TAURI__.dialog.save({
                defaultPath: await join(await downloadDir(), fileName),
                filters: [{ name: 'JPEG image', extensions: ['jpg', 'jpeg'] }]
            });
            if (!path) return; // cancelled
            await window.__TAURI__.fs.writeFile(path, new Uint8Array(await blob.arrayBuffer()));
            UIManager.showToast(`Snapshot saved as ${path.split(/[/\\]/).pop()}`, 'success');
        } catch (error) {
            console.error('Snapshot save failed:', error);
            UIManager.showToast('Snapshot not saved: ' + (error.message ?? error), 'error');
        }
    },

    /** Whether this browser or webview can put an image on the clipboard */
    canCopySnapshot() {
        return typeof ClipboardItem !== 'undefined' && typeof navigator.clipboard?.write === 'function';
    },

    /** Copy the snapshot to the clipboard as a PNG, the image type clipboards take */
    async copySnapshot(canvas) {
        try {
            const blob = await this._canvasBlob(canvas, 'image/png');
            await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
            UIManager.showToast('Snapshot copied', 'success');
        } catch (error) {
            console.error('Snapshot copy failed:', error);
            UIManager.showToast('Snapshot not copied: ' + (error.message ?? error), 'error');
        }
    },

    /**
     * Clear results and canvas
     */
    clearResults() {
        const resultsDiv = document.getElementById('fov-results');
        if (resultsDiv) {
            resultsDiv.innerHTML = '<p class="fov-placeholder">Select telescope and sensor to calculate field of view.</p>';
        }
        const recenter = document.getElementById('fov-recenter-btn');
        if (recenter) recenter.disabled = true;
        FOVCanvas.dragBox = null;
        FOVCanvas.clear();
    },

    /**
     * Cleanup when view is destroyed
     */
    destroy() {
        // The next visit opens with these options as they are now; Wider's
        // as they were in Actual, since Wider turns Target size and Full moon off
        const actual = this.largerMode ? this.actualModeState : null;
        this._viewOptions = {
            showDSS: this.showDSS,
            showTarget: actual?.showTarget ?? this.showTarget,
            showMoon: actual?.showMoon ?? FOVCanvas.showMoon,
            showCrosshair: FOVCanvas.showCrosshair
        };
        // The night and the 15° field are kept for the next visit too; a
        // night left on tonight is tonight's on the next (Issue #469)
        if (this.sky?.tonight && this.sky.date === this.nightDate) {
            this.nightDate = null;
            this._passTime = null;
        }
        // A download still under way must not paint the next visit (Issue #391)
        this.dssRenderGeneration++;
        this._skyRequest?.abort();
        this._closeSnapshot?.();
        if (this._telescopesHandler) {
            document.removeEventListener('telescopes-updated', this._telescopesHandler);
            this._telescopesHandler = null;
        }
        if (this._sensorsHandler) {
            document.removeEventListener('sensors-updated', this._sensorsHandler);
            this._sensorsHandler = null;
        }
        if (this._targetChangedHandler) {
            document.removeEventListener('current-target-changed', this._targetChangedHandler);
            this._targetChangedHandler = null;
        }
        if (this._appearanceHandler) {
            document.removeEventListener('appearance-changed', this._appearanceHandler);
            this._appearanceHandler = null;
        }
        if (this._resizeObserver) {
            this._resizeObserver.disconnect();
            this._resizeObserver = null;
        }
        if (this._windowResizeHandler) {
            window.removeEventListener('resize', this._windowResizeHandler);
            this._windowResizeHandler = null;
        }
    }
};
