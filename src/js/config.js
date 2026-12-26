/**
 * config.js
 * Application constants and configuration
 * No state management - that's handled by managers
 */

/**
 * APP_VERSION is x.y.z, where
 *   x — only for complete redesigns or database schema breaks that require migration
 *   y — new features (like cloud cover strip, imaging log)
 *   z — bug fixes, UI tweaks, tutorial updates
 *
 * DB_VERSION must be an integer. It is the IndexedDB schema version only:
 * raising it must not change which backups restore. That is BACKUP_FORMAT's
 * job (Issue #352).
 */
const APP_CONFIG = {
    APP_NAME: 'Astryx',
    APP_TITLE: 'Astryx - Astrophotography Planning Tool',
    APP_VERSION: '1.137.0',
    DB_NAME: 'astryx-db',
    DB_VERSION: 9,
    TARGET_DATA_PATH: './data/',
    // Desktop also checks the web app's copy, so a new target database reaches it without a release (Issue #344)
    TARGET_REMOTE_DATA_URL: 'https://app.astryx.tools/data/',
    TARGET_META_TIMEOUT_MS: 10000, // targets-meta.json and the notes file it names
    TARGET_DOWNLOAD_TIMEOUT_MS: 60000,
    TARGET_UPDATE_RELOAD_DELAY_MS: 1500, // time to read the "reloading" toast
    // The targets-meta.json "format" this version reads; files from before the field are format 1 (Issue #344).
    // Format 2 adds Pos_angle, which desktop stores from schema 3 on (Issue #467).
    // Format 3 adds Group, each target's group of twins, stored from schema 4 on (Issue #477)
    TARGET_DATA_FORMAT: 3,
    // Served from astryx.tools rather than bundled, so it updates without an app release (issue #278)
    USER_GUIDE_URL: 'https://astryx.tools/astryx_assets/astryx-guide.pdf',
    // The in-app User Guide, built from the same chapters by guide/build-guide.sh (Issue #496)
    USER_GUIDE_JSON: 'help/astryx-guide.json',
    GUIDE_READING_LINE_PX: 16,     // a section is being read once its heading is this far up the guide's page
    GUIDE_SEARCH: {
        MAX_HITS: 50,
        HEADING_SCORE: 1000,       // a section whose heading holds every word ranks above any other
        NEAR_SCORE: 60,            // most a section gains for its words side by side...
        NEAR_CHARS_PER_POINT: 10,  // ...one point less for each this many characters between them
        MAX_COUNTED: 20,           // occurrences of a word counted in one section's score
        MAX_PLACES: 200,           // occurrences of a word looked at to find where the words sit closest
        TYPO_MIN_LETTERS: 3,       // shorter words are never read as typos
        TYPO_EDITS: 1,             // a typo is this many edits from a guide word...
        LONG_WORD_LETTERS: 8,      // ...or, for words this long,
        LONG_WORD_EDITS: 2,        // this many
        SNIPPET_BEFORE: 60,        // characters of a result's snippet before the match
        SNIPPET_AFTER: 100,        // and after it
        SNIPPET_WHOLE: 80,         // several words this close are marked as one stretch
        SNIPPET_PLAIN: 140,        // a snippet with no match in the text: its first characters
    },
    DEFAULT_THEME: 'dark',
    // The files in css/themes/, as the sidebar's Theme dropdown lists them. A
    // start-up copy naming another theme is ignored (Issue #411)
    THEMES: ['dark', 'light', 'matrix', 'flat', 'night'],
    // Base text size (px) every rem follows; the sidebar offers MIN..MAX (issue #272)
    FONT_SIZE_DEFAULT_PX: 16,
    FONT_SIZE_MIN_PX: 8,
    FONT_SIZE_MAX_PX: 26,
    // Window Size presets, desktop only (Issue #357): page area in logical px,
    // and the font size that suits it, applied with it
    WINDOW_SIZE_PRESETS: [
        { label: 'Small',   width: 960,  height: 768,  fontSizePx: 9 },
        { label: 'Medium',  width: 1150, height: 920,  fontSizePx: 12 },
        { label: 'Large',   width: 1580, height: 1580, fontSizePx: 18 },
        { label: 'Largest', width: 1820, height: 1820, fontSizePx: 20 },
    ],
    // How long the Window Size label reads "Window size" before showing the size
    WINDOW_SIZE_LABEL_DELAY_MS: 2 * 60 * 1000,
    // Sidebar width range for dragging its edge, in rem so it follows the font size (Issue #285)
    SIDEBAR_MIN_WIDTH_REM: 17.5,
    SIDEBAR_MAX_WIDTH_REM: 30,

    // Calculation constants
    // A night runs from this local hour to the same hour next day, and is
    // named by its evening date (Issue #396)
    NIGHT_BOUNDARY_HOUR: 12,
    MOON_RISE_SET_EXTENSION_DAYS: 1, // search past a noon-to-noon window for the missing rise or set
    TARGET_SEARCH_STEP_SIZE: 1/1440,
    // Closest moon approach: every this many search steps first, then every
    // step around the closest of those (#317)
    MOON_SEPARATION_COARSE_STEPS: 10,
    // Visibility scan: every this many search steps first, then every step
    // where the target could change between two of those (#405)
    VISIBILITY_SCAN_COARSE_STEPS: 60,
    DARK_HOURS_STEP_MINUTES: 10,  // sampling step for hours-above-altitude in darkness
    // Raised when a change to the calculation makes stored Best Months out of
    // date; locations calculated with an earlier one are recalculated at
    // startup (Issue #304: dark hours counted one sample too many; 3, Issue
    // #370: transit scored against solar midnight, not 00:00 on the clock;
    // 4, Issue #374: minor planets get none, Stars score as single stars;
    // 5, Issue #482: a night the target isn't up in the dark scores nothing)
    BEST_MONTHS_VERSION: 5,
    // Best Months reports progress and lets the page repaint after this many targets (#318)
    BEST_MONTHS_PROGRESS_EVERY: 100,
    BEST_MONTHS_DAY_SAMPLING_STEP: 3,   // the best month is scored on every third night (#422)
    // Best Months and Yearly Observability score a night by object type: the
    // altitude it counts above, and how transit near midnight weighs against
    // dark hours. A type not listed takes BEST_MONTHS_DEFAULT_SCORING (#422).
    // Keys are upper case, as getTypeConfiguration looks them up; one row per
    // type the target database holds (Issue #374)
    BEST_MONTHS_TYPE_SCORING: {
        'BRTNB': { altitude: 30, transitWeight: 0.55, darkHoursWeight: 0.45 },
        'CL+EN': { altitude: 30, transitWeight: 0.60, darkHoursWeight: 0.40 },
        'CL+RN': { altitude: 30, transitWeight: 0.60, darkHoursWeight: 0.40 },
        'DRKNB': { altitude: 40, transitWeight: 0.70, darkHoursWeight: 0.30 },
        'GALCL': { altitude: 40, transitWeight: 0.65, darkHoursWeight: 0.35 },
        'GALXY': { altitude: 40, transitWeight: 0.70, darkHoursWeight: 0.30 },
        'GLOCL': { altitude: 40, transitWeight: 0.65, darkHoursWeight: 0.35 },
        'OPNCL': { altitude: 40, transitWeight: 0.65, darkHoursWeight: 0.35 },
        'PLNNB': { altitude: 30, transitWeight: 0.60, darkHoursWeight: 0.40 },
        'REFNB': { altitude: 40, transitWeight: 0.70, darkHoursWeight: 0.30 },
        'SNREM': { altitude: 30, transitWeight: 0.55, darkHoursWeight: 0.45 },
        'STARS': { altitude: 40, transitWeight: 0.75, darkHoursWeight: 0.25 },  // the Exotic catalogue's Stars (Issue #374)
        'PLNET': { altitude: 20, transitWeight: 0.60, darkHoursWeight: 0.40 },  // Planets' Year, Mars outward (Issue #483)
        'MPLAN': { altitude: 30, transitWeight: 0.60, darkHoursWeight: 0.40 }   // Planets' Year (Issue #483)
    },
    // Planets' Year (Issue #483): how much of a night's score is how close the
    // object comes (the window's least distance over the night's), by name,
    // then by type. Mars and the minor planets change most in distance
    PLANETS_YEAR_DISTANCE_WEIGHT: {
        'Mars': 0.40, 'Jupiter': 0.15, 'Saturn': 0.10, 'Uranus': 0.05, 'Neptune': 0.05,
        'MPLAN': 0.40
    },
    // Planets' Year: Mercury and Venus score by their height with the Sun this
    // far down at dusk or dawn, a night lower than minAltitude scoring nothing
    PLANETS_YEAR_INNER: { planets: ['Mercury', 'Venus'], sunAltitude: -6, minAltitude: 5 },
    BEST_MONTHS_DEFAULT_SCORING: { altitude: 30, transitWeight: 0.60, darkHoursWeight: 0.40 },
    // Types whose catalogue RA/Dec is a placeholder (RA 0h, Dec 0°), not where
    // the object is: minor planets and the major planets move night to night.
    // The views place them with getTargetPosition (Issue #462); the Optimizer
    // leaves them out (Issues #374, #464)
    NO_FIXED_POSITION_TYPES: ['MPLAN', 'PLNET'],
    MINOR_PLANET_TYPE: 'MPLAN',
    PLANET_TYPE: 'PLNET',   // the major planets, positioned by astro-planet.js (Issue #464)
    // Minor planet orbits from the Minor Planet Center (Issue #462): a saved
    // orbit is fetched again once it's this old; offline, it's used as it is
    MINOR_PLANET_ORBIT_CACHE_MS: 7 * 24 * 60 * 60 * 1000,
    MINOR_PLANET_ORBIT_KEY_PREFIX: 'mpcOrbit:',    // localStorage key, before the designation
    // A view asks again for an orbit whose fetch failed after this long (Issue #462)
    MINOR_PLANET_ORBIT_RETRY_MS: 5 * 60 * 1000,
    // Closer than this, a two-body position is flagged approximate (Issue #462)
    MINOR_PLANET_CLOSE_APPROACH_AU: 0.05,
    // Farther than this from its orbit's epoch, a minor planet's two-body
    // position is flagged approximate (15″ at 6 months, arcminutes past a
    // year; astro-minor-planet.js). Issue #469
    MINOR_PLANET_EPOCH_WARN_MONTHS: 6,
    DAYS_PER_MONTH: 365.25 / 12,
    // The MPC moves every orbit to a new epoch on a fixed grid, this many
    // days apart (2026-06-09, 2026-12-26, ...). Issue #473
    MPC_EPOCH_INTERVAL_DAYS: 200,
    // Last sub ended, worked out from First sub started (Issue #538): this
    // much is added for dithering, autofocus and the like
    SESSION_OVERHEAD: { MINUTES: 2, PER_SUB_MINUTES: 30 },
    // The asteroid check (Issue #531). Orbits of asteroids
    // to this absolute magnitude are downloaded: 99.6% of those brighter than
    // magnitude 19.5 in the sky, against a third more to download for the rest
    ASTEROID_MAX_H: 17.5,
    ASTEROID_DOWNLOAD_MB: 115,                          // about, for the download's text
    // JPL is asked whether newer orbits are out this long after the last time
    ASTEROID_EPOCH_CHECK_MS: 21 * 24 * 60 * 60 * 1000,
    ASTEROID_EPOCH_KEY: 'asteroidEpoch',                // localStorage key: JPL's epoch, and when it was asked
    ASTEROID_TRACK_STEP_MINUTES: 5,
    ASTEROID_SKY_SAMPLES: 12,                           // the Moon's light is looked at this often in a target's time
    // The search's rough first look: room for light-time and the Earth's
    // approximate place, and how much farther than its speed takes it an
    // asteroid is allowed to get
    ASTEROID_SEARCH_MARGIN_DEG: 0.03,
    ASTEROID_SEARCH_PATH_MARGIN: 1.2,
    // The magnitude limit offered is this much brighter than the one worked
    // out, for finding an asteroid by eye
    ASTEROID_LIMIT_EYE_MARGIN_MAG: 0.5,
    ASTEROID_LIMIT_RANGE: { MIN: 5, MAX: 22 },          // what can be typed
    // What the magnitude limit takes a camera and sky to be: electrons per
    // second per cm² from a magnitude 0 star, for a one-shot color camera;
    // read noise; a star's width; and how far above the noise a star shows
    ASTEROID_LIMIT_MODEL: { ZERO_MAG_ELECTRONS: 6.4e5, READ_NOISE_ELECTRONS: 1.5, STAR_FWHM_ARCSEC: 3, SNR: 6 },
    BORTLE_SKY_MAG: [21.9, 21.7, 21.4, 20.8, 19.8, 18.9, 18.3, 17.8, 17.0],  // mag/arcsec², classes 1 to 9
    // Close passes (Issue #473): the Utilities card's choices, its first
    // ones, and the search's steps (close-pass-calculations.js)
    CLOSE_PASS_SEPARATIONS_ARCMIN: [1, 5, 15, 60, 120],
    CLOSE_PASS_DEFAULT_SEPARATION_ARCMIN: 5,
    CLOSE_PASS_LOOK_AHEADS: [
        { label: 'One week', nights: 7 },
        { label: 'One month', nights: 30 },
        { label: 'One quarter', nights: 91 },
        { label: 'One year', nights: 365 },
        { label: 'Three years', nights: 1096 }
    ],
    CLOSE_PASS_DEFAULT_LOOK_AHEAD_NIGHTS: 30,
    CLOSE_PASS_MAX_SEGMENT_DEG: 1,          // a mover's path is straight lines no longer than this
    CLOSE_PASS_VISIBILITY_STEP_MIN: 15,     // the night's sampling for a moment both are visible
    CLOSE_PASS_GAP_NIGHTS: 2,               // nights a pass can miss (not visible) and stay one pass
    CLOSE_PASS_YIELD_MS: 50,                // the search lets the page redraw this often
    // The night sky without the Moon, for every location and view (Issue #528);
    // only the asteroid check's magnitude limit goes by BORTLE_SKY_MAG
    DARK_SKY_MAG: 21.5,             // mag/arcsec²
    // Moonlight in the night sky: Krisciunas & Schaefer (1991, PASP 103,
    // 1033), V band. RAYLEIGH, MIE and MIE_NEAR are its scattering terms
    // for the air and the aerosols (MIE_NEAR close to the Moon)
    MOONLIGHT_MODEL: {
        EXTINCTION_MAG: 0.2,        // magnitudes lost per airmass
        RAYLEIGH: 10 ** 5.36,
        MIE: 10 ** 6.15,
        MIE_NEAR: 6.2e7
    },
    // Sky quality model (astro-sun.js), a heuristic ranking aid, not
    // photometry; magnitudes are mag/arcsec² (Issue #422)
    SKY_QUALITY_MODEL: {
        // solarBrightnessUltraSmooth: a tanh step from DARK_SKY_MAG to the
        // daylit one, centred and as wide as below in sun altitude
        SUN_BRIGHT_SKY_MAG: 11.5,
        SUN_TRANSITION_WIDTH_DEG: 12.0,
        SUN_TRANSITION_CENTER_DEG: -6.0,
        // Sky brightness to quality (0-1): from a rung's mag up to the next
        // one, quality rises from base by rise; below the last, it falls to 0
        QUALITY_RUNGS: [
            { mag: 21.5, base: 1.0 },
            { mag: 19.0, base: 0.7, rise: 0.3 },
            { mag: 17.5, base: 0.4, rise: 0.3 },
            { mag: 16.0, base: 0.15, rise: 0.25 },
            { mag: 14.0, base: 0, rise: 0.15 }
        ]
    },
    YEARLY_FULL_MOON_ILLUMINATION: 0.90, // Yearly circles a night's Moon this lit (0-1) at its peak (#425)
    YEARLY_SCORE_CONTRAST: 0.7,     // Yearly's night score is raised to this power, to spread the shading (#425)
    TODO_YEAR_SCORE_CONTRAST: 8,    // Year's Best: a month's best-night score is raised to this power for its shading, so the months either side of the best stand apart (#482). A theme can set its own in --todo-year-contrast
    TODO_YEAR_MIN_OPACITY: 0.04,    // Year's Best: a month shaded fainter than this is left empty, so the background shows through (#482)
    YEARLY_GRAPH_HEIGHT_PX: 310,
    YEARLY_GRAPH_MIN_WIDTH_PX: 400,
    YEARLY_GRAPH_FALLBACK_WIDTH_PX: 1100, // the graph's width while its container has none (hidden) (#425)

    // DSS background image cache duration in ms
    DSS_CACHE_DURATION: 15 * 24 * 60 * 60 * 1000,
    DSS_LARGE_CACHE_DURATION: 7 * 24 * 60 * 60 * 1000,
    // Ends the cache key of a Wider (3x) image, which expires on the shorter duration
    DSS_LARGE_KEY_SUFFIX: '_3x',
    // Images cached before the tangent-plane scale (Issue #433) have another geometry
    DSS_KEY_PREFIX: 'dsstan_',
    // Expired DSS images are purged once per app start, this long after
    // startup so the scan doesn't slow it
    DSS_PURGE_DELAY_MS: 5000,
    // Chunk size (bytes) for base64 conversion of cached DSS images — avoids
    // spreading large byte arrays into String.fromCharCode all at once.
    DSS_BASE64_CHUNK_SIZE: 8192,
    // Viewfinder: sky image pixels across the frame's long side, and the
    // tallest the view may be, in percent of the window height
    FOV_DSS_FRAME_PIXELS: 1200,
    // DSS2 colour HiPS survey (Issue #342): tile side in pixels and deepest
    // tile order, from the survey's properties file; how long a mirror may go
    // without answering or sending more of a tile before the next is tried,
    // and how many tiles download at once, so each gets a share of a slow
    // link (Issue #432); quality of the built image;
    // longest wait for the page to show "Building image" before building
    DSS_HIPS_TILE_WIDTH: 512,
    DSS_HIPS_MAX_ORDER: 9,
    DSS_HIPS_TILE_TIMEOUT_MS: 15000,
    DSS_HIPS_TILES_IN_FLIGHT: 6,
    DSS_HIPS_JPEG_QUALITY: 0.9,
    DSS_HIPS_PAINT_WAIT_MS: 100,
    FOV_VIEW_MAX_HEIGHT_VH: 70,
    // Viewfinder's 15° field: the frame's long side whatever the equipment;
    // the least width and height a frame can be grabbed by to drag it, for
    // a long telescope's small one there; Recenter target is highlighted
    // once the target is within this percent of the frame's half-width or
    // half-height of an edge, or past it (Issue #469)
    FOV_WIDE_FIELD_DEG: 15,
    FOV_DRAG_MIN_GRAB_PX: 44,
    FOV_RECENTER_EDGE_PCT: 10,
    // Viewfinder: suggest a shorter focal length when the target spans more
    // than this percent of the field width or covers more than this percent
    // of its area, chosen so the target would span this fraction of the
    // field's smaller side (#338)
    FOV_LARGE_TARGET_WIDTH_PCT: 70,
    FOV_LARGE_TARGET_AREA_PCT: 50,
    FOV_SUGGESTED_TARGET_FRACTION: 0.7,
    // Viewfinder snapshot caption (#343): font size as a fraction of the
    // snapshot's width, never below the minimum; padding and margin in
    // font sizes; white text on a translucent black box so it reads over
    // bright nebulosity and black sky alike
    FOV_SNAPSHOT_CAPTION_FONT_FRACTION: 0.02,
    FOV_SNAPSHOT_CAPTION_MIN_FONT_PX: 11,
    FOV_SNAPSHOT_CAPTION_LINE_HEIGHT: 1.35,
    FOV_SNAPSHOT_CAPTION_PADDING_EM: 0.6,
    FOV_SNAPSHOT_CAPTION_MARGIN_EM: 0.6,
    FOV_SNAPSHOT_CAPTION_TEXT: '#ffffff',
    FOV_SNAPSHOT_CAPTION_BACKGROUND: 'rgba(0, 0, 0, 0.65)',
    FOV_SNAPSHOT_JPEG_QUALITY: 0.92,
    FOV_SNAPSHOT_DEFAULT_NAME: 'Astryx_snapshot', // file name when no target is selected
    // Viewfinder center crosshair and N marker, in canvas pixels (Issue #433)
    FOV_CROSSHAIR_ARM_PX: 14,                 // from the center to each arm's outer end
    FOV_CROSSHAIR_GAP_PX: 4,                  // from the center to each arm's inner end
    FOV_CROSSHAIR_DOT_RADIUS_PX: 2.5,
    FOV_NORTH_MARKER_INSET_PX: 12,            // from the frame edge to the N marker's center
    // Holding ↺ or ↻ turns again after this delay, then at this interval (Issue #433)
    FOV_ROTATE_HOLD_DELAY_MS: 500,
    FOV_ROTATE_REPEAT_MS: 50,
    // Viewfinder Annotate (Issue #465). Every object in the view is circled.
    // How many objects are circled and named is the user's pick of a step:
    // one (the current target), the total parted in STEPS equal parts, or
    // all; both start at all (the last step). Catalogue entries
    // naming each other as aliases within DUPLICATE_ARCMIN are one object.
    // Sizes in canvas pixels: the smallest marker's radius, the label's font
    // (before the font-size setting scales it) and its gap from the marker,
    // the marker's line and the halo drawn under lines and labels.
    FOV_ANNOTATION_STEPS: 4,
    FOV_ANNOTATION_DUPLICATE_ARCMIN: 1,
    FOV_ANNOTATION_MIN_RADIUS_PX: 3,
    // The step along a position angle that sets the drawn axis's direction (Issue #467)
    FOV_AXIS_STEP_ARCMIN: 1,
    FOV_ANNOTATION_FONT_PX: 11,
    FOV_ANNOTATION_LABEL_GAP_PX: 3,
    FOV_ANNOTATION_LINE_PX: 1.5,
    FOV_ANNOTATION_HALO_PX: 3,
    // A planet's or minor planet's track in Annotate (Issue #465): a point
    // every TRACK_STEP_HOURS from dusk to dawn, a circle TRACK_MARK_RADIUS_PX
    // in radius round each end, a tick TRACK_TICK_PX long where it is at the
    // time shown, and the times at its ends from TRACK_TIMES_MIN_PX long; in
    // canvas pixels. An asteroid's track (Issue #531) is drawn the same, with
    // its times however short it is and no tick
    FOV_TRACK_STEP_HOURS: 1,
    FOV_TRACK_MARK_RADIUS_PX: 7,
    FOV_TRACK_TICK_PX: 10,
    FOV_TRACK_TIMES_MIN_PX: 40,

    // Number of the top-ranked targets used to generate combinations
    TOP_RANKED_TARGETS: 37,

    // Target Optimizer scoring (Issue #428); appendix-optimizer.md quotes these
    OPTIMIZER_WEIGHTS: {
        windowDuration:   0.30,
        peakAltitude:     0.25,
        transitCentering: 0.15,
        moonSeparation:   0.30
    },
    OPTIMIZER_MIN_WINDOW_HOURS: 1,      // shorter windows are left out; this long scores 0
    OPTIMIZER_FULL_WINDOW_HOURS: 8,     // a window this long or longer scores 100
    MOON_SCORE_ZERO_BRIGHTENING_MAG: 5, // moonlight brightening the sky at the target this much scores 0 (Issue #528)
    // With a narrowband filter, a target that shines in emission lines loses
    // this share of what the Moon takes off in broadband (Issue #527). A rule
    // of thumb for all lines and bandwidths, not a measurement: [O III] gets
    // more moonlight than this suggests, Hα less
    MOON_NARROWBAND_SHARE: 0.40,
    MOON_NARROWBAND_TYPES: ['BRTNB', 'PLNNB', 'SNREM', 'CL+EN'],
    MOON_SCORE_STEP_MINUTES: 15,        // Moon score sample interval, in the Optimizer and Yearly (#522)
    OPTIMIZER_COMBINATIONS_PER_SIZE: 5, // solo targets, pairs and triplets shown
    // Targets scored between repaints, so a long list shows progress (Issue #405)
    OPTIMIZER_SCORE_CHUNK_SIZE: 250,
    OPTIMIZER_COMBO_STEP_MINUTES: 5,    // altitude grid for giving a combination's members the night (Issue #383)

    // UI constants
    MIN_CONTINUOUS_DARK_HOURS: 2, // longest dark run above min altitude for a target to count as observable (To-Do, Best Months)
    TOAST_DURATION_MS: 6000, // how long a toast stays up
    TOAST_LONG_DURATION_MS: 10000, // for toasts with more to read
    TOAST_SHOW_DELAY_MS: 10,   // lets a new toast render hidden first, so it fades in (Issue #413)
    TOAST_FADE_MS: 300,        // a toast's fade out, the .toast transition in base.css
    DOWNLOAD_URL_REVOKE_DELAY_MS: 60000, // how long a web download's blob URL is kept, so the download can start (#312)
    TOOLTIP_POINTER_OFFSET_PX: 12, // gap between the pointer and its tooltip
    TOOLTIP_DELAY_MS: 500,         // hover time before a tooltip shows (Issue #444)
    MODAL_SCROLL_TOP_DELAY_MS: 150,    // after a dialog's save or delete, before it scrolls back to the top (Issue #453)
    PROGRAMS_TAB_SWITCH_DELAY_MS: 100, // lets the Imaging Log load before Create Imaging Program opens its Programs tab (Issue #453)
    SYSTEM_MENU_OFFSET_PX: 5,      // gap between the system menu button and its menu (Issue #444)
    TUTORIAL_RESUME_DELAY_MS: 500, // lets the reloaded app settle before a tutorial resumes (Issue #444)
    TUTORIAL_ADVANCE_DELAY_MS: 600,   // after a click step's click, so its dialog or view can open (Issue #448)
    TUTORIAL_SCROLL_SETTLE_MS: 400,   // a scrollTo step's smooth scroll, before its callout is placed (Issue #448)
    TUTORIAL_PANEL_MARGIN_PX: 16,     // a tutorial panel's least distance from the window's edge (Issue #448)
    TUTORIAL_CALLOUT_GAP_PX: 12,      // between a callout and its target (Issue #448)
    TUTORIAL_HIGHLIGHT_PADDING_PX: 4, // the highlight's border outside its target (Issue #448)
    TUTORIAL_BOOKMARK_ID: 'tutorial-bookmark', // the one tutorial progress record (Issue #503)
    DROPDOWN_EDGE_MARGIN_PX: 8, // gap kept between an open dropdown menu and the edge it would cross
    // Target Selection results (#338): the first batch shown, each batch
    // added on scrolling, the most kept, whether they're shuffled, and the
    // most an imaging program can be created from
    FILTER_INITIAL_RESULTS_BATCH: 15,
    FILTER_LAZY_LOAD_BATCH_SIZE: 15,
    FILTER_MAX_TOTAL_RESULTS: 20000,
    FILTER_RANDOMIZE_RESULTS: true,
    FILTER_MAX_IMAGING_PROGRAM_TARGETS: 199,
    // A type also shown when another is ticked: a cluster with an emission
    // nebula is a target for anyone looking for emission nebulae (#533)
    FILTER_TYPE_SHOWN_WITH: { 'CL+EN': 'BRTNB', 'CL+RN': 'REFNB' },
    TARGET_SEARCH_MIN_CHARS: 2, // Target Selection searches by name from this many characters (#478)
    SEARCH_DEBOUNCE_MS: 300, // wait after the last keystroke in a search box before searching (#314, #334)
    SEARCH_UNTICKED_NAMES_SHOWN: 4, // the Results card names up to this many unticked catalogs and types hiding search matches (#491)
    PROJECT_TARGET_SEARCH_LIMIT: 10, // matches listed under the project dialog's target search (#314)
    PROJECT_HIGHLIGHT_MS: 1500, // how long a project card stays highlighted after a report link opens it (#355)
    DEFAULT_MIN_SIZE: 4.0,   // target filter arc minutes
    DEFAULT_MAX_MAG: 14.5,   // target filter magnitude
    DEFAULT_MIN_ALTITUDE_DEG: 35, // Min Altitude for every tool until one is set (#419)
    FILTER_MIN_SIZE_RANGE: [0.1, 999], // Settings bounds for Min Target Size, arcmin (#329)
    FILTER_MAX_MAG_RANGE: [-5, 20],    // Settings bounds for Limiting Magnitude (#329)
    LOG_CLOCK_CHANGE_TOLERANCE_S: 60, // a log time stepping back an hour, give or take this, is a fall-back (Issue #397)
    // A zone's standard offset is the smallest found looking this far ahead, at
    // this step: shorter than any zone's stretch of standard time (Issue #366)
    STANDARD_OFFSET_SPAN_DAYS: 365,
    STANDARD_OFFSET_STEP_DAYS: 7,

    // What a filter passes, for PixInsight's SPCC and SPFC (Issue #504).
    // A narrowband filter has one band, a multi-band filter two or more.
    FILTER_KINDS: [
        { id: 'none', label: 'None (no filter)' },
        { id: 'broadband', label: 'Broadband' },
        { id: 'narrowband', label: 'Narrowband' },
        { id: 'multiband', label: 'Multi-band' },
    ],
    // Emission lines a band can pass, with their rest wavelengths in nm.
    // [S II] is a doublet (671.6 and 673.1 nm); its filters centre between
    // the two. 'other' has no wavelength: it is typed in.
    EMISSION_LINES: [
        { id: 'Ha', label: 'Hα', wavelengthNm: 656.3 },
        { id: 'Hb', label: 'Hβ', wavelengthNm: 486.1 },
        { id: 'OIII', label: '[O III]', wavelengthNm: 500.7 },
        { id: 'SII', label: '[S II]', wavelengthNm: 672.4 },
        { id: 'NII', label: '[N II]', wavelengthNm: 658.4 },
        { id: 'other', label: 'Other', wavelengthNm: null },
    ],

    EQUIPMENT_EXPORT_FILE_NAME: 'astryx-equipment.json', // filters and sensors for the PixInsight scripts (Issue #455)

    // A guide scope's or guide camera's role; a telescope or sensor without
    // one is imaging gear (Issue #506)
    EQUIPMENT_ROLE_GUIDE: 'guide',
    // The guide camera binnings a guide scale is shown for (Issue #506)
    GUIDE_BINNINGS: [1, 2],

    // IndexedDB store names
    STORES: {
        SETTINGS: 'settings',
        LOCATIONS: 'locations',
        TELESCOPES: 'telescopes',
        SENSORS: 'sensors',
        PINNED_TARGETS: 'pinnedTargets',
        TODO_TARGETS: 'toDoTargets',
        TARGET_NOTES: 'targetNotes',
        TARGETS: 'targets',
        FILTERS: 'filters',
        IMAGING_PROJECTS: 'imagingProjects',
        IMAGING_SESSIONS: 'imagingSessions',
        IMAGING_PROGRAMS: 'imagingPrograms',
        DSS_CACHE: 'dssCache',
        TUTORIAL_PROGRESS: 'tutorialProgress'
    },

    // Allowed location elevations (meters); the Dead Sea shore is about -430 m (issue #267)
    LOCATION_ELEVATION_MIN_M: -500,
    LOCATION_ELEVATION_MAX_M: 9000,
    DEFAULT_BORTLE: 4, // a location's Bortle scale when none is picked (#419)

    NOTIONAL_HORIZON: [
        { azimuth: 0, elevation: 0 },
        { azimuth: 90, elevation: 0 },
        { azimuth: 180, elevation: 0 },
        { azimuth: 270, elevation: 0 }
    ],

    // Default target (used when no current target is selected)
    DEFAULT_TARGET: 'M 42',

    // Daily Visibility and To Do List: hours past midnight before which we default to previous night
    DV_LOOKBACK_CUTOFF_HOUR: 12,

    // Date arrows (◀ ▶): holding one down steps again after this delay, then at this interval
    DATE_STEP_HOLD_DELAY_MS: 500,
    DATE_STEP_REPEAT_MS: 100,
    DATE_POPUP_GAP_PX: 4, // gap between a date field and its calendar, and the calendar and the window's edge (#419)

    // Daily visibility: how long the moon dial takes to move to a new night
    DV_MOON_DIAL_ANIMATION_MS: 600,
    MOON_HAZE_DIMMING_LIMIT_MAG: 6, // magnitudes below full at which the dial draws no haze (thin crescent)

    // Daily Visibility's timeline and forecast (#425)
    DV_TIMELINE_HEIGHT_PX: 300,
    DV_SKY_DIM_FRACTION: 0.4,     // the middle of the sky scale, between dark and bright: the timeline's and legend's Dim (Issue #404)
    DV_GRADIENT_STOPS: 100,         // sky-brightness samples across the timeline
    DV_ALTITUDE_CURVE_SAMPLES: 200, // altitude samples in the target's curve
    DV_FORECAST_DAYS_AHEAD: 4,      // the cloud strip is shown for nights up to this many days ahead
    DV_FORECAST_CACHE_MS: 60 * 60 * 1000, // a location's forecast is fetched again after this long
    DV_WIND_FALLBACK_WIDTH_PX: 800, // the wind chart's width while its band has none (hidden)
    // Jet Stream row: the strongest wind at these pressure levels (about
    // 9-12 km up) as a text level. The boundaries are a starting point from
    // amateur practice, not a published standard (Issue #500)
    DV_JET_PRESSURE_LEVELS_HPA: [300, 250, 200],
    DV_JET_LEVELS: [
        { id: 'calm',     label: 'Calm',         belowMs: 15 },
        { id: 'moderate', label: 'Moderate',     belowMs: 30 },
        { id: 'strong',   label: 'Strong',       belowMs: 45 },
        { id: 'jet',      label: 'Jet overhead', belowMs: Infinity },
    ],
    MPH_TO_MS: 0.44704,             // the forecast's winds are in mph
    DV_JET_BLEND_HOURS: 1,          // the Jet Stream row's shades blend into each other over this long

    // Daily Visibility and Yearly redraw this long after the window stops resizing (#425)
    RESIZE_REDRAW_DELAY_MS: 200,

    // Backup reminder constants
    BACKUP_REMINDER_INTERVAL_DAYS: 7,   // default reminder interval (days)
    DEFAULT_BACKUP_DELAY_MINUTES: 60,   // auto-backup waits this long after a change until a delay is set (#419)
    // Desktop keeps the newest automatic backups plus the newest of each
    // recent month, and deletes older ones (#365)
    DEFAULT_BACKUP_KEEP_LAST: 10,
    BACKUP_KEEP_LAST_RANGE: [1, 1000],
    DEFAULT_BACKUP_KEEP_MONTHS: 12,
    BACKUP_KEEP_MONTHS_RANGE: [0, 120], // 0 keeps no monthly backups
    BACKUP_REMINDER_AMBER_DAYS: 7,      // sidebar indicator turns the warning color after this many days
    BACKUP_REMINDER_RED_DAYS: 14,       // and bold after this many
    BACKUP_RESTORE_AGE_WARNING_DAYS: [30, 90, 180], // restore dialog: an older backup is marked age-30, age-90, age-180 (#338)

    // Settings left out when the restore dialog compares a backup with current
    // data: bookkeeping and machine-specific values, not user data (issue #249).
    // lastBestMonthsCalculated is only in backups made before #422
    BACKUP_COMPARE_IGNORED_SETTINGS: [
        'lastChangeTimestamp', 'lastBackupTimestamp', 'bestMonthsCalculated', 'lastBestMonthsCalculated', 'backupFolder'
    ],

    // Settings that belong to this machine, kept when settings are restored
    // from a backup, e.g. a web backup has no backup folder (issue #249)
    BACKUP_RESTORE_KEPT_SETTINGS: ['backupFolder', 'lastBackupTimestamp'],

    // Backup file format, written as backupFormat. Restore accepts this format
    // and older ones; a file without the field is format 1. Raise it only when
    // a store's records change in a way the load-time migrations can't absorb
    // (Issue #352).
    BACKUP_FORMAT: 1,

    // Longest version, dbVersion or targetVersion string a backup file may
    // hold; anything else is refused before the restore dialog (Issue #362)
    BACKUP_VERSION_FIELD_MAX_LENGTH: 32,

    // The Backup dialog's size estimate: typical bytes per record in a
    // backup's JSON (Best Months left out), the fixed fields, and how much
    // a zip keeps, measured on real backups (Issue #354)
    BACKUP_SIZE_BYTES_PER_RECORD: {
        settings: 500,
        locations: 1000,
        telescopes: 500,
        sensors: 500,
        filters: 150,
        pinnedTargets: 100,
        toDoTargets: 100,
        targetNotes: 600,
        imagingProjects: 2000,
        imagingSessions: 1200,
        imagingPrograms: 300,
        tutorialBookmark: 150,
        targets: 292,
    },
    BACKUP_SIZE_OVERHEAD_BYTES: 2000,
    BACKUP_COMPRESSION_RATIO: { targets: 0.09, userData: 0.26 },

    // Session analysis learned defaults (issue #145)
    DEFAULT_SUB_GAP_S: 5,              // seconds between end of exposure and start of next (camera download + overhead)
    DEFAULT_DITHER_DURATION_S: 25,     // seconds for dither + guide settle
    DEFAULT_FRAMES_PER_DITHER: 3,      // user-settable frames between dithers

    FEATURES: {
        OPTIMIZER_COMBINATIONS: true,  // Issue #38 - combination mode for target optimizer
        CLOUD_COVER: true,             // Issue #81 - cloud cover strip on daily visibility timeline (experimental)
        DEBUG_LOGGING: false           // Issue #177 - gate for per-render/per-interaction console.log noise
    },

    // Sequence planner optimization settings
    SEQ_PLAN_MIN_INTEGRATION_MINUTES: 120,    // Usable integration each target should get; about what dithering needs to pay off
    SEQ_PLAN_HANDOVER_STEP_PERCENT: 1,        // Step when searching for the best handover between targets
    SEQ_PLAN_MAX_REORDER_TARGETS: 3,          // Up to this, every target order is tried (orders grow as n!); above it, targets are scheduled earliest deadline first
    SEQ_PLAN_REGENERATE_DELAY_MS: 1000,       // Wait after the last input change before rebuilding the plan
    SEQ_PLAN_RECALCULATE_DELAY_MS: 1000,      // Wait after the last overhead change before recalculating the plan in its current order
    SEQ_PLAN_COLLAPSE_DELAY_MS: 10,           // A target's row collapses a frame after its header turns, so the transition runs (Issue #453)
    SEQ_PLAN_DEFAULT_EXPOSURE_S: 300,         // Exposure a target starts with until one is typed for it (issue #264)
    SEQ_PLAN_EXPOSURE_INPUT_DELAY_MS: 300,    // Wait after the last keystroke in an exposure field before recalculating
    SEQ_PLAN_MAX_EARLY_START_MINUTES: 60,     // A Custom start may be up to this long before astronomical dusk
    // Overheads until one is set (Issue #430)
    SEQ_PLAN_DEFAULT_AF_INTERVAL_MINUTES: 60,
    SEQ_PLAN_DEFAULT_AF_DURATION_MINUTES: 2,
    SEQ_PLAN_DEFAULT_FLIP_DURATION_MINUTES: 2,
    SEQ_PLAN_DEFAULT_FLIP_OFFSET_MINUTES: 0,
    SEQ_PLAN_DEFAULT_CALIBRATION_MINUTES: 5,
    SEQ_PLAN_DEFAULT_FLIP_PAUSE_MINUTES: 4,   // Meridian Flip Pause until one is set; Log Analysis checks flips against it too (#338)

    // External data APIs
    APIS: {
        OPEN_METEO: 'https://api.open-meteo.com/v1/forecast?latitude={LAT}&longitude={LON}&hourly=cloudcover,cloudcover_low,cloudcover_mid,cloudcover_high,windspeed_10m,temperature_2m,dewpoint_2m,{UPPER_WIND}&timezone=auto&past_days=1&forecast_days=7&wind_speed_unit=mph',
        // Mirrors of the CDS/P/DSS2/color HiPS survey, tried in this order;
        // the name is shown while a mirror that doesn't answer is skipped (Issue #342)
        DSS_HIPS_MIRRORS: [
            { name: 'ESA', url: 'https://skies.esac.esa.int/DSSColor' },
            { name: 'MAST', url: 'https://stpubdata.s3.us-east-1.amazonaws.com/mast/skybackgrounds/DSSColor' },
            { name: 'CSIRO', url: 'https://casda.csiro.au/hips/DSS2/color' },
            { name: 'CDS', url: 'https://alasky.cds.unistra.fr/DSS/DSSColor' },
            { name: 'China-VO', url: 'https://hips.china-vo.org/m/CDS_P_DSS2_color' }
        ]
    },

    // To Do List chart altitude graph (Issue #147)
    TODO_ALTITUDE_SAMPLE_POINTS: 24,     // number of samples across dusk-dawn window
    TODO_ALTITUDE_GRAPH_STYLE: 'fill',   // 'fill' or 'line'
    TODO_ALTITUDE_GRAPH_ALPHA: 0.65,     // opacity of fill or line
    TODO_ALTITUDE_GRAPH_LINE_WIDTH: 4.0, // line width (used for both 'line' mode and fill outline)
    TODO_MIDNIGHT_LINE_WIDTH: 2.5,       // the chart's line at midnight (Issue #525)
    TODO_HOUR_LINE_WIDTH: 1,             // the chart's other hour lines
    TODO_HOUR_LINE_STEP: 2,              // hours between them, counted from midnight

    // Guiding Settings section of the combined log report: one night's
    // judgement of each guide setting from what the logs show. Persistence
    // is the frame-to-frame correlation of the settled guide error.
    GUIDE_SETTINGS_ANALYSIS: {
        CAL_TARGET_STEPS:        12,    // PHD2 calibration aims for about this many RA steps
        CAL_MIN_STEPS:           8,     // fewer RA steps gives a less accurate calibration
        CAL_MAX_STEPS:           20,    // more RA steps only makes calibration slower
        CAL_NORMALISE_MAX_DEC_DEG: 80,  // a calibration above this Dec isn't normalised to Dec 0: 1 ÷ cos(Dec) grows too fast (Issue #508)
        CAL_LEARNED_CHANGE_FACTOR: 1.5, // a night whose steps move the star this many times farther or less far than the rig's median is flagged (Issue #508)
        CAL_STEP_ROUND_MS:       100,   // suggested calibration steps are rounded to this
        MAX_DURATION_HIT_PCT:    0.5,   // % of frames at the Max RA/Dec duration cap before it's limiting corrections
        PERSISTENCE_HIGH:        0.5,   // above this, errors linger: corrections may lag
        PERSISTENCE_LOW:         -0.1,  // below this, errors flip each frame: corrections overshoot
        AGGRESSION_STEP_PCT:     10,    // suggested aggression change to test
        MIN_MOVE_OPTIONS_PX:     [0.1, 0.2],  // ASIAir's Corrected Trigger Accuracy choices
        SEEING_CHASE_FACTOR:     2,     // seeing jitter above this × min move means guiding chases seeing
        STABILITY_RMS_RATIO_MIN: 2,     // Guide Stability under this × settled RMS makes settles run long
        STABILITY_ROUND_ARCSEC:  0.5,   // suggested Guide Stability is rounded up to this
        RA_DEC_BIAS_RATIO:       1.5,   // RA/Dec RMS ratio (or its inverse) beyond this is unbalanced
        STAR_MASS_CHANGE_SESSIONS: 2,   // sessions with "mass changed" star losses (code 6) before suggesting a higher tolerance
    },
    DEFAULT_GUIDE_STABILITY_ARCSEC: 2,  // ASIAir Guide Stability, entered on the Log Analysis screen

    // Utilities' Guide Settings tool (Issue #507): starting points for the
    // ASIAIR's guide settings, from the rig, the night's forecast and its
    // targets, as the Guiding chapter of the User Guide gives them
    GUIDE_SETTINGS: {
        GUIDE_RATES:            [0.25, 0.5, 0.75, 1],  // × sidereal, the mount's guide rate choices
        DEFAULT_GUIDE_RATE:     0.5,
        MOUNTS: [
            { id: 'strainWave', label: 'Strain wave', exposureS: 1, poorExposureS: 2 },
            { id: 'wormGear',   label: 'Worm gear',   exposureS: 2, poorExposureS: 3 },
        ],
        SIDEREAL_ARCSEC_PER_S:  15,     // how far the sky turns in a second, at Dec 0
        CAL_PX_PER_STEP:        2,      // each calibration step should move the star about this many guide pixels
        CAL_HIGHEST_TARGET_MAX_STEPS: 35, // more RA steps than this at the night's highest-Dec target calls for a longer step
        CAL_HIGHEST_DEC_DEG:    80,     // a target above this Dec is planned for as if at it: 1 ÷ cos(Dec) grows too fast
        AGGRESSION_PCT:         50,
        POOR_AGGRESSION_PCT:    35,     // on a strong-jet night, or with a low target
        POOR_JET_LEVELS:        ['strong', 'jet'],  // DV_JET_LEVELS ids that count as a poor-seeing night
        LOW_TARGET_ALT_DEG:     30,     // a target that peaks below this looks through two or more airmasses
        MAX_DURATION_MS:        1000,
        GUSTY_MAX_DURATION_MS:  600,
        GUSTY_WIND_MPH:         5,      // the night's strongest 10 m wind from this is gusty
        STRONG_WIND_MPH:        15,     // and above this, strong
        STABILITY_RMS_FACTOR:   2,      // Guide Stability is about this × the usual total RMS
        STABILITY_POOR_FACTOR:  1.5,    // and this much more on a poor or gusty night
        SETTLE_TIME_S:          '3–5',
        TIMEOUT_S:              60,
        DITHER_IMAGING_PX:      12,     // a dither moves the image about this many imaging pixels
        DITHER_EVERY_SUB_MIN_S: 180,    // subs this long or longer dither every sub
        DITHER_SHORT_SUBS:      '2–4',  // shorter ones every this many subs
        RIG_SCALE_TOLERANCE:    0.05,   // a learned calibration is used for a guide scale within this fraction of its own
    },
    DEFAULT_GUIDE_SETTLE_TIME_S:    5,  // ASIAir settle time that Guide Stability must hold for

    // PHD2 guide log analysis thresholds (ELR.p1-2). RMS bands are calibrated
    // against the settled-frame RMS of the 19-log corpus (see
    // threshold-calibration.md §1): excellent < RMS_EXCELLENT, normal
    // RMS_EXCELLENT–RMS_ELEVATED, elevated RMS_ELEVATED–RMS_HIGH, high
    // RMS_HIGH–RMS_CRITICAL, critical >= RMS_CRITICAL. Settled RMS is the
    // headline metric these fire against; see Phd2LogParser._finalizeSession.
    PHD2_GUIDE_THRESHOLDS: {
        RMS_EXCELLENT:    0.95,  // arcsec — narrative calls it "excellent" below this
        RMS_ELEVATED:     1.30,  // arcsec — elevated_rms anomaly fires at/above this
        RMS_HIGH:         2.0,   // arcsec — high_rms anomaly fires at/above this
        RMS_CRITICAL:     4.0,   // arcsec — critical_rms anomaly fires at/above this
        PEAK_SPIKE:       20.0,  // arcsec — isolated peak-error spike
        SNR_LOW:          15.0,  // SNR units — guide star may be too faint
        SNR_JUMP_FACTOR:  2.0,   // ratio vs previous-session avg SNR (guide star reselected)
        SHORT_SESSION:    100,   // frames — likely an autofocus interruption
    },

    // The RMS bands above are the reference rig's, imaging at 0.96"/px with
    // a median settled RMS of 1.12". On another rig they scale with its
    // imaging pixel scale, and once GUIDE_RMS_LEARNED_MIN_NIGHTS nights on
    // known rigs are learned, with the user's own median in imaging pixels
    // (Issue #410, threshold-calibration.md §1)
    GUIDE_RMS_REFERENCE_PIXEL_SCALE: 0.96,  // arcsec/px
    GUIDE_RMS_REFERENCE_MEDIAN:      1.12,  // arcsec
    GUIDE_RMS_LEARNED_MIN_NIGHTS:    5,

    // A pixel scale in "/px is this × pixel size (µm) × binning ÷ focal
    // length (mm): arcseconds per radian over 1000, µm to mm. Works out a
    // guide log's scale when PHD2 doesn't state it (Issue #441)
    ARCSEC_PER_RADIAN_UM_PER_MM: 206.265,

    // D11's slow-AF flag is LOG_ANALYSIS.AF_DURATION_OUTLIER_FACTOR × the
    // reference median AF_DURATION_TYPICAL_S until this many nights on the
    // same telescope and sensor are learned, then × that rig's own median
    // (Issue #410, threshold-calibration.md §5)
    AF_DURATION_LEARNED_MIN_NIGHTS: 5,
    // Nights on a guide rig (the log's guide camera, focal length and
    // binning) before its calibration median is used (Issue #508)
    CALIBRATION_LEARNED_MIN_NIGHTS: 3,

    // ASIAir Autorun log analysis (ELR.p1-3). Safety-net bound for the
    // bounded settle-terminator scan (dither/AF/calibration) — real
    // terminators land within ~60-90s in the corpus; this is a ceiling
    // against a genuinely unparseable log, not a tuned value.
    ASIAIR_SETTLE_SCAN_TIMEOUT_S: 300,

    // The same kind of ceiling for a meridian flip's scan from its
    // [Meridian Flip|Begin] line to its end line: the wait, the flip and the
    // re-centre take minutes; this only stops a flip with no end line from
    // swallowing the rest of the log (Issue #319).
    ASIAIR_FLIP_SCAN_TIMEOUT_S: 3600,

    // Minimum number of clean samples (settled dithers, or un-interrupted
    // sub-to-sub gaps) required before a learned value is updated from a
    // given night's log. Below this, the stored value is left untouched
    // rather than updated from too little/noisy data.
    ASIAIR_MIN_CLEAN_SAMPLES: 5,

    // A gap between two subs this long or longer isn't download overhead
    // (an unlogged pause, a plan change), so it's left out of the sub gap
    // measurement.
    ASIAIR_SUB_GAP_MAX_S: 90,

    // A gap more than this many seconds above the night's median gap is an
    // unlogged pause, not download overhead, so it's left out too; one
    // such pause would otherwise pull the night's mean far up (issue #340)
    ASIAIR_SUB_GAP_OUTLIER_S: 2,

    // The learned sub gap and dither duration are each the average of this
    // many nights, the most recent by date (issue #295)
    ASIAIR_LEARNED_WINDOW_NIGHTS: 20,

    // Decimal places kept in each night's figures and the learned averages
    // (issue #295); whole seconds kept a 2 s sub gap from ever reaching 1 s
    ASIAIR_LEARNED_DECIMALS: 1,

    // Session analysis fusion/invariant thresholds (ELR.p3-2). All values
    // sourced from threshold-calibration.md §11's summary table — rig-
    // specific to the AM5 / AT115EDT / ASI120MM Mini corpus this was
    // calibrated against (9 months, 25 ASIAir logs, 19 PHD2 logs), per
    // design principle P8. Two one-off measured values from that table are
    // deliberately NOT included here: focus temperature coefficient
    // (-20.2 steps/°C) and the critical focus zone (±20 steps = +6%) — both
    // are single-night measurements to trend against, not configurable
    // bands, and don't belong alongside actual thresholds. Nor are the
    // table's values no code reads (dither settle typical/slow, the RA/Dec
    // ratio's upper bound, guide-star failures per night; Issue #452).
    //
    // Note: DEFAULT_SUB_GAP_S (5s, above) and DEFAULT_DITHER_DURATION_S
    // (25s, above) are pre-existing sequence-planner learned-value seeds,
    // a different purpose from the analysis thresholds below — they are
    // NOT reconciled with the corpus-measured sub-cycle-overhead (23s) or
    // dither-typical (21s) values here. Left untouched; whether those
    // seeds should be updated to match is a separate question from this
    // issue's scope.
    LOG_ANALYSIS: {
        // The guiding RMS bands are PHD2_GUIDE_THRESHOLDS' (Issue #439)

        // RA/Dec RMS ratio — median 1.38 across the corpus; a Dec-worse-
        // than-RA night (ratio < 1.0) is itself an anomaly worth flagging.
        RA_DEC_RATIO_NORMAL_MIN: 1.2,

        // Settle failure rate (fraction of dithers) — corpus baseline 1.5%.
        SETTLE_FAILURE_NORMAL_FRACTION: 0.02,
        SETTLE_FAILURE_ANOMALOUS_FRACTION: 0.05,

        // Sub-to-sub cadence overhead (seconds) — one night measured in
        // detail (2026-07-23): mean 22.8s, median 24s. Used by I1's
        // per-sub overhead budget.
        SUB_CYCLE_OVERHEAD_S: 23,

        // Autofocus (seconds / fraction)
        AF_DURATION_TYPICAL_S: 109,
        AF_FAILURE_ELEVATED_FRACTION: 0.10,
        AF_FAILURE_RATE_MIN_RUNS: 5,          // D11: AF runs needed before a failure rate is given (Issue #439)

        // PHD2 dropped-frame rate (fraction of frames) — corpus baseline
        // 1.18%.
        PHD2_DROP_RATE_ELEVATED_FRACTION: 0.005,
        PHD2_DROP_RATE_ANOMALOUS_FRACTION: 0.02,

        // Guide-star swap detector (D1, Phase 4) — coefficient of
        // variation of displacement; < this indicates a fixed/repeated
        // displacement (star swap) rather than a scattered mechanical
        // excursion. 0 false positives across 511 sessions in the corpus.
        STAR_SWAP_DISPLACEMENT_CV_MAX: 0.15,

        // Frame cadence irregularity (D7, Phase 4) — count of PHD2 frame
        // intervals exceeding 1.5x the guide exposure, per session.
        CADENCE_IRREGULARITY_ANOMALOUS_COUNT: 15,

        // I2 (wall-clock reconciliation): fraction of total wall clock the
        // unaccounted remainder may occupy before the invariant fails.
        // Not itself in threshold-calibration.md's table — no corpus
        // baseline exists for "acceptable" unaccounted time since the
        // phantom-gap bug this invariant guards against is already fixed;
        // 5% is a reasonable regression-protection ceiling, not a
        // calibrated corpus value like everything else in this block.
        WALL_CLOCK_UNACCOUNTED_FRACTION: 0.05,

        // I6 (PHD2 frame count × exposure ≈ session duration): fraction
        // tolerance on the reconciliation. Same caveat as above — a
        // reasonable ceiling, not a corpus-calibrated figure.
        FRAME_DURATION_TOLERANCE_FRACTION: 0.15,

        // Tier classification (design doc §4.3), resolved at ELR.p3-1 in
        // favor of relative-to-night-median (design doc §10 Q5 leaves this
        // explicitly open). Multipliers tuned to reproduce the design
        // doc's own worked example (2026-07-23: images 35-42 all reject).
        TIER_MARGINAL_MULTIPLIER: 1.2,
        TIER_REJECT_MULTIPLIER: 2.0,

        // Detector thresholds (session-detectors.js, Issue #338). Sources
        // are given where threshold-calibration.md has one; the rest are
        // first-pass values from the detector's own design.
        STAR_SWAP_MASS_FRACTION: 0.85,        // D1: frame star mass below this fraction of the session median (§9)
        STAR_SWAP_MIN_DISPLACEMENT_PX: 8,     // D1: ... with a displacement above this (§9)
        STAR_SWAP_MIN_FRAMES: 5,              // D1: fewer such frames than this is not a swap (§9)
        CLOUD_WINDOW_S: 300,                  // D2: window the guide-failure density is counted over
        CLOUD_MIN_FAILURES: 3,                // D2: guide failures in one window that flag it
        CLOUD_COOLING_SEARCH_MIN: 30,         // D2: look this far either side of a window for a cooling reversal (AF runs about hourly)
        CADENCE_IRREGULAR_FACTOR: 1.5,        // D7: a frame interval over this multiple of the session's median interval is irregular (§10, Issue #399)
        ORTHOGONALITY_OUTLIER_DEG: 3.5,       // D10: just outside the corpus range of -3.40° to 2.40°
        AF_DURATION_OUTLIER_FACTOR: 1.5,      // D11: an AF cycle over this multiple of the rig's learned median (else AF_DURATION_TYPICAL_S) is slow
        AF_STAR_SIZE_GROWTH_FACTOR: 1.3,      // D11: last third's mean achieved star size over the first third's by this factor
        STAR_NUMBER_DECLINE_FRACTION: 0.6,    // D12: last plate-solve star count below this fraction of the first
        FOCUS_DRIFT_MIN_POINTS: 5,            // D13: successful AF cycles needed to fit focus against temperature
        // D15: lock position within this many pixels of the sensor edge.
        // Corpus (511 sessions): min 17px, p5 54px, p10 64px, p25 92px,
        // median 155px; 100px sits between p5 and p10, near the 105px
        // where both D1 star-swap sessions locked.
        EDGE_DISTANCE_FLAG_PX: 100,

        // Combined Report notes (session-report-view.js, Issue #338). First-
        // pass values, not yet corpus-validated like the ones above.
        DITHER_BIAS_FRACTION: 0.5,            // net dither drift over this fraction of a random walk's expected distance is a bias
        SNR_DEEP_NIGHT_SUN_ALT_DEG: -25,      // guide SNR compared only with the Sun this low, well below -18° astronomical twilight
        SNR_ANOMALOUS_FRACTION: 0.75,         // deep-night guide SNR below this fraction of the deep-night median is flagged
        CAL_ORTHO_ELEVATED_DEG: 1.0,          // calibration orthogonality error above this is noted
        CAL_ORTHO_CHANGE_DEG: 0.5,            // ... as is a change between calibrations above this
        CAL_RATE_SWING_PCT: 15,               // calibration rate change between calibrations, percent, that is noted
        UNMATCHED_SAMPLE_COUNT: 5,            // unmatched log lines whose line numbers Data Quality lists

        // Behavior recommendations (session-recommendations.js, Issue #338):
        // a measured value further than this from the stored one suggests a change
        SUB_GAP_CHANGE_S: 1,
        DITHER_DURATION_CHANGE_S: 3,

        // Log parsers (Issue #338)
        PHD2_ERROR_CODE_WARNING_COUNT: 5,     // a PHD2 error code seen more often than this in a session is a warning, not info
        // Tracked within this of the wall clock reads "fully accounted for" (Issue #461)
        TRACKED_WALL_CLOCK_TOLERANCE_S: 30,
        ASIAIR_ABORTED_SUB_FRACTION: 0.9,     // a sub followed by the next start before this fraction of its exposure was cut short
        ASIAIR_DEFAULT_EXPOSURE_S: 300,       // exposure assumed for a line that doesn't state one
    },
};

/**
 * Constellation abbreviation to full name mapping
 */
const CONSTELLATIONS = {
    'AND': 'Andromeda',
    'ANT': 'Antlia',
    'APS': 'Apus',
    'AQR': 'Aquarius',
    'AQL': 'Aquila',
    'ARA': 'Ara',
    'ARI': 'Aries',
    'AUR': 'Auriga',
    'BOO': 'Bootes',
    'CAE': 'Caelum',
    'CAM': 'Camelopardalis',
    'CNC': 'Cancer',
    'CVN': 'Canes Venatici',
    'CMA': 'Canis Major',
    'CMI': 'Canis Minor',
    'CAP': 'Capricornus',
    'CAR': 'Carina',
    'CAS': 'Cassiopeia',
    'CEN': 'Centaurus',
    'CEP': 'Cepheus',
    'CET': 'Cetus',
    'CHA': 'Chamaeleon',
    'CIR': 'Circinus',
    'COL': 'Columba',
    'COM': 'Coma Berenices',
    'CRA': 'Corona Australis',
    'CRB': 'Corona Borealis',
    'CRV': 'Corvus',
    'CRT': 'Crater',
    'CRU': 'Crux',
    'CYG': 'Cygnus',
    'DEL': 'Delphinus',
    'DOR': 'Dorado',
    'DRA': 'Draco',
    'EQU': 'Equuleus',
    'ERI': 'Eridanus',
    'FOR': 'Fornax',
    'GEM': 'Gemini',
    'GRU': 'Grus',
    'HER': 'Hercules',
    'HOR': 'Horologium',
    'HYA': 'Hydra',
    'HYI': 'Hydrus',
    'IND': 'Indus',
    'LAC': 'Lacerta',
    'LEO': 'Leo',
    'LMI': 'Leo Minor',
    'LEP': 'Lepus',
    'LIB': 'Libra',
    'LUP': 'Lupus',
    'LYN': 'Lynx',
    'LYR': 'Lyra',
    'MEN': 'Mensa',
    'MIC': 'Microscopium',
    'MON': 'Monoceros',
    'MUS': 'Musca',
    'NOR': 'Norma',
    'OCT': 'Octans',
    'OPH': 'Ophiuchus',
    'ORI': 'Orion',
    'PAV': 'Pavo',
    'PEG': 'Pegasus',
    'PER': 'Perseus',
    'PHE': 'Phoenix',
    'PIC': 'Pictor',
    'PSC': 'Pisces',
    'PSA': 'Pisces Austrinus',
    'PUP': 'Puppis',
    'PYX': 'Pyxis',
    'RET': 'Reticulum',
    'SGE': 'Sagitta',
    'SGR': 'Sagittarius',
    'SCO': 'Scorpius',
    'SCL': 'Sculptor',
    'SCT': 'Scutum',
    'SER': 'Serpens',
    'SEX': 'Sextans',
    'TAU': 'Taurus',
    'TEL': 'Telescopium',
    'TRA': 'Triangulum Australe',
    'TRI': 'Triangulum',
    'TUC': 'Tucana',
    'UMA': 'Ursa Major',
    'UMI': 'Ursa Minor',
    'VEL': 'Vela',
    'VIR': 'Virgo',
    'VOL': 'Volans',
    'VUL': 'Vulpecula'
};

/**
 * Object type abbreviation to full name mapping
 */
const OBJECT_TYPES = {
    '1STAR': 'Single star',
    '2STAR': 'Double star',
    'ASTER': 'Asterism',
    'BRTNB': 'Emission nebula',
    // Issue #533: SAC's CL+NB, by the kind of nebula
    'CL+EN': 'Cluster with emission nebula',
    'CL+RN': 'Cluster with reflection nebula',
    'DRKNB': 'Dark nebula',
    'GALCL': 'Galaxy cluster',
    'GALXY': 'Galaxy',
    'GLOCL': 'Globular cluster',
    'GX+DN': 'Diffuse nebula in a galaxy',
    'GX+GC': 'Globular cluster in a galaxy',
    'G+C+N': 'Cluster with nebulosity in a galaxy',
    'LMCCN': 'Cluster with nebulosity in the LMC',
    'LMCDN': 'Diffuse nebula in the LMC',
    'LMCGC': 'Globular cluster in the LMC',
    'LMCOC': 'Open cluster in the LMC',
    'MPLAN': 'Minor planet',
    'MSTAR': 'Multiple stars',
    'NONEX': 'Nonexistent',
    'OPNCL': 'Open cluster',
    'OTHER': 'Unknown',
    'PLNNB': 'Planetary nebula',
    'PLNET': 'Planet',
    'QUASR': 'Quasar',
    'REFNB': 'Reflection nebula',
    'SMCCN': 'Cluster with nebulosity in the SMC',
    'SMCDN': 'Diffuse nebula in the SMC',
    'SMCGC': 'Globular cluster in the SMC',
    'SMCOC': 'Open cluster in the SMC',
    'SNREM': 'Supernova remnant'
};


/**
 * Lightweight debug logger (Issue #177).
 * Gated by APP_CONFIG.FEATURES.DEBUG_LOGGING — silent by default in production.
 * Startup milestones and warn/error calls are NOT routed through this; they
 * remain plain console.log/warn/error since they're useful in bug reports.
 */
const Log = {
    debug(...args) {
        if (APP_CONFIG.FEATURES.DEBUG_LOGGING) console.log(...args);
    }
};
