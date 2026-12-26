// src-tauri/src/db/schema.rs
// All CREATE TABLE statements. Each is idempotent (IF NOT EXISTS).
//
// A constant is frozen once a migration uses it: migrate_v1 is built from
// these texts, so editing one would change what v1 creates on a new install
// while upgraded databases keep the old shape, and a later ALTER TABLE could
// fail on one of them. A change is a new ADD_… constant and a new migration
// (Issue #350).

// ── Settings ──────────────────────────────────────────────────────────────────
// Single-row store keyed by id. The 'app-settings' row holds all app settings
// as a JSON blob. The 'target-version' row holds the target database version.

pub const CREATE_SETTINGS: &str = "
CREATE TABLE IF NOT EXISTS settings (
    id          TEXT PRIMARY KEY,
    data        TEXT NOT NULL
);";

// ── Locations ─────────────────────────────────────────────────────────────────
// horizon is a JSON array of {azimuth, elevation} points. timezone is the
// standard-time offset in hours; INTEGER affinity still stores a half-hour
// offset such as 5.5 exactly, as REAL. time_zone (added in v2) is the IANA
// name, NULL for locations saved before it existed.

pub const CREATE_LOCATIONS: &str = "
CREATE TABLE IF NOT EXISTS locations (
    name        TEXT PRIMARY KEY,
    latitude    REAL NOT NULL,
    longitude   REAL NOT NULL,
    elevation   REAL NOT NULL,
    timezone    INTEGER NOT NULL,
    bortle      INTEGER NOT NULL,
    horizon     TEXT NOT NULL
);";

pub const ADD_LOCATIONS_TIME_ZONE: &str = "
ALTER TABLE locations ADD COLUMN time_zone TEXT;";

// ── Equipment ─────────────────────────────────────────────────────────────────
// All equipment stores use name as PK. Names are immutable; update-in-place
// via INSERT OR REPLACE. Sessions store equipment names as snapshot strings,
// so no FK relationships are needed.

pub const CREATE_TELESCOPES: &str = "
CREATE TABLE IF NOT EXISTS telescopes (
    name            TEXT PRIMARY KEY,
    focal_length    REAL NOT NULL,
    aperture        REAL NOT NULL,
    multiplier      REAL NOT NULL
);";

pub const CREATE_SENSORS: &str = "
CREATE TABLE IF NOT EXISTS sensors (
    name            TEXT PRIMARY KEY,
    resolution_x    INTEGER NOT NULL,
    resolution_y    INTEGER NOT NULL,
    pixel_size_x    REAL NOT NULL,
    pixel_size_y    REAL NOT NULL
);";

pub const CREATE_FILTERS: &str = "
CREATE TABLE IF NOT EXISTS filters (
    name    TEXT PRIMARY KEY
);";

// ── Targets ───────────────────────────────────────────────────────────────────
// object is the primary designator (e.g. "M 42", "NGC 7000").
// best_month, peak_altitude, visibility_start, visibility_end are JSON objects
// keyed by location name, populated by the Best Months calculation.
// mag, subr, size_max, size_min stored as TEXT to match source CSV format.

pub const CREATE_TARGETS: &str = "
CREATE TABLE IF NOT EXISTS targets (
    object          TEXT PRIMARY KEY,
    catalogue       TEXT NOT NULL,
    type            TEXT NOT NULL,
    ra              REAL NOT NULL,
    dec             REAL NOT NULL,
    mag             TEXT,
    subr            TEXT,
    size_max        TEXT,
    size_min        TEXT,
    common          TEXT,
    other           TEXT,
    constellation   TEXT NOT NULL,
    best_month      TEXT,
    peak_altitude   TEXT,
    visibility_start TEXT,
    visibility_end  TEXT
);";

// The major axis's position angle, degrees north through east; NULL when
// the target database has none (Issue #467)
pub const ADD_TARGETS_POS_ANGLE: &str = "
ALTER TABLE targets ADD COLUMN pos_angle REAL;";

// The target's group of twins (the same object under several names), named
// after one member; NULL or empty when it has none (Issue #477). GROUP is an
// SQL keyword, hence the column's name.
pub const ADD_TARGETS_OBJECT_GROUP: &str = "
ALTER TABLE targets ADD COLUMN object_group TEXT;";

// What a filter passes, for PixInsight's SPCC and SPFC (Issue #504): its
// kind (none, broadband, narrowband, multiband), its bands as a JSON array
// of {line, wavelengthNm, fwhmNm}, the name of its curve in SPCC's filter
// database, and its maker and model. All NULL for a filter that has none.
pub const ADD_FILTERS_DETAILS: &str = "
ALTER TABLE filters ADD COLUMN kind TEXT;
ALTER TABLE filters ADD COLUMN bands TEXT;
ALTER TABLE filters ADD COLUMN spcc_curve TEXT;
ALTER TABLE filters ADD COLUMN maker TEXT;
ALTER TABLE filters ADD COLUMN model TEXT;";

// A sensor's FITS camera name (the INSTRUME its frames carry), its QE
// curve in SPCC's list, and its colour sensor's R, G and B curves in
// SPCC's filter list (Issue #504). NULL when not given.
pub const ADD_SENSORS_DETAILS: &str = "
ALTER TABLE sensors ADD COLUMN fits_camera_name TEXT;
ALTER TABLE sensors ADD COLUMN qe_curve TEXT;
ALTER TABLE sensors ADD COLUMN color_filter_curve_r TEXT;
ALTER TABLE sensors ADD COLUMN color_filter_curve_g TEXT;
ALTER TABLE sensors ADD COLUMN color_filter_curve_b TEXT;";

// Guide gear (Issue #506): a telescope's or sensor's role, 'guide' for a
// guide scope or guide camera, NULL for imaging; an imaging telescope's
// guide scope (its own name for an off-axis guider) and guide camera, by
// name. NULL when not given.
pub const ADD_TELESCOPES_GUIDE_GEAR: &str = "
ALTER TABLE telescopes ADD COLUMN role TEXT;
ALTER TABLE telescopes ADD COLUMN guide_scope TEXT;
ALTER TABLE telescopes ADD COLUMN guide_camera TEXT;";

pub const ADD_SENSORS_ROLE: &str = "
ALTER TABLE sensors ADD COLUMN role TEXT;";

pub const CREATE_TARGETS_IDX_CATALOGUE: &str = "
CREATE INDEX IF NOT EXISTS idx_targets_catalogue ON targets(catalogue);";

pub const CREATE_TARGETS_IDX_CONSTELLATION: &str = "
CREATE INDEX IF NOT EXISTS idx_targets_constellation ON targets(constellation);";

// ── Pinned Targets ────────────────────────────────────────────────────────────
// Stores a lightweight snapshot of target fields needed for display.
// Not a FK to targets — pinned targets persist independently.

pub const CREATE_PINNED_TARGETS: &str = "
CREATE TABLE IF NOT EXISTS pinned_targets (
    name    TEXT PRIMARY KEY,
    ra      REAL NOT NULL,
    dec     REAL NOT NULL,
    common  TEXT
);";

// ── Target Notes ──────────────────────────────────────────────────────────────
// The user's own notes, by the designation they were written for (#530). Not a
// FK to targets: a note outlives a target that leaves the database.

pub const CREATE_TARGET_NOTES: &str = "
CREATE TABLE IF NOT EXISTS target_notes (
    designation TEXT PRIMARY KEY,
    text        TEXT NOT NULL,
    changed     TEXT NOT NULL
);";

// ── To Do Targets ─────────────────────────────────────────────────────────────
// added_date is YYYYMMDD string, matching existing JS format.

pub const CREATE_TODO_TARGETS: &str = "
CREATE TABLE IF NOT EXISTS todo_targets (
    target_id   TEXT PRIMARY KEY,
    added_date  TEXT NOT NULL
);";

pub const CREATE_TODO_TARGETS_IDX_DATE: &str = "
CREATE INDEX IF NOT EXISTS idx_todo_added_date ON todo_targets(added_date);";

// ── Imaging Projects ──────────────────────────────────────────────────────────

pub const CREATE_IMAGING_PROJECTS: &str = "
CREATE TABLE IF NOT EXISTS imaging_projects (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    name            TEXT NOT NULL,
    status          TEXT NOT NULL DEFAULT 'Planning',
    notes           TEXT,
    published_link  TEXT,
    created         TEXT NOT NULL,
    modified        TEXT NOT NULL
);";

// Junction table: one row per target per project.
// designation references targets(object) but no FK enforced — targets may be
// updated independently of imaging log data.

pub const CREATE_PROJECT_TARGETS: &str = "
CREATE TABLE IF NOT EXISTS project_targets (
    project_id  INTEGER NOT NULL REFERENCES imaging_projects(id) ON DELETE CASCADE,
    designation TEXT NOT NULL,
    PRIMARY KEY (project_id, designation)
);";

pub const CREATE_PROJECT_TARGETS_IDX_DESIGNATION: &str = "
CREATE INDEX IF NOT EXISTS idx_project_targets_designation ON project_targets(designation);";

// ── Imaging Sessions ──────────────────────────────────────────────────────────
// Equipment fields (location, telescope, sensor, filter) are stored as snapshot
// strings — they record what was used, independent of equipment store records.
// target_designation and its index are unused: nothing ever wrote the column,
// and it stays only because migrations never drop (Issue #350).

pub const CREATE_IMAGING_SESSIONS: &str = "
CREATE TABLE IF NOT EXISTS imaging_sessions (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id          INTEGER NOT NULL REFERENCES imaging_projects(id) ON DELETE CASCADE,
    target_designation  TEXT,
    date                TEXT NOT NULL,
    location            TEXT,
    telescope           TEXT,
    sensor              TEXT,
    filter              TEXT,
    rotation            REAL,
    temp_setpoint       REAL,
    bin                 TEXT,
    gain                REAL,
    offset              REAL,
    moon_illumination   REAL,
    moon_set            TEXT,
    moon_rise           TEXT,
    angle_from_moon     REAL,
    clouds              TEXT,
    smoke               TEXT,
    seeing              TEXT,
    transparency        TEXT,
    sub_length          REAL NOT NULL,
    num_exposures       INTEGER NOT NULL,
    used_exposures      INTEGER,
    notes               TEXT,
    created             TEXT NOT NULL
);";

// When a session's subs were taken (Issue #538): HH:MM on the location's
// clock, as moon_set is. NULL when not given.
pub const ADD_IMAGING_SESSIONS_SUB_TIMES: &str = "
ALTER TABLE imaging_sessions ADD COLUMN first_sub_start TEXT;
ALTER TABLE imaging_sessions ADD COLUMN last_sub_end TEXT;";

pub const CREATE_IMAGING_SESSIONS_IDX_PROJECT: &str = "
CREATE INDEX IF NOT EXISTS idx_sessions_project_id ON imaging_sessions(project_id);";

pub const CREATE_IMAGING_SESSIONS_IDX_DESIGNATION: &str = "
CREATE INDEX IF NOT EXISTS idx_sessions_designation ON imaging_sessions(target_designation);";

pub const CREATE_IMAGING_SESSIONS_IDX_DATE: &str = "
CREATE INDEX IF NOT EXISTS idx_sessions_date ON imaging_sessions(date);";

// ── Imaging Programs ──────────────────────────────────────────────────────────
// Pattern-based programs use catalog_prefix + max_number; manual list programs
// use the program_targets junction table. The two modes are mutually exclusive:
// catalog_prefix/max_number are NULL for manual programs, program_targets rows
// are absent for pattern-based programs.

pub const CREATE_IMAGING_PROGRAMS: &str = "
CREATE TABLE IF NOT EXISTS imaging_programs (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    name            TEXT NOT NULL,
    status          TEXT NOT NULL DEFAULT 'Started',
    catalog_prefix  TEXT,
    max_number      INTEGER,
    created         TEXT NOT NULL
);";

pub const CREATE_PROGRAM_TARGETS: &str = "
CREATE TABLE IF NOT EXISTS program_targets (
    program_id  INTEGER NOT NULL REFERENCES imaging_programs(id) ON DELETE CASCADE,
    designation TEXT NOT NULL,
    PRIMARY KEY (program_id, designation)
);";

pub const CREATE_PROGRAM_TARGETS_IDX_DESIGNATION: &str = "
CREATE INDEX IF NOT EXISTS idx_program_targets_designation ON program_targets(designation);";

// ── Tutorial Progress ─────────────────────────────────────────────────────────
// Mirrors the IndexedDB tutorialProgress store exactly.
// data is a JSON blob holding progress state for each tutorial.

pub const CREATE_TUTORIAL_PROGRESS: &str = "
CREATE TABLE IF NOT EXISTS tutorial_progress (
    id      TEXT PRIMARY KEY,
    data    TEXT NOT NULL
);";

// ── DSS Cache ─────────────────────────────────────────────────────────────────
// Not migrated to SQLite. In Tauri, DSS images are cached to the filesystem
// under the app data directory.

// ----------------------------------------------------------------------
