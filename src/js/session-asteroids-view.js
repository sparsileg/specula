/**
 * session-asteroids-view.js
 * An imaging session's Asteroids dialog (Issue #531): the asteroids that
 * were in the field, with the session's own telescope, sensor, location and
 * sub length, between its First sub started and Last sub ended (Issue #538;
 * see asteroid-check-view.js). The web app shows a note. A session's choices
 * and last check are kept until another session's dialog opens.
 */

const SessionAsteroids = {
    ...AsteroidCheck,
    prefix: 'session-asteroids',
    _angleSource: 'the session\'s Rotation',
    session: null,
    _targets: [],           // the project's, to choose from: { name, ra, dec, body }
    _targetName: null,

    /**
     * Open the dialog for a session
     * @param {number} sessionId
     */
    async open(sessionId) {
        const session = await ImagingLogManager.getSession(sessionId);
        const project = await ImagingLogManager.getProject(session.projectId);
        UIManager.openModal('session-asteroids-template', `Asteroids: ${project.name}, ${TimeUtils.formatDisplayDate(session.date)}`, null);
        const desktop = Boolean(window.__TAURI__);
        this._element('desktop').hidden = !desktop;
        this._element('web').hidden = desktop;
        if (!desktop) return;

        const location = DataManager.getLocation(session.location);
        const records = project.targetDesignations.map(name => DataManager.getTarget(name)).filter(Boolean);
        // A minor planet needs its orbit to be placed (Issue #462 step 2)
        await MinorPlanetOrbits.refresh(records);
        if (!this._element('report')) return;

        if (session.id !== this.session?.id) Object.assign(this, { typedLimit: null, _targetName: null });
        this.session = session;
        this._targets = records.flatMap(record => {
            const position = MinorPlanetOrbits.positionOf(record, location);
            return position ? [{ name: record.object, ...position, body: hasFixedPosition(record) ? null : record }] : [];
        });
        if (!this._targets.some(t => t.name === this._targetName)) this._targetName = this._targets[0]?.name ?? null;
        this._wireChoices();
        this._wire();
        this._choicesChanged();
    },

    _wireChoices() {
        const menu = this._element('target-menu');
        menu.replaceChildren(...this._targets.map(({ name }) => {
            const item = document.createElement('div');
            item.className = 'astryx-dropdown-item';
            item.classList.toggle('selected', name === this._targetName);
            item.dataset.value = name;
            item.textContent = name;
            return item;
        }));
        const label = this._element('target-label');
        label.textContent = this._targetName ?? 'None';
        Dropdown.wire(this._element('target-dropdown'), {
            label,
            markSelected: true,
            onSelect: item => {
                this._targetName = item.dataset.value;
                this._choicesChanged();
            }
        });
        this._element('edit').addEventListener('click', () => ImagingLogView.showSessionModal(this.session.id));
    },

    /** A check of other choices goes */
    _choicesChanged() {
        if (this.report && this.report.key !== this._key()) this.report = null;
        this.render();
    },

    /** What's missing for a check, in words, or null */
    _missing() {
        const { session } = this;
        const location = DataManager.getLocation(session.location);
        if (!location) return `The session's location, ${session.location}, is no longer in Locations.`;
        if (!this._equipmentNamed(session.telescope, session.sensor)) {
            return 'The check needs the session\'s telescope and sensor. Choose them in the session, from those in Equipment.';
        }
        if (!(session.subLength > 0)) return 'The check needs the session\'s sub length.';
        if (!this._targetName) return 'None of the project\'s targets has a known position.';
        if (!ImagingLogManager.sessionStretch(session, location)) {
            return 'The check needs to know when the subs were taken. Enter First sub started and Last sub ended in the session.';
        }
        return null;
    },

    /** The session's Rotation, the plate solver's angle, which the Viewfinder's is too */
    _cameraAngle() {
        return this.session.rotation ?? null;
    },

    /** The session's times in words, with their dates; '' without both */
    _timesText() {
        const { date, firstSubStart, lastSubEnd } = this.session;
        if (!firstSubStart || !lastSubEnd) return '';
        const [start, end] = [firstSubStart, lastSubEnd].map(time =>
            `${time} on ${TimeUtils.formatDisplayDate(ImagingLogManager.sessionTimeDate(date, time))}`);
        return `First sub started ${start}; last sub ended ${end}.`;
    },

    /** The chosen target between the times; null when something is missing */
    _request() {
        const { session } = this;
        if (this._missing()) return null;
        const location = DataManager.getLocation(session.location);
        const { startJD, endJD } = ImagingLogManager.sessionStretch(session, location);
        return {
            equipment: this._equipmentNamed(session.telescope, session.sensor),
            location,
            date: session.date,
            targets: [{
                ...this._targets.find(t => t.name === this._targetName),
                imagingStartJD: startJD,
                imagingEndJD: endJD,
                exposureTime: session.subLength,
            }],
        };
    },

    /** The orbits' memory goes after each check: nothing says when a dialog closes */
    async check() {
        await AsteroidCheck.check.call(this);
        AsteroidOrbits.release();
    },

    async _show(targetIndex, asteroidIndex) {
        UIManager.closeModal();
        await AsteroidCheck._show.call(this, targetIndex, asteroidIndex);
    },

    async _makeCurrent(targetIndex, asteroidIndex) {
        UIManager.closeModal();
        await AsteroidCheck._makeCurrent.call(this, targetIndex, asteroidIndex);
    },

    render() {
        const missing = this._element('missing');
        if (missing) {
            const problem = this._missing();
            missing.textContent = problem ?? '';
            this._element('times').textContent = this._timesText();
            this._element('edit').hidden = !problem;
        }
        AsteroidCheck.render.call(this);
    },
};
