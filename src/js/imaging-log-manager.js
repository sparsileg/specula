/**
 * imaging-log-manager.js
 * Manages imaging projects, sessions, and programs
 */

const ImagingLogManager = {

    // ============================================================================
    // Projects
    // ============================================================================

    /**
     * Create a new project
     */
    async createProject(projectData) {
        const project = {
            name: projectData.name,
            targetDesignations: projectData.targetDesignations ?? [],
            status: projectData.status ?? 'Planning',
            notes: projectData.notes ?? '',
            publishedLink: projectData.publishedLink ?? null,
            created: new Date().toISOString(),
            modified: new Date().toISOString()
        };

        const id = await DBManager.put(APP_CONFIG.STORES.IMAGING_PROJECTS, project);
        project.id = id;
        return project;
    },

    /**
     * Update an existing project
     */
    async updateProject(id, projectData) {
        const project = await this.getProject(id);
        if (!project) {
            throw new Error('Project not found');
        }

        project.name = projectData.name;
        project.targetDesignations = projectData.targetDesignations;
        project.status = projectData.status;
        project.notes = projectData.notes;
        project.publishedLink = projectData.publishedLink ?? null;
        project.modified = new Date().toISOString();

        await DBManager.put(APP_CONFIG.STORES.IMAGING_PROJECTS, project);
        return project;
    },

    /**
     * Delete a project
     */
    async deleteProject(id) {
        // Also delete all sessions for this project
        const sessions = await this.getSessionsForProject(id);
        for (const session of sessions) {
            await DBManager.delete(APP_CONFIG.STORES.IMAGING_SESSIONS, session.id);
        }

        await DBManager.delete(APP_CONFIG.STORES.IMAGING_PROJECTS, id);
    },

    /**
     * Get a project by ID
     */
    async getProject(id) {
        return await DBManager.get(APP_CONFIG.STORES.IMAGING_PROJECTS, id);
    },

    /**
     * Get all projects
     */
    async getAllProjects() {
        return await DBManager.getAll(APP_CONFIG.STORES.IMAGING_PROJECTS);
    },

    // ============================================================================
    // Sessions
    // ============================================================================

    /**
     * Create a new session
     */
    async createSession(sessionData) {
        const session = {
            projectId: sessionData.projectId,
            date: sessionData.date,
            location: sessionData.location,
            telescope: sessionData.telescope,
            sensor: sessionData.sensor,
            filter: sessionData.filter,
            rotation: sessionData.rotation,
            tempSetpoint: sessionData.tempSetpoint,
            bin: sessionData.bin,
            gain: sessionData.gain,
            offset: sessionData.offset,
            moonIllumination: sessionData.moonIllumination,
            moonSet: sessionData.moonSet,
            moonRise: sessionData.moonRise,
            angleFromMoon: sessionData.angleFromMoon,
            clouds: sessionData.clouds ?? '',
            smoke: sessionData.smoke ?? '',
            seeing: sessionData.seeing ?? '',
            transparency: sessionData.transparency ?? '',
            subLength: sessionData.subLength,
            numExposures: sessionData.numExposures,
            usedExposures: sessionData.usedExposures,
            notes: sessionData.notes ?? '',
            // Desktop only: left out on the web (Issue #538)
            firstSubStart: sessionData.firstSubStart,
            lastSubEnd: sessionData.lastSubEnd,
            created: new Date().toISOString()
        };

        const id = await DBManager.put(APP_CONFIG.STORES.IMAGING_SESSIONS, session);
        session.id = id;
        await this._touchProject(session.projectId);
        return session;
    },

    /**
     * Update an existing session
     */
    async updateSession(id, sessionData) {
        const session = await this.getSession(id);
        if (!session) {
            throw new Error('Session not found');
        }

        // Update all fields
        Object.assign(session, sessionData);

        await DBManager.put(APP_CONFIG.STORES.IMAGING_SESSIONS, session);
        await this._touchProject(session.projectId);
        return session;
    },

    /**
     * Delete a session
     */
    async deleteSession(id) {
        const session = await this.getSession(id);
        await DBManager.delete(APP_CONFIG.STORES.IMAGING_SESSIONS, id);
        if (session) {
            await this._touchProject(session.projectId);
        }
    },

    /**
     * Bump a project's modified timestamp — called on session create,
     * update, and delete so "Last Modified" sort reflects session-level
     * activity, not just direct project edits.
     */
    async _touchProject(projectId) {
        const project = await this.getProject(projectId);
        if (!project) return;
        project.modified = new Date().toISOString();
        await DBManager.put(APP_CONFIG.STORES.IMAGING_PROJECTS, project);
    },

    /**
     * The date a time in a session falls on (Issue #538). A session's date
     * is the evening it began, so its night runs from noon to noon
     * @param {string} date - the session's, YYYY-MM-DD
     * @param {string} time - HH:MM
     * @returns {string} YYYY-MM-DD
     */
    sessionTimeDate(date, time) {
        if (time >= '12:00') return date;
        const next = new Date(`${date}T00:00:00Z`);
        next.setUTCDate(next.getUTCDate() + 1);
        return next.toISOString().slice(0, 10);
    },

    /** The instant of a time in a session, on its location's clock */
    _sessionInstant(date, time, location) {
        return TimeUtils.wallClockToInstant(TimeUtils.parseWallClock(`${this.sessionTimeDate(date, time)} ${time}:00`), location);
    },

    /**
     * When a session's last sub ended, worked out from when its first
     * started: the time its Original Exposures took plus SESSION_OVERHEAD,
     * to the next whole minute
     * @returns {string|null} HH:MM, or null when something is missing or
     *   it would be past the next noon
     */
    calculatedLastSubEnd({ date, firstSubStart, subLength, numExposures }, location) {
        const { MINUTES, PER_SUB_MINUTES } = APP_CONFIG.SESSION_OVERHEAD;
        const subMinutes = numExposures * subLength / 60;
        if (!date || !firstSubStart || !location || !(subMinutes > 0)) return null;
        const minutes = Math.ceil(subMinutes + subMinutes / PER_SUB_MINUTES * MINUTES);
        const start = this._sessionInstant(date, firstSubStart, location);
        const end = new Date(start.getTime() + minutes * 60000);
        const noon = this._sessionInstant(this.sessionTimeDate(date, '00:00'), '12:00', location);
        return end < noon ? TimeUtils.formatLocalTime(end, location) : null;
    },

    /**
     * From a session's first sub to the end of its last
     * @returns {{startJD: number, endJD: number}|null} null without both
     *   times, or when they aren't a stretch of one night
     */
    sessionStretch({ date, firstSubStart, lastSubEnd }, location) {
        if (!firstSubStart || !lastSubEnd) return null;
        const [startJD, endJD] = [firstSubStart, lastSubEnd].map(time => dateToJD(this._sessionInstant(date, time, location)));
        return endJD > startJD ? { startJD, endJD } : null;
    },

    /**
     * Get a session by ID
     */
    async getSession(id) {
        return await DBManager.get(APP_CONFIG.STORES.IMAGING_SESSIONS, id);
    },

    /**
     * Get all sessions for a project
     */
    async getSessionsForProject(projectId) {
        const allSessions = await DBManager.getAll(APP_CONFIG.STORES.IMAGING_SESSIONS);
        return allSessions.filter(s => s.projectId === projectId);
    },


    /**
     * Get all sessions
     */
    async getAllSessions() {
        return await DBManager.getAll(APP_CONFIG.STORES.IMAGING_SESSIONS);
    },

    /**
     * Sessions grouped by project, from one read of every session (Issue #334)
     * @returns {Map<number, Object[]>} projectId → its sessions
     */
    groupSessionsByProject(sessions) {
        const byProject = new Map();
        sessions.forEach(session => {
            if (!byProject.has(session.projectId)) byProject.set(session.projectId, []);
            byProject.get(session.projectId).push(session);
        });
        return byProject;
    },

    // ============================================================================
    // Programs
    // ============================================================================

    /**
     * Create a new program. A program has no stored status; the Programs tab
     * works it out from the sessions (Issue #338)
     */
    async createProgram(programData) {
        const program = {
            name: programData.name,
            created: new Date().toISOString()
        };

        // Pattern-based mode
        if (programData.catalogPrefix && programData.maxNumber) {
            program.catalogPrefix = programData.catalogPrefix;
            program.maxNumber = programData.maxNumber;
        }
        // Manual list mode
        else {
            program.targetDesignations = programData.targetDesignations ?? [];
        }

        const id = await DBManager.put(APP_CONFIG.STORES.IMAGING_PROGRAMS, program);
        program.id = id;
        return program;
    },

    /**
     * Update an existing program
     */
    async updateProgram(id, programData) {
        const program = await this.getProgram(id);
        if (!program) {
            throw new Error('Program not found');
        }

        program.name = programData.name;

        // Pattern-based mode
        if (programData.catalogPrefix && programData.maxNumber) {
            program.catalogPrefix = programData.catalogPrefix;
            program.maxNumber = programData.maxNumber;

            // Remove manual list fields if switching modes
            delete program.targetDesignations;
        }
        // Manual list mode
        else {
            program.targetDesignations = programData.targetDesignations ?? [];
            // Remove pattern fields if switching modes
            delete program.catalogPrefix;
            delete program.maxNumber;
        }

        await DBManager.put(APP_CONFIG.STORES.IMAGING_PROGRAMS, program);
        return program;
    },

    /**
     * Delete a program
     */
    async deleteProgram(id) {
        await DBManager.delete(APP_CONFIG.STORES.IMAGING_PROGRAMS, id);
    },

    /**
     * Get a program by ID
     */
    async getProgram(id) {
        return await DBManager.get(APP_CONFIG.STORES.IMAGING_PROGRAMS, id);
    },

    /**
     * Get all programs
     */
    async getAllPrograms() {
        return await DBManager.getAll(APP_CONFIG.STORES.IMAGING_PROGRAMS);
    },

    /**
     * Check if a program is pattern-based or manual list
     */
    isProgramPatternBased(program) {
        return !!(program.catalogPrefix && program.maxNumber);
    },

    /**
     * The catalogue number a designation has in a pattern program, or null:
     * "NGC 5194", "NGC5194" and "NGC 5194A" are all 5194, and a number above
     * the program's maximum doesn't belong to it (Issue #306)
     */
    patternNumber(targetDesignation, catalogPrefix, maxNumber) {
        const number = this.catalogNumber(targetDesignation, catalogPrefix);
        return number !== null && number >= 1 && number <= maxNumber ? number : null;
    },

    /**
     * The number a designation has in a catalogue, at any size, or null if
     * it isn't in that catalogue. Spacing, case and a letter suffix don't
     * matter (Issues #306, #355).
     */
    catalogNumber(targetDesignation, catalogPrefix) {
        if (!targetDesignation || !catalogPrefix) return null;

        // Normalize: remove spaces, convert to uppercase for comparison
        const normalizedTarget = targetDesignation.replace(/\s+/g, '').toUpperCase();
        const normalizedPrefix = catalogPrefix.replace(/\s+/g, '').toUpperCase();
        if (!normalizedTarget.startsWith(normalizedPrefix)) return null;

        // Digits followed by an optional suffix (letters)
        const match = normalizedTarget.substring(normalizedPrefix.length).match(/^(\d+)[A-Z]*$/);
        return match ? parseInt(match[1], 10) : null;
    },

    /**
     * A target's other designations, from its Other field
     */
    otherDesignations(designation) {
        const other = DataManager.getTarget(designation)?.other;
        return other ? other.split(',').map(d => d.trim()).filter(d => d.length > 0) : [];
    },

    /**
     * The same for every name of one object (Issue #498): the catalogue's
     * twin key, or the designation itself when it isn't in the catalogue
     */
    objectKey(designation) {
        const target = DataManager.getTarget(designation);
        return target ? DataManager.twinKey(target) : designation;
    },

    /**
     * The name among designations that is the same object as designation,
     * itself included, or null (Issue #498)
     */
    sameObjectIn(designation, designations) {
        const key = this.objectKey(designation);
        return designations.find(held => this.objectKey(held) === key) ?? null;
    },

    /**
     * The names of one object a list holds more than once, as lists of two
     * or more, in the list's order (Issue #498)
     * @returns {string[][]}
     */
    heldTwice(designations) {
        const byObject = new Map();
        designations.forEach(designation => {
            const key = this.objectKey(designation);
            byObject.set(key, [...(byObject.get(key) ?? []), designation]);
        });
        return [...byObject.values()].filter(names => names.length > 1);
    },

    /**
     * Whether a project's search matches a text, lower case: its name, or a
     * name its targets go by, other designations included (Issue #498)
     */
    projectMatches(project, query) {
        if (project.name.toLowerCase().includes(query)) return true;
        return project.targetDesignations.some(designation =>
            [designation, DataManager.getTarget(designation)?.object ?? designation, ...this.otherDesignations(designation)]
                .some(name => name.toLowerCase().includes(query)));
    },

    /**
     * A pattern program's matches among projects, each catalogue number once:
     * number -> the designations that gave it, primary or from the target's
     * Other field (Issue #306)
     * @returns {Map<number, Set<string>>}
     */
    patternMatches(program, projects) {
        const byNumber = new Map();
        const add = designation => {
            const number = this.patternNumber(designation, program.catalogPrefix, program.maxNumber);
            if (number === null) return;
            if (!byNumber.has(number)) byNumber.set(number, new Set());
            byNumber.get(number).add(designation);
        };
        projects.forEach(project => {
            project.targetDesignations.forEach(designation => {
                add(designation);
                // Always check Other field for additional alternate designations
                this.otherDesignations(designation).forEach(add);
            });
        });
        return byNumber;
    },

    // ============================================================================
    // Deletion guards (Issue #3)
    // ============================================================================

    /**
     * Check whether any session references a given location, telescope,
     * sensor, or filter by name — used to block deletion of equipment/
     * locations still in use rather than silently orphaning sessions.
     * @param {'location'|'telescope'|'sensor'|'filter'} field
     * @param {string} name
     * @returns {Promise<boolean>}
     */
    async isEquipmentInUse(field, name) {
        const sessions = await this.getAllSessions();
        return sessions.some(s => s[field] === name);
    },

    // ============================================================================
    // Calculations
    // ============================================================================

    /**
     * Integration time by filter for a project's sessions
     */
    integrationTimeByFilter(sessions) {
        const timeByFilter = {};

        sessions.forEach(session => {
            const filter = session.filter;
            // Use usedExposures only; zero/empty means zero used subs
            const exposureCount = session.usedExposures !== undefined && session.usedExposures !== ''
                  ? session.usedExposures
                  : 0;
            const seconds = session.subLength * exposureCount;

            if (!timeByFilter[filter]) {
                timeByFilter[filter] = 0;
            }
            timeByFilter[filter] += seconds;
        });

        return timeByFilter;
    },

    /**
     * Get all years that have at least one imaging session, most recent
     * first. Used to populate the Activity tab's year selector.
     */
    async getActivityYears() {
        const sessions = await this.getAllSessions();
        const years = new Set();
        sessions.forEach(session => {
            if (!session.date) return;
            years.add(session.date.slice(0, 4));
        });
        return Array.from(years).sort((a, b) => b.localeCompare(a));
    },

    /**
     * Aggregate imaging activity by date for a given year (Issue #142).
     * Returns a Map keyed by 'YYYY-MM-DD' -> {
     *   totalSeconds (Used subs; subs taken for an unprocessed session),
     *   hasUnprocessedSession (a session that night with Used = 0),
     *   projects: [{ name, subs, taken, processed, subLength, seconds }]
     * }
     * Kept separate from rendering so future PDF/CSV export can reuse it
     * directly.
     */
    async getActivityByYear(year) {
        const allSessions = await this.getAllSessions();
        const allProjects = await this.getAllProjects();
        const projectsById = new Map(allProjects.map(p => [p.id, p]));

        const byDate = new Map();

        allSessions.forEach(session => {
            if (!session.date || !session.date.startsWith(year)) return;

            const project = projectsById.get(session.projectId);
            const projectName = project ? project.name : 'Unknown Project';

            // Used exposures, as in the project cards and sessions table. A
            // session with Used = 0 is taken as not processed yet and shaded
            // by the subs taken, so the night still shows (Issue #282)
            const exposureCount = Number(session.usedExposures ?? 0);
            const taken = Number(session.numExposures ?? 0);
            const processed = exposureCount > 0;
            const subLength = session.subLength ?? 0;
            const seconds = subLength * (processed ? exposureCount : taken);

            if (!byDate.has(session.date)) {
                byDate.set(session.date, { totalSeconds: 0, hasUnprocessedSession: false, projects: [] });
            }
            const day = byDate.get(session.date);
            day.totalSeconds += seconds;
            if (!processed) day.hasUnprocessedSession = true;
            day.projects.push({
                name: projectName,
                subs: exposureCount,
                taken: taken,
                processed: processed,
                subLength: subLength,
                seconds: seconds
            });
        });

        return byDate;
    },

    /**
     * A program's progress (how many targets imaged) among the given
     * projects, which the caller reads once for all its programs (Issue #355)
     */
    programProgress(program, projects) {
        // Pattern-based program - calculate dynamically from projects
        if (this.isProgramPatternBased(program)) {
            const imagedCount = this.patternMatches(program, projects).size;
            return {
                total: program.maxNumber,
                imaged: imagedCount,
                percentage: program.maxNumber > 0
                    ? (imagedCount / program.maxNumber * 100).toFixed(1)
                    : 0
            };
        }

        // Manual list program
        const isImaged = this.imagedTest(projects);
        const imagedCount = program.targetDesignations.filter(designation => isImaged(designation)).length;

        return {
            total: program.targetDesignations.length,
            imaged: imagedCount,
            percentage: program.targetDesignations.length > 0
                ? (imagedCount / program.targetDesignations.length * 100).toFixed(1)
                : 0
        };
    },

    /**
     * Every target designation the projects name
     */
    imagedDesignations(projects) {
        return new Set(projects.flatMap(project => project.targetDesignations));
    },

    /**
     * A test for whether a Manual List target is imaged in the projects: a
     * project names it, a project's target lists it in Other (NGC 1976
     * counts for M 42), or it lists a project's target in its own Other
     * (Issue #394)
     * @returns {function(string): boolean}
     */
    imagedTest(projects) {
        const byDesignation = this.projectsByDesignation(projects);
        return designation => byDesignation.has(designation);
    },

    /**
     * The projects for each designation, matched as imagedTest matches
     * (Issue #394): designation -> Set of projects (Issue #456)
     * @returns {Map<string, Set<Object>>}
     */
    projectsByDesignation(projects) {
        const naming = new Map();
        projects.forEach(project => project.targetDesignations.forEach(designation => {
            if (!naming.has(designation)) naming.set(designation, new Set());
            naming.get(designation).add(project);
        }));
        const byDesignation = new Map();
        const add = (designation, named) => {
            if (!byDesignation.has(designation)) byDesignation.set(designation, new Set());
            named.forEach(project => byDesignation.get(designation).add(project));
        };
        naming.forEach((named, designation) => {
            add(designation, named);
            // A project named under a target's former name is the target's (Issue #477)
            const object = DataManager.getTarget(designation)?.object;
            if (object && object !== designation) add(object, named);
            this.otherDesignations(designation).forEach(other => add(other, named));
        });
        // One pass over the catalogue, not a lookup per target
        DataManager.getTargets().forEach(target => {
            target.other?.split(',').forEach(other => {
                const named = naming.get(other.trim());
                if (named) add(target.object, named);
            });
        });
        return byDesignation;
    },

    /**
     * A target's existing projects for the Target Optimizer's cards, every
     * status counted, from projects and sessions read once per run: a
     * lookup from designation to [{ id, name, completed, firstDate,
     * lastDate, seconds, sessionCount }], earliest first, projects with no
     * sessions last. Imaging counts Original exposures where Used is 0 or
     * blank, as the Activity tab does (Issue #282); the project cards keep
     * counting Used (Issue #456)
     * @returns {function(string): Array<Object>}
     */
    existingProjectsLookup(projects, sessions) {
        const byDesignation = this.projectsByDesignation(projects);
        const sessionsByProject = this.groupSessionsByProject(sessions);
        const summaries = new Map();
        const summary = project => {
            if (summaries.has(project.id)) return summaries.get(project.id);
            const own = sessionsByProject.get(project.id) ?? [];
            const dates = own.map(session => session.date).filter(Boolean).sort();
            const result = {
                id: project.id,
                name: project.name,
                completed: project.status === 'Completed',
                firstDate: dates[0] ?? null,
                lastDate: dates[dates.length - 1] ?? null,
                seconds: own.reduce((sum, session) => {
                    const used = Number(session.usedExposures ?? 0);
                    const count = used > 0 ? used : Number(session.numExposures ?? 0);
                    return sum + Number(session.subLength ?? 0) * count;
                }, 0),
                sessionCount: own.length
            };
            summaries.set(project.id, result);
            return result;
        };
        return designation => [...(byDesignation.get(designation) ?? [])].map(summary)
            .sort((a, b) => (a.firstDate === null) - (b.firstDate === null) || (a.firstDate ?? '').localeCompare(b.firstDate ?? ''));
    },

    /**
     * The designations of target records, one per object, the first given:
     * a later target that repeats an earlier one or is its twin is left
     * out, so "M 31" and "NGC 224" make one program target (Issues #394, #477)
     * @param {Object[]} targets - target records
     */
    onePerObject(targets) {
        const kept = new Map();
        for (const target of targets) {
            const key = DataManager.twinKey(target);
            if (!kept.has(key)) kept.set(key, target.object);
        }
        return [...kept.values()];
    },

    /**
     * The catalogs a Catalog Pattern program can use: each designation's
     * stem (the designation without its number) that more than one target
     * shares, leaving out stems that extend another ("NGC 4759 NED" is part
     * of NGC). "Sh 2-155" gives "Sh 2-", which catalogNumber can match
     * (Issue #395).
     */
    catalogPrefixes(targets) {
        const counts = new Map();
        targets.forEach(target => {
            const stem = target.object?.match(/^(.*?)\d+[A-Za-z]*$/)?.[1].trim();
            if (stem) counts.set(stem, (counts.get(stem) ?? 0) + 1);
        });
        const shared = [...counts].filter(([, count]) => count > 1).map(([stem]) => stem);
        return shared
            .filter(stem => !shared.some(other => stem.startsWith(`${other} `)))
            .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
    },

    /**
     * Catalog Coverage: for each catalog, how many of the projects' targets
     * are in it, most first. A target counts once per catalog: its own, from
     * the target database, and those of its other designations whose prefix
     * the target database's catalogue table names (Issue #477). Designations in other catalogs aren't counted
     * (Issue #355).
     * @returns {Array<[string, number]>}
     */
    catalogCoverage(projects) {
        const targetsByCatalog = new Map();
        const count = (catalog, target) => {
            if (!catalog) return;
            if (!targetsByCatalog.has(catalog)) targetsByCatalog.set(catalog, new Set());
            targetsByCatalog.get(catalog).add(target);
        };
        this.imagedDesignations(projects).forEach(designation => {
            const target = DataManager.getTarget(designation);
            const key = target?.object ?? designation;
            count(target?.catalogue ?? this.getCatalogueFromDesignation(designation), key);
            this.otherDesignations(designation).forEach(other => count(this.getCatalogueFromDesignation(other), key));
        });
        return [...targetsByCatalog.entries()]
            .map(([catalog, targets]) => [catalog, targets.size])
            .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    },

    // ============================================================================
    // Validation
    // ============================================================================

    /**
     * Validate project data
     */
    validateProject(projectData) {
        if (!projectData.name || projectData.name.trim() === '') {
            return { valid: false, error: 'Project name is required' };
        }

        if (projectData.name.length > 100) {
            return { valid: false, error: 'Project name too long (max 100 characters)' };
        }

        return { valid: true };
    },

    /**
     * Validate session data
     */
    validateSession(sessionData) {
        if (!sessionData.projectId) {
            return { valid: false, error: 'Project is required' };
        }

        if (!sessionData.date) {
            return { valid: false, error: 'Date is required' };
        }

        // Check date not in future
        const sessionDate = new Date(sessionData.date);
        const today = new Date();
        today.setHours(23, 59, 59, 999); // End of today
        if (sessionDate > today) {
            return { valid: false, error: 'Session date cannot be in the future' };
        }

        const equipmentFields = [
            ['location', 'Location'],
            ['telescope', 'Telescope'],
            ['sensor', 'Sensor'],
            ['filter', 'Filter']
        ];
        for (const [field, label] of equipmentFields) {
            if (!sessionData[field]) {
                return { valid: false, error: `${label} is required` };
            }
        }

        if (!sessionData.subLength || sessionData.subLength <= 0) {
            return { valid: false, error: 'Sub length must be positive' };
        }

        if (!sessionData.numExposures || sessionData.numExposures <= 0) {
            return { valid: false, error: 'Original exposures must be positive' };
        }

        // Used exposures is optional, but if provided must be valid
        if (sessionData.usedExposures !== undefined && sessionData.usedExposures !== null && sessionData.usedExposures !== '') {
            const used = parseInt(sessionData.usedExposures);
            if (used < 0) {
                return { valid: false, error: 'Used exposures must be zero or greater' };
            }
            if (used > sessionData.numExposures) {
                return { valid: false, error: 'Used exposures cannot exceed original exposures' };
            }
        }

        if (sessionData.lastSubEnd) {
            if (!sessionData.firstSubStart) {
                return { valid: false, error: 'Enter First sub started, or leave Last sub ended empty' };
            }
            if (!this.sessionStretch(sessionData, DataManager.getLocation(sessionData.location))) {
                return { valid: false, error: 'Last sub ended must be after First sub started, before noon the next day' };
            }
        }

        return { valid: true };
    },

    // ============================================================================
    // Target Matching (for program import)
    // ============================================================================

    /**
     * Match program targets against database
     */
    async matchProgramTargets(targetList) {
        const lines = targetList.split('\n')
            .map(line => line.trim())
            .filter(line => line.length > 0);

        const results = {
            matched: [],
            failed: []
        };

        for (const designation of lines) {
            // Try exact match on 'object' field
            let target = DataManager.getTarget(designation);

            // If not found, try searching 'other' field
            if (!target) {
                target = this.findTargetInOtherDesignations(designation);
            }

            if (target) {
                results.matched.push({
                    input: designation,
                    target: target,
                    matchedOn: target.object === designation ? 'object' : 'other'
                });
            } else {
                results.failed.push({
                    input: designation,
                    reason: 'Not found in database'
                });
            }
        }

        return results;
    },

    /**
     * Find target by searching 'other' designations field
     */
    findTargetInOtherDesignations(designation) {
        const targets = DataManager.getTargets();

        for (const target of targets) {
            if (!target.other) continue;

            // Split 'other' field by comma and check each designation
            const otherDesignations = target.other.split(',').map(d => d.trim());
            if (otherDesignations.includes(designation)) {
                return target;
            }
        }

        return null;
    },

    /**
     * Get catalogue name from designation prefix
     */
    getCatalogueFromDesignation(designation) {
        const prefix = designation.split(' ')[0].replace(/[0-9-]/g, '');

        return DataManager.catalogueForPrefix(prefix);
    },

    /**
     * Generate CSV for missing targets
     */
    generateMissingTargetsCSV(failedTargets) {
        const header = '"Object","Catalogue","Type","RA","Dec","Const","Mag","Subr","Size_max","Size_min","Common","Other"';

        const rows = failedTargets.map(failed => {
            const designation = failed.input;
            const catalogue = this.getCatalogueFromDesignation(designation);
            return `"${designation}","${catalogue}","","","","","","","","","",""`;
        });

        return [header, ...rows].join('\n');
    }

};
