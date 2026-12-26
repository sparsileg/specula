// src-tauri/src/commands/backup.rs
// Reads a zipped Astryx backup file and returns the JSON contents as a string:
// its first .json file, so a backup zipped again by hand still reads.
// Writes backup files, prunes old automatic backups, and restores the ticked
// stores from backup data.

use crate::commands::settings::{self, APP_SETTINGS_ID};
use crate::AstryxState;
use std::collections::BTreeSet;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_fs::FsExt;

/// Read the backup in the zip at `path`: only a file the restore dialog
/// picked, which the dialog adds to the fs scope (Issue #359).
#[tauri::command]
pub fn read_zip_backup(path: String, app: AppHandle) -> Result<String, String> {
    if !app.fs_scope().is_allowed(&path) {
        return Err(format!("Astryx only restores a backup you picked: {path}"));
    }
    read_zip(&path)
}

/// Write a backup zip to `path`. Written here rather than through the fs
/// plugin so any Backup Folder the user chooses works, not only folders
/// inside the plugin's scope. Only a .zip in the saved Backup Folder or
/// Downloads (auto-backup's default), or the file the save dialog returned
/// (Issue #359).
#[tauri::command]
pub fn write_backup_file(
    path: String,
    bytes: Vec<u8>,
    app: AppHandle,
    state: State<Arc<AstryxState>>,
) -> Result<(), String> {
    let stored = settings::sql::get(&*state.conn()?, APP_SETTINGS_ID)?;
    let mut folders: Vec<PathBuf> = stored
        .as_deref()
        .and_then(backup_folder)
        .into_iter()
        .collect();
    if let Ok(downloads) = app.path().download_dir() {
        folders.push(downloads);
    }
    let chosen = app.fs_scope().is_allowed(&path);
    if !may_write_backup(Path::new(&path), &folders, chosen) {
        return Err(format!(
            "Astryx only saves a backup as a .zip in the Backup Folder, Downloads or where you chose to save it: {path}"
        ));
    }
    std::fs::write(&path, bytes).map_err(|e| format!("Couldn't write {path}: {e}"))
}

/// The Backup Folder in the stored app settings, if one is set.
fn backup_folder(settings_json: &str) -> Option<PathBuf> {
    let settings: serde_json::Value = serde_json::from_str(settings_json).ok()?;
    settings["backupFolder"]
        .as_str()
        .filter(|folder| !folder.is_empty())
        .map(PathBuf::from)
}

/// Whether a backup may be written at `path`: a .zip directly inside one of
/// `folders`, or anywhere the save dialog returned (`chosen`). Folders are
/// compared after resolving `..` and links, so neither leads elsewhere
/// (Issue #359).
fn may_write_backup(path: &Path, folders: &[PathBuf], chosen: bool) -> bool {
    let is_zip = path
        .extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case("zip"));
    if !is_zip {
        return false;
    }
    if chosen {
        return true;
    }
    let Some(parent) = path.parent().and_then(|p| p.canonicalize().ok()) else {
        return false;
    };
    folders
        .iter()
        .filter_map(|folder| folder.canonicalize().ok())
        .any(|folder| folder == parent)
}

/// Delete automatic backups beyond the retention rule (Issue #365), in the
/// folder automatic backups go to: the stored Backup Folder, or Downloads.
/// The page names no folder. `this_month` is the local YYYYMM. Returns the
/// names deleted; a file that can't be deleted is skipped.
#[tauri::command]
pub fn prune_backups(
    this_month: String,
    keep_last: u32,
    keep_months: u32,
    app: AppHandle,
    state: State<Arc<AstryxState>>,
) -> Result<Vec<String>, String> {
    let this_month =
        yyyymm_index(&this_month).ok_or_else(|| format!("Not a YYYYMM month: {this_month}"))?;
    let stored = settings::sql::get(&*state.conn()?, APP_SETTINGS_ID)?;
    let folder = match stored.as_deref().and_then(backup_folder) {
        Some(folder) => folder,
        None => app.path().download_dir().map_err(|e| e.to_string())?,
    };
    let names: Vec<String> = std::fs::read_dir(&folder)
        .map_err(|e| format!("Couldn't read {}: {e}", folder.display()))?
        .filter_map(|entry| entry.ok())
        .filter(|entry| entry.file_type().is_ok_and(|t| t.is_file()))
        .filter_map(|entry| entry.file_name().into_string().ok())
        .collect();
    Ok(prune_plan(&names, this_month, keep_last, keep_months)
        .into_iter()
        .filter(|name| std::fs::remove_file(folder.join(name)).is_ok())
        .collect())
}

/// A YYYYMM month as a count of months, so months subtract across years.
fn yyyymm_index(yyyymm: &str) -> Option<i64> {
    if yyyymm.len() != 6 || !yyyymm.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    let year: i64 = yyyymm[..4].parse().ok()?;
    let month: i64 = yyyymm[4..].parse().ok()?;
    (1..=12).contains(&month).then_some(year * 12 + month - 1)
}

/// The DTG (YYYYMMDD-HHMMSS, local time) of an automatic backup's name:
/// exactly `Astryx-v{version}-{letter}{schema}-userdata-auto-{DTG}.zip`.
/// Anything else (a manual backup, a renamed file, a backup from before
/// the marker, another app's file) is not one (Issue #365).
fn auto_backup_dtg(name: &str) -> Option<&str> {
    let rest = name.strip_prefix("Astryx-v")?.strip_suffix(".zip")?;
    let (head, dtg) = rest.split_once("-userdata-auto-")?;
    let (version, database) = head.rsplit_once('-')?;
    let version_ok = version.starts_with(|c: char| c.is_ascii_digit())
        && version.chars().all(|c| c.is_ascii_digit() || c == '.');
    let mut db = database.chars();
    let database_ok = db.next().is_some_and(|c| c.is_ascii_lowercase())
        && !db.as_str().is_empty()
        && db.as_str().chars().all(|c| c.is_ascii_digit());
    let dtg_ok = dtg.len() == 15
        && dtg.as_bytes()[8] == b'-'
        && dtg[..8]
            .bytes()
            .chain(dtg[9..].bytes())
            .all(|b| b.is_ascii_digit())
        && yyyymm_index(&dtg[..6]).is_some();
    (version_ok && database_ok && dtg_ok).then_some(dtg)
}

/// Which of `names` to delete: every automatic backup except the newest
/// `keep_last`, and the newest of each of the last `keep_months` months
/// up to `this_month` (a month count, see `yyyymm_index`). Kansha's rule
/// (`kansha-core` `backup/retention.rs`). Pure; `prune_backups` applies it.
fn prune_plan(names: &[String], this_month: i64, keep_last: u32, keep_months: u32) -> Vec<String> {
    let mut auto: Vec<(&str, &String)> = names
        .iter()
        .filter_map(|name| auto_backup_dtg(name).map(|dtg| (dtg, name)))
        .collect();
    // Newest first; the name breaks a tie, so the plan is the same every time
    auto.sort_by(|a, b| b.cmp(a));

    // The newest is always kept: it is the backup just made
    let keep_last = usize::try_from(keep_last.max(1)).unwrap_or(usize::MAX);
    let mut keep: BTreeSet<&String> = auto.iter().take(keep_last).map(|(_, name)| *name).collect();
    let first_month = this_month - i64::from(keep_months) + 1;
    let mut months_seen = BTreeSet::new();
    for (dtg, name) in &auto {
        let Some(month) = yyyymm_index(&dtg[..6]) else {
            continue;
        };
        if (first_month..=this_month).contains(&month) && months_seen.insert(month) {
            keep.insert(name);
        }
    }
    auto.iter()
        .filter(|(_, name)| !keep.contains(name))
        .map(|(_, name)| (*name).clone())
        .collect()
}

/// Replace the restored stores in one transaction, so a restore that fails
/// leaves every store as it was (Issue #299).
#[tauri::command]
pub fn restore_stores(restore: sql::Restore, state: State<Arc<AstryxState>>) -> Result<(), String> {
    sql::restore_stores(&mut *state.conn()?, &restore)
}

/// Return the contents of the backup in the zip at `path`.
fn read_zip(path: &str) -> Result<String, String> {
    let file = std::fs::File::open(path).map_err(|e| format!("Failed to open file: {}", e))?;

    let mut archive =
        zip::ZipArchive::new(file).map_err(|e| format!("Failed to read ZIP: {}", e))?;

    // A name that can't be read isn't the backup's
    let names: Vec<String> = (0..archive.len())
        .filter_map(|i| Some(archive.name_for_index(i)?.ok()?.into_owned()))
        .collect();
    let name = backup_entry_name(names.iter().map(String::as_str))
        .ok_or("this zip holds no backup (.json) file.")?;
    let mut zip_file = archive
        .by_name(name)
        .map_err(|e| format!("Failed to read ZIP entry: {}", e))?;

    let mut contents = String::new();
    zip_file
        .read_to_string(&mut contents)
        .map_err(|e| format!("Failed to read ZIP contents: {}", e))?;

    Ok(contents)
}

/// The backup in a zip: its first .json file, skipping folders and what
/// macOS adds when it zips a folder (__MACOSX/, ._ copies) (Issue #354).
/// The web's BackupManagerWeb.backupEntryName does the same.
fn backup_entry_name<'a>(mut names: impl Iterator<Item = &'a str>) -> Option<&'a str> {
    names.find(|name| {
        let base = name.rsplit('/').next().unwrap_or(name);
        base.to_lowercase().ends_with(".json")
            && !base.starts_with("._")
            && !name.starts_with("__MACOSX/")
    })
}

// ── Database ──────────────────────────────────────────────────────────────────

pub(crate) mod sql {
    use crate::commands::imaging_programs::sql::insert_program_targets;
    use crate::commands::imaging_projects::sql::insert_project_targets;
    use crate::commands::settings::{APP_SETTINGS_ID, TARGET_META_ID, TARGET_VERSION_ID};
    use crate::commands::{
        filters, locations, pinned_targets, sensors, settings, target_notes, targets, telescopes,
        todo_targets, tutorial_progress,
    };
    use rusqlite::Connection;
    use serde_json::Value;

    /// The stores a restore replaces. A store left out is untouched.
    #[derive(serde::Deserialize, Default)]
    #[serde(rename_all = "camelCase", default)]
    pub struct Restore {
        /// The app-settings data as JSON text. Other settings rows, such as
        /// the target version, are kept.
        pub settings: Option<String>,
        pub target_version: Option<String>,
        /// The catalogue table and renames that come with a new target
        /// database, as JSON text, written with its targets (#477)
        pub target_meta: Option<String>,
        pub locations: Option<Vec<Value>>,
        pub telescopes: Option<Vec<Value>>,
        pub sensors: Option<Vec<Value>>,
        pub filters: Option<Vec<Value>>,
        pub pinned_targets: Option<Vec<Value>>,
        pub to_do_targets: Option<Vec<Value>>,
        /// The user's own notes (#530); a backup from before them has none
        pub target_notes: Option<Vec<Value>>,
        pub targets: Option<Vec<Value>>,
        /// Projects and sessions are restored together, keeping their IDs so
        /// sessions still point at their projects
        pub imaging_projects: Option<Vec<Value>>,
        pub imaging_sessions: Option<Vec<Value>>,
        pub imaging_programs: Option<Vec<Value>>,
        /// The one tutorial bookmark; it replaces every progress record (#503)
        pub tutorial_bookmark: Option<Value>,
    }

    pub fn restore_stores(conn: &mut Connection, restore: &Restore) -> Result<(), String> {
        let tx = conn.transaction().map_err(|e| e.to_string())?;

        if let Some(data) = &restore.settings {
            settings::sql::set(&tx, APP_SETTINGS_ID, data)?;
        }
        if let Some(version) = &restore.target_version {
            settings::sql::set(&tx, TARGET_VERSION_ID, version)?;
        }
        if let Some(data) = &restore.target_meta {
            settings::sql::set(&tx, TARGET_META_ID, data)?;
        }
        if let Some(records) = &restore.locations {
            replace(
                &tx,
                "Locations",
                &["locations"],
                records,
                locations::sql::save_location,
            )?;
        }
        if let Some(records) = &restore.telescopes {
            replace(
                &tx,
                "Telescopes",
                &["telescopes"],
                records,
                telescopes::sql::save_telescope,
            )?;
        }
        if let Some(records) = &restore.sensors {
            replace(
                &tx,
                "Sensors",
                &["sensors"],
                records,
                sensors::sql::save_sensor,
            )?;
        }
        if let Some(records) = &restore.filters {
            replace(
                &tx,
                "Filters",
                &["filters"],
                records,
                filters::sql::save_filter,
            )?;
        }
        if let Some(records) = &restore.pinned_targets {
            replace(
                &tx,
                "Pinned Targets",
                &["pinned_targets"],
                records,
                pinned_targets::sql::save_pinned_target,
            )?;
        }
        if let Some(records) = &restore.to_do_targets {
            replace(
                &tx,
                "To Do List",
                &["todo_targets"],
                records,
                todo_targets::sql::save_todo_target,
            )?;
        }
        if let Some(records) = &restore.target_notes {
            replace(
                &tx,
                "Target Notes",
                &["target_notes"],
                records,
                target_notes::sql::save_target_note,
            )?;
        }
        if let Some(records) = &restore.targets {
            replace(
                &tx,
                "Target Database",
                &["targets"],
                records,
                targets::sql::upsert_target,
            )?;
        }
        if let Some(projects) = &restore.imaging_projects {
            // Cleared in reverse FK order, then inserted with explicit IDs
            replace(
                &tx,
                "Imaging Projects",
                &["imaging_sessions", "project_targets", "imaging_projects"],
                projects,
                insert_project,
            )?;
            let sessions = restore.imaging_sessions.as_deref().unwrap_or_default();
            replace(&tx, "Imaging Sessions", &[], sessions, insert_session)?;
        }
        if let Some(programs) = &restore.imaging_programs {
            replace(
                &tx,
                "Imaging Programs",
                &["program_targets", "imaging_programs"],
                programs,
                insert_program,
            )?;
        }

        if let Some(bookmark) = &restore.tutorial_bookmark {
            replace(
                &tx,
                "Tutorial Bookmark",
                &["tutorial_progress"],
                std::slice::from_ref(bookmark),
                |conn, record| {
                    let id = record["id"].as_str().ok_or("missing id")?;
                    tutorial_progress::sql::save_tutorial_progress(conn, id, &record.to_string())
                },
            )?;
        }

        // No sqlite_sequence update needed: inserting an explicit id above the
        // current sequence raises it automatically. sqlite_sequence has no
        // unique key, so INSERT OR REPLACE there added a duplicate row per
        // table on every restore.

        tx.commit().map_err(|e| e.to_string())?;
        if restore.targets.is_some() {
            // As after a target database load: keep the WAL file small
            conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);")
                .map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    /// Empty `tables`, then save each record. Errors name the store and the
    /// record, e.g. "Locations record 3: missing name".
    fn replace(
        conn: &Connection,
        store: &str,
        tables: &[&str],
        records: &[Value],
        save: impl Fn(&Connection, &Value) -> Result<(), String>,
    ) -> Result<(), String> {
        for table in tables {
            conn.execute(&format!("DELETE FROM {table}"), [])
                .map_err(|e| e.to_string())?;
        }
        for (i, record) in records.iter().enumerate() {
            save(conn, record).map_err(|e| format!("{store} record {}: {e}", i + 1))?;
        }
        Ok(())
    }

    fn insert_project(conn: &Connection, project: &Value) -> Result<(), String> {
        let id = project["id"].as_i64().ok_or("missing id")?;
        conn.execute(
            "INSERT INTO imaging_projects (id, name, status, notes, published_link, created, modified)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            rusqlite::params![
                id,
                project["name"].as_str().ok_or("missing name")?,
                project["status"].as_str().unwrap_or("Planning"),
                project["notes"].as_str().unwrap_or(""),
                project["publishedLink"].as_str(),
                project["created"].as_str().ok_or("missing created")?,
                project["modified"].as_str().ok_or("missing modified")?,
            ],
        ).map_err(|e| e.to_string())?;
        insert_project_targets(conn, id, project)
    }

    fn insert_session(conn: &Connection, session: &Value) -> Result<(), String> {
        conn.execute(
            "INSERT INTO imaging_sessions
                 (id, project_id, date, location, telescope, sensor, filter,
                  rotation, temp_setpoint, bin, gain, offset, moon_illumination,
                  moon_set, moon_rise, angle_from_moon, clouds, smoke, seeing, transparency,
                  sub_length, num_exposures, used_exposures, notes, created,
                  first_sub_start, last_sub_end)
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?20,?21,?22,?23,?24,?25,?26,?27)",
            rusqlite::params![
                session["id"].as_i64().ok_or("missing id")?,
                session["projectId"].as_i64().ok_or("missing projectId")?,
                session["date"].as_str().ok_or("missing date")?,
                session["location"].as_str(),
                session["telescope"].as_str(),
                session["sensor"].as_str(),
                session["filter"].as_str(),
                session["rotation"].as_f64(),
                session["tempSetpoint"].as_f64(),
                session["bin"].as_str(),
                session["gain"].as_f64(),
                session["offset"].as_f64(),
                session["moonIllumination"].as_f64(),
                session["moonSet"].as_str(),
                session["moonRise"].as_str(),
                session["angleFromMoon"].as_f64(),
                session["clouds"].as_str(),
                session["smoke"].as_str(),
                session["seeing"].as_str(),
                session["transparency"].as_str(),
                session["subLength"].as_f64().ok_or("missing subLength")?,
                session["numExposures"].as_i64().ok_or("missing numExposures")?,
                session["usedExposures"].as_i64(),
                session["notes"].as_str().unwrap_or(""),
                session["created"].as_str().ok_or("missing created")?,
                session["firstSubStart"].as_str(),
                session["lastSubEnd"].as_str(),
            ],
        )
        .map(|_| ())
        .map_err(|e| e.to_string())
    }

    fn insert_program(conn: &Connection, program: &Value) -> Result<(), String> {
        let id = program["id"].as_i64().ok_or("missing id")?;
        conn.execute(
            "INSERT INTO imaging_programs (id, name, status, catalog_prefix, max_number, created)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            rusqlite::params![
                id,
                program["name"].as_str().ok_or("missing name")?,
                program["status"].as_str().unwrap_or("Started"),
                program["catalogPrefix"].as_str(),
                program["maxNumber"].as_i64(),
                program["created"].as_str().ok_or("missing created")?,
            ],
        )
        .map_err(|e| e.to_string())?;
        insert_program_targets(conn, id, program)
    }
}

#[cfg(test)]
mod prune_tests {
    use super::{auto_backup_dtg, prune_plan, yyyymm_index};

    fn auto(dtg: &str) -> String {
        format!("Astryx-v1.103.0-s2-userdata-auto-{dtg}.zip")
    }

    fn month(yyyymm: &str) -> i64 {
        yyyymm_index(yyyymm).unwrap()
    }

    #[test]
    fn only_an_exact_automatic_backup_name_is_one() {
        assert_eq!(
            auto_backup_dtg(&auto("20261202-134501")),
            Some("20261202-134501")
        );
        assert!(auto_backup_dtg("Astryx-v1.103.0-d8-userdata-auto-20261202-134501.zip").is_some());
        for name in [
            "Astryx-v1.103.0-s2-userdata-20261202-134501.zip", // manual, or before the marker
            "Astryx-v1.103.0-s2-partial-userdata-20261202-134501.zip",
            "Astryx-v1.103.0-s2-userdata-auto-20261202-134501 (1).zip", // renamed
            "Astryx-v1.103.0-s2-userdata-auto-20261202-134501.json",
            "Astryx-v1.103.0-s2-userdata-auto-20261302-134501.zip", // month 13
            "Astryx-v1.103.0-s2-userdata-auto-2026120-1345011.zip",
            "Astryx-vX-s2-userdata-auto-20261202-134501.zip",
            "Astryx-v1.103.0-S2-userdata-auto-20261202-134501.zip",
            "Astryx-v1.103.0-s-userdata-auto-20261202-134501.zip",
            "Other-v1.103.0-s2-userdata-auto-20261202-134501.zip",
            "notes.txt",
        ] {
            assert_eq!(auto_backup_dtg(name), None, "{name}");
        }
    }

    #[test]
    fn keeps_the_newest_and_one_per_month() {
        let names = vec![
            auto("20261202-100000"),
            auto("20261201-100000"),
            auto("20261130-100000"), // beyond keep_last 2, newest of November
            auto("20261129-100000"),
            auto("20261015-100000"), // newest of October
            auto("20260930-100000"), // newest of September, 4th month back
        ];
        assert_eq!(
            prune_plan(&names, month("202612"), 2, 3),
            vec![auto("20261129-100000"), auto("20260930-100000")]
        );
        // With 4 months, September is kept too
        assert_eq!(
            prune_plan(&names, month("202612"), 2, 4),
            vec![auto("20261129-100000")]
        );
    }

    #[test]
    fn months_zero_keeps_only_the_newest() {
        let names = vec![
            auto("20261202-100000"),
            auto("20261201-100000"),
            auto("20261101-100000"),
        ];
        assert_eq!(
            prune_plan(&names, month("202612"), 1, 0),
            vec![auto("20261201-100000"), auto("20261101-100000")]
        );
    }

    #[test]
    fn the_newest_survives_a_keep_last_of_zero() {
        let names = vec![auto("20261202-100000"), auto("20261201-100000")];
        assert_eq!(
            prune_plan(&names, month("202612"), 0, 0),
            vec![auto("20261201-100000")]
        );
    }

    #[test]
    fn months_count_back_across_a_year() {
        let names = vec![
            auto("20270105-100000"),
            auto("20261220-100000"),
            auto("20261120-100000"),
        ];
        assert_eq!(
            prune_plan(&names, month("202701"), 1, 2),
            vec![auto("20261120-100000")]
        );
    }

    #[test]
    fn manual_unmarked_and_other_files_are_untouched() {
        let names = vec![
            auto("20261202-100000"),
            "Astryx-v1.102.4-s2-userdata-20200101-100000.zip".to_owned(),
            "Astryx-v1.103.0-s2-userdata-auto-20200101-100000-copy.zip".to_owned(),
            "My Astryx backup.zip".to_owned(),
            "kansha-backup-2020-01-01.zip".to_owned(),
            "notes.txt".to_owned(),
        ];
        assert!(prune_plan(&names, month("202612"), 1, 0).is_empty());
    }
}

#[cfg(test)]
mod file_tests {
    use super::{backup_folder, may_write_backup};
    use std::path::{Path, PathBuf};

    /// A Backup Folder and a folder beside it, under the system temp folder
    fn folders(test: &str) -> (PathBuf, PathBuf) {
        let root = std::env::temp_dir().join(format!("astryx-{test}-{}", std::process::id()));
        let backups = root.join("Backups");
        let other = root.join("Other");
        std::fs::create_dir_all(&backups).unwrap();
        std::fs::create_dir_all(&other).unwrap();
        (backups, other)
    }

    #[test]
    fn a_backup_goes_only_in_a_chosen_folder_as_a_zip() {
        let (backups, other) = folders("write");
        let allowed = [backups.clone()];
        assert!(may_write_backup(
            &backups.join("Astryx.zip"),
            &allowed,
            false
        ));
        assert!(may_write_backup(
            &backups.join("Astryx.ZIP"),
            &allowed,
            false
        ));
        // Not a zip, even in the Backup Folder or where the dialog chose
        assert!(!may_write_backup(&backups.join(".bashrc"), &allowed, false));
        assert!(!may_write_backup(
            &backups.join("Astryx.zip.sh"),
            &allowed,
            true
        ));
        // Outside it, or leading out of it
        assert!(!may_write_backup(
            &other.join("Astryx.zip"),
            &allowed,
            false
        ));
        assert!(!may_write_backup(
            &backups.join("../Other/Astryx.zip"),
            &allowed,
            false
        ));
        assert!(!may_write_backup(
            &backups.join("sub/Astryx.zip"),
            &allowed,
            false
        ));
        assert!(!may_write_backup(Path::new("Astryx.zip"), &[], false));
        // Where the save dialog chose
        assert!(may_write_backup(&other.join("Astryx.zip"), &allowed, true));
        // A Backup Folder written with .. still matches
        assert!(may_write_backup(
            &backups.join("Astryx.zip"),
            &[other.join("../Backups")],
            false
        ));
        std::fs::remove_dir_all(backups.parent().unwrap()).unwrap();
    }

    #[test]
    fn the_backup_folder_comes_from_the_stored_settings() {
        assert_eq!(
            backup_folder(r#"{"theme":"dark","backupFolder":"/home/me/Backups"}"#),
            Some(PathBuf::from("/home/me/Backups"))
        );
        assert_eq!(backup_folder(r#"{"backupFolder":""}"#), None);
        assert_eq!(backup_folder(r#"{"theme":"dark"}"#), None);
        assert_eq!(backup_folder("not json"), None);
    }
}

#[cfg(test)]
mod tests {
    use super::backup_entry_name;

    #[test]
    fn the_backup_is_the_first_json_file_in_the_zip() {
        let hand_zipped = [
            "__MACOSX/",
            "__MACOSX/backups/._Astryx-userdata.json",
            "backups/",
            "backups/._Astryx-userdata.json",
            "backups/notes.txt",
            "backups/Astryx-userdata.JSON",
            "backups/second.json",
        ];
        assert_eq!(
            backup_entry_name(hand_zipped.into_iter()),
            Some("backups/Astryx-userdata.JSON")
        );
        assert_eq!(
            backup_entry_name(["Astryx-v1-s2-userdata.json"].into_iter()),
            Some("Astryx-v1-s2-userdata.json")
        );
        assert_eq!(backup_entry_name(["readme.txt", "data/"].into_iter()), None);
    }

    use super::*;
    use crate::commands::imaging_programs::sql::{create_program, get_all_programs};
    use crate::commands::imaging_projects::sql::{
        create_project, delete_project, get_all_projects,
    };
    use crate::commands::imaging_sessions::sql::{create_session, query_sessions};
    use crate::commands::locations::sql::{get_all_locations, save_location};
    use crate::commands::settings::sql as settings;
    use crate::commands::settings::{APP_SETTINGS_ID, TARGET_META_ID, TARGET_VERSION_ID};
    use crate::commands::telescopes::sql::{get_all_telescopes, save_telescope};
    use crate::db::test_conn;
    use rusqlite::Connection;
    use serde_json::json;
    use std::io::Write;

    type ImagingLog = (
        Vec<serde_json::Value>,
        Vec<serde_json::Value>,
        Vec<serde_json::Value>,
    );

    fn export(conn: &Connection) -> ImagingLog {
        (
            get_all_projects(conn).unwrap(),
            query_sessions(conn).unwrap(),
            get_all_programs(conn).unwrap(),
        )
    }

    fn restore(conn: &mut Connection, log: &ImagingLog) -> Result<(), String> {
        sql::restore_stores(conn, &imaging(log))
    }

    fn imaging(log: &ImagingLog) -> sql::Restore {
        sql::Restore {
            imaging_projects: Some(log.0.clone()),
            imaging_sessions: Some(log.1.clone()),
            imaging_programs: Some(log.2.clone()),
            ..Default::default()
        }
    }

    fn location(name: &str) -> serde_json::Value {
        json!({
            "name": name, "latitude": 39.3, "longitude": -78.2, "elevation": 233.0,
            "timezone": -5.0, "timeZone": "America/New_York", "bortle": 4, "horizon": [],
        })
    }

    fn telescope(name: &str) -> serde_json::Value {
        json!({ "name": name, "focalLength": 250.0, "aperture": 51.0, "multiplier": 1.0 })
    }

    /// An imaging log with a gap in its project IDs, as left by a deletion.
    fn populated() -> Connection {
        let mut conn = test_conn();
        let mut project_ids = Vec::new();
        for (name, modified) in [
            ("Orion", "2026-09-01"),
            ("Deleted", "2026-09-02"),
            ("Veil", "2026-09-03"),
        ] {
            let project = json!({
                "name": name, "status": "Imaging", "notes": "", "publishedLink": null,
                "created": modified, "modified": modified, "targetDesignations": [format!("{} target", name)],
            });
            project_ids.push(
                create_project(&mut conn, &project).unwrap()["id"]
                    .as_i64()
                    .unwrap(),
            );
        }
        for (project_id, date) in [
            (project_ids[0], "2026-09-01"),
            (project_ids[2], "2026-09-04"),
        ] {
            create_session(&conn, &json!({
                "projectId": project_id, "date": date,
                "location": "Home", "telescope": null, "sensor": null, "filter": null,
                "rotation": 0.0, "tempSetpoint": null, "bin": "1x1", "gain": 0.0, "offset": null,
                "moonIllumination": 0.0, "moonSet": null, "moonRise": null, "angleFromMoon": 0.0,
                "clouds": null, "smoke": null, "seeing": null, "transparency": null,
                "subLength": 300.0, "numExposures": 10, "usedExposures": 0, "notes": "", "created": date,
                "firstSubStart": "21:30", "lastSubEnd": "22:24",
            })).unwrap();
        }
        delete_project(&conn, project_ids[1]).unwrap();
        create_program(&mut conn, &json!({ "name": "Messier", "status": "Started", "catalogPrefix": "M", "maxNumber": 110, "created": "2026-01-01" })).unwrap();
        create_program(&mut conn, &json!({ "name": "Favourites", "status": "Started", "created": "2026-02-01", "targetDesignations": ["NGC 7000"] })).unwrap();
        conn
    }

    #[test]
    fn restore_reproduces_the_exported_log_exactly() {
        let source = populated();
        let backup = export(&source);
        let mut fresh = test_conn();
        restore(&mut fresh, &backup).unwrap();
        assert_eq!(export(&fresh), backup);
    }

    #[test]
    fn restore_replaces_existing_data() {
        let backup = export(&populated());
        let mut target = test_conn();
        create_project(
            &mut target,
            &json!({ "name": "Stale", "created": "2020-01-01", "modified": "2020-01-01" }),
        )
        .unwrap();
        restore(&mut target, &backup).unwrap();
        assert_eq!(export(&target), backup);
    }

    #[test]
    fn new_records_after_restore_get_fresh_ids() {
        let backup = export(&populated());
        let mut fresh = test_conn();
        restore(&mut fresh, &backup).unwrap();
        let max_id = backup
            .0
            .iter()
            .map(|p| p["id"].as_i64().unwrap())
            .max()
            .unwrap();
        let new = create_project(
            &mut fresh,
            &json!({ "name": "New", "created": "2026-10-01", "modified": "2026-10-01" }),
        )
        .unwrap();
        assert!(new["id"].as_i64().unwrap() > max_id);
    }

    #[test]
    fn restoring_twice_leaves_one_sequence_row_per_table() {
        let backup = export(&populated());
        let mut fresh = test_conn();
        restore(&mut fresh, &backup).unwrap();
        restore(&mut fresh, &backup).unwrap();
        let mut stmt = fresh
            .prepare("SELECT name, COUNT(*) FROM sqlite_sequence GROUP BY name")
            .unwrap();
        let counts: Vec<(String, i64)> = stmt
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
            .unwrap()
            .map(|r| r.unwrap())
            .collect();
        for (table, count) in counts {
            assert_eq!(count, 1, "sqlite_sequence has {} rows for {}", count, table);
        }
    }

    #[test]
    fn a_bad_record_leaves_existing_data_untouched() {
        let mut conn = populated();
        let before = export(&conn);
        let mut broken = before.clone();
        broken.1[0].as_object_mut().unwrap().remove("date");
        assert_eq!(
            restore(&mut conn, &broken).unwrap_err(),
            "Imaging Sessions record 1: missing date"
        );
        assert_eq!(export(&conn), before);
    }

    #[test]
    fn restore_without_programs_keeps_existing_programs() {
        let backup = export(&populated());
        let mut target = test_conn();
        create_program(&mut target, &json!({ "name": "Caldwell", "status": "Started", "catalogPrefix": "C", "maxNumber": 109, "created": "2025-01-01" })).unwrap();
        let programs_before = get_all_programs(&target).unwrap();
        let restore = sql::Restore {
            imaging_programs: None,
            ..imaging(&backup)
        };
        sql::restore_stores(&mut target, &restore).unwrap();
        let (projects, sessions, programs) = export(&target);
        assert_eq!((projects, sessions), (backup.0, backup.1));
        assert_eq!(programs, programs_before);
    }

    #[test]
    fn programs_only_restore_leaves_projects_and_sessions_untouched() {
        let backup = export(&populated());
        let mut target = test_conn();
        create_project(
            &mut target,
            &json!({ "name": "Kept", "created": "2020-01-01", "modified": "2020-01-01" }),
        )
        .unwrap();
        create_program(&mut target, &json!({ "name": "Stale", "status": "Started", "created": "2020-01-01", "targetDesignations": ["M 1"] })).unwrap();
        let projects_before = get_all_projects(&target).unwrap();
        let sessions_before = query_sessions(&target).unwrap();
        let restore = sql::Restore {
            imaging_programs: Some(backup.2.clone()),
            ..Default::default()
        };
        sql::restore_stores(&mut target, &restore).unwrap();
        assert_eq!(
            export(&target),
            (projects_before, sessions_before, backup.2)
        );
    }

    #[test]
    fn a_bad_program_leaves_existing_programs_untouched() {
        let mut conn = populated();
        let before = export(&conn);
        let mut programs = before.2.clone();
        programs[0].as_object_mut().unwrap().remove("created");
        let restore = sql::Restore {
            imaging_programs: Some(programs),
            ..Default::default()
        };
        assert_eq!(
            sql::restore_stores(&mut conn, &restore).unwrap_err(),
            "Imaging Programs record 1: missing created"
        );
        assert_eq!(export(&conn), before);
    }

    #[test]
    fn restore_replaces_the_given_stores_and_keeps_the_rest() {
        let mut conn = test_conn();
        save_location(&conn, &location("Old site")).unwrap();
        save_telescope(&conn, &telescope("Kept scope")).unwrap();
        settings::set(&conn, TARGET_VERSION_ID, "7").unwrap();
        let restore = sql::Restore {
            settings: Some(r#"{"theme":"night"}"#.to_string()),
            locations: Some(vec![location("Home"), location("Dark site")]),
            ..Default::default()
        };
        sql::restore_stores(&mut conn, &restore).unwrap();
        assert_eq!(
            get_all_locations(&conn).unwrap(),
            vec![location("Dark site"), location("Home")]
        );
        assert_eq!(
            get_all_telescopes(&conn).unwrap(),
            vec![telescope("Kept scope")]
        );
        assert_eq!(
            settings::get(&conn, APP_SETTINGS_ID).unwrap().as_deref(),
            Some(r#"{"theme":"night"}"#)
        );
        assert_eq!(
            settings::get(&conn, TARGET_VERSION_ID).unwrap().as_deref(),
            Some("7")
        );
    }

    #[test]
    fn a_restored_tutorial_bookmark_replaces_every_progress_record() {
        use crate::commands::tutorial_progress::sql::{
            get_tutorial_progress, save_tutorial_progress,
        };
        let mut conn = test_conn();
        save_tutorial_progress(&conn, "getting-started", r#"{"id":"getting-started"}"#).unwrap();
        save_tutorial_progress(&conn, "tutorial-bookmark", r#"{"id":"tutorial-bookmark"}"#)
            .unwrap();
        let bookmark = json!({ "id": "tutorial-bookmark", "tutorialId": "sequence-planner", "stepId": "date" });
        let restore = sql::Restore {
            tutorial_bookmark: Some(bookmark.clone()),
            ..Default::default()
        };
        sql::restore_stores(&mut conn, &restore).unwrap();
        assert_eq!(
            get_tutorial_progress(&conn, "getting-started").unwrap(),
            None
        );
        assert_eq!(
            get_tutorial_progress(&conn, "tutorial-bookmark").unwrap(),
            Some(json!({ "id": "tutorial-bookmark", "data": bookmark }))
        );
    }

    #[test]
    fn a_new_target_database_writes_its_version_and_meta_with_its_targets() {
        let mut conn = test_conn();
        settings::set(&conn, APP_SETTINGS_ID, r#"{"theme":"dark"}"#).unwrap();
        let meta =
            r#"{"version":"8","catalogues":[{"name":"SNR","prefixes":["SNR"]}],"renames":{}}"#;
        let restore = sql::Restore {
            targets: Some(vec![]),
            target_version: Some("8".to_string()),
            target_meta: Some(meta.to_string()),
            ..Default::default()
        };
        sql::restore_stores(&mut conn, &restore).unwrap();
        assert_eq!(
            settings::get(&conn, TARGET_VERSION_ID).unwrap().as_deref(),
            Some("8")
        );
        assert_eq!(
            settings::get(&conn, TARGET_META_ID).unwrap().as_deref(),
            Some(meta)
        );
        assert_eq!(
            settings::get(&conn, APP_SETTINGS_ID).unwrap().as_deref(),
            Some(r#"{"theme":"dark"}"#)
        );
    }

    #[test]
    fn a_bad_record_in_one_store_rolls_back_every_store() {
        let mut conn = populated();
        save_location(&conn, &location("Home")).unwrap();
        save_telescope(&conn, &telescope("RedCat 51")).unwrap();
        settings::set(&conn, APP_SETTINGS_ID, r#"{"theme":"dark"}"#).unwrap();
        let log_before = export(&conn);
        // Programs are written last, so every other store has been replaced
        // by the time the bad record is reached
        let mut log = export(&test_conn());
        log.2 = log_before.2.clone();
        log.2[1].as_object_mut().unwrap().remove("created");
        let restore = sql::Restore {
            settings: Some(r#"{"theme":"night"}"#.to_string()),
            locations: Some(vec![location("Other")]),
            telescopes: Some(vec![]),
            ..imaging(&log)
        };
        assert_eq!(
            sql::restore_stores(&mut conn, &restore).unwrap_err(),
            "Imaging Programs record 2: missing created"
        );
        assert_eq!(get_all_locations(&conn).unwrap(), vec![location("Home")]);
        assert_eq!(
            get_all_telescopes(&conn).unwrap(),
            vec![telescope("RedCat 51")]
        );
        assert_eq!(
            settings::get(&conn, APP_SETTINGS_ID).unwrap().as_deref(),
            Some(r#"{"theme":"dark"}"#)
        );
        assert_eq!(export(&conn), log_before);
    }

    fn temp_path(name: &str) -> std::path::PathBuf {
        std::env::temp_dir().join(format!("astryx-test-{}-{}", std::process::id(), name))
    }

    #[test]
    fn read_zip_returns_the_json_inside() {
        let path = temp_path("backup.zip");
        let mut writer = zip::ZipWriter::new(std::fs::File::create(&path).unwrap());
        writer
            .start_file(
                "astryx-backup.json",
                zip::write::SimpleFileOptions::default(),
            )
            .unwrap();
        writer.write_all(br#"{"version":1}"#).unwrap();
        writer.finish().unwrap();
        let result = read_zip(path.to_str().unwrap());
        std::fs::remove_file(&path).unwrap();
        assert_eq!(result.unwrap(), r#"{"version":1}"#);
    }

    /// Any damaged byte in the backup's data is caught (Issue #521); the
    /// web's twin is in tests/backup-restore.test.js
    #[test]
    fn read_zip_rejects_a_damaged_backup() {
        let path = temp_path("damaged.zip");
        let name = "astryx-backup.json";
        let json: String = (0..200)
            .map(|i| format!("{{\"targetId\":\"M {i}\",\"notes\":\"{}\"}},", i * 7919))
            .collect();
        let mut writer = zip::ZipWriter::new(std::io::Cursor::new(Vec::new()));
        writer
            .start_file(name, zip::write::SimpleFileOptions::default())
            .unwrap();
        writer.write_all(json.as_bytes()).unwrap();
        let zipped = writer.finish().unwrap().into_inner();

        // The data follows the 30-byte header and the name; the tables after it
        let start = 30 + name.len();
        let end = zipped
            .windows(4)
            .position(|w| w == [0x50, 0x4b, 0x01, 0x02])
            .unwrap();
        assert!(end > start + 100);
        let accepted: Vec<usize> = (start..end)
            .step_by(7)
            .filter(|&i| {
                let mut damaged = zipped.clone();
                damaged[i] ^= 0x10;
                std::fs::write(&path, damaged).unwrap();
                read_zip(path.to_str().unwrap()).is_ok()
            })
            .collect();
        std::fs::write(&path, &zipped).unwrap();
        let whole = read_zip(path.to_str().unwrap());
        std::fs::remove_file(&path).unwrap();
        assert_eq!(whole.unwrap(), json);
        assert_eq!(accepted, Vec::<usize>::new());
    }

    #[test]
    fn read_zip_rejects_an_archive_without_a_backup() {
        let path = temp_path("empty.zip");
        zip::ZipWriter::new(std::fs::File::create(&path).unwrap())
            .finish()
            .unwrap();
        let result = read_zip(path.to_str().unwrap());
        std::fs::remove_file(&path).unwrap();
        assert_eq!(
            result.unwrap_err(),
            "this zip holds no backup (.json) file."
        );
    }

    #[test]
    fn read_zip_rejects_a_file_that_is_not_a_zip() {
        let path = temp_path("not-a-zip.json");
        std::fs::write(&path, "{}").unwrap();
        let result = read_zip(path.to_str().unwrap());
        std::fs::remove_file(&path).unwrap();
        assert!(result.unwrap_err().starts_with("Failed to read ZIP"));
    }

    /// A backup as the web writes it, shared with tests/backup.test.js (#423)
    const WEB_BACKUP: &str = include_str!("../../../tests/fixtures/backup/web-userdata.json");

    /// Whether a restored record holds what the backup gave it. A blank or
    /// null value in the backup comes back blank, null or absent (#353),
    /// numbers compare by value (4 and 4.0 are the same), and `dropped`
    /// fields are ones the desktop store doesn't keep.
    fn holds(
        back: &serde_json::Value,
        sent: &serde_json::Value,
        dropped: &[&str],
    ) -> Result<(), String> {
        for (key, value) in sent.as_object().unwrap() {
            if dropped.contains(&key.as_str()) {
                continue;
            }
            let got = back.get(key).unwrap_or(&serde_json::Value::Null);
            let same = if value.is_null() || value == "" {
                got.is_null() || got == ""
            } else if let (Some(a), Some(b)) = (value.as_f64(), got.as_f64()) {
                a == b
            } else {
                value == got
            };
            if !same {
                return Err(format!("{key}: sent {value}, got {got}"));
            }
        }
        Ok(())
    }

    /// Each record in `sent` comes back, found by its `key` field
    fn every_record_holds(
        store: &str,
        back: &[serde_json::Value],
        sent: &serde_json::Value,
        key: &str,
        dropped: &[&str],
    ) {
        let sent = sent.as_array().unwrap();
        assert_eq!(back.len(), sent.len(), "{store}: record count");
        for record in sent {
            let found = back
                .iter()
                .find(|b| b[key] == record[key])
                .unwrap_or_else(|| panic!("{store}: {} not restored", record[key]));
            if let Err(e) = holds(found, record, dropped) {
                panic!("{store} {}: {e}", record[key]);
            }
        }
    }

    #[test]
    fn target_notes_are_replaced_by_a_backup_that_has_them_and_kept_by_one_that_does_not() {
        use crate::commands::target_notes::sql::{get_all_target_notes, save_target_note};
        let note = |designation: &str| json!({ "designation": designation, "text": "Two\nlines", "changed": "2026-12-24T20:00:00.000Z" });
        let mut conn = test_conn();
        save_target_note(&conn, &note("M 42")).unwrap();

        let before_notes: sql::Restore = serde_json::from_value(json!({ "filters": [] })).unwrap();
        sql::restore_stores(&mut conn, &before_notes).unwrap();
        assert_eq!(get_all_target_notes(&conn).unwrap(), vec![note("M 42")]);

        let with_notes: sql::Restore =
            serde_json::from_value(json!({ "targetNotes": [note("IC 63")] })).unwrap();
        sql::restore_stores(&mut conn, &with_notes).unwrap();
        assert_eq!(get_all_target_notes(&conn).unwrap(), vec![note("IC 63")]);
    }

    #[test]
    fn a_web_backup_restores_on_desktop_with_every_value() {
        use crate::commands::{
            filters, imaging_sessions, pinned_targets, sensors, targets, todo_targets,
        };
        let backup: serde_json::Value = serde_json::from_str(WEB_BACKUP).unwrap();
        // As BackupManagerTauri.restoreStores sends it
        let restore: sql::Restore = serde_json::from_value(json!({
            "settings": backup["settings"]["data"].to_string(),
            "targetVersion": backup["targetVersion"],
            "locations": backup["locations"],
            "telescopes": backup["telescopes"],
            "sensors": backup["sensors"],
            "filters": backup["filters"],
            "pinnedTargets": backup["pinnedTargets"],
            "toDoTargets": backup["toDoTargets"],
            "targetNotes": backup["targetNotes"],
            "targets": backup["targetDatabase"],
            "imagingProjects": backup["imagingProjects"],
            "imagingSessions": backup["imagingSessions"],
            "imagingPrograms": backup["imagingPrograms"],
        }))
        .unwrap();
        let mut conn = test_conn();
        sql::restore_stores(&mut conn, &restore).unwrap();

        let saved: serde_json::Value =
            serde_json::from_str(&settings::get(&conn, APP_SETTINGS_ID).unwrap().unwrap()).unwrap();
        assert_eq!(saved, backup["settings"]["data"]);
        assert_eq!(
            settings::get(&conn, TARGET_VERSION_ID).unwrap().as_deref(),
            Some("1795404695")
        );

        every_record_holds(
            "Locations",
            &get_all_locations(&conn).unwrap(),
            &backup["locations"],
            "name",
            &[],
        );
        every_record_holds(
            "Telescopes",
            &get_all_telescopes(&conn).unwrap(),
            &backup["telescopes"],
            "name",
            &[],
        );
        every_record_holds(
            "Sensors",
            &sensors::sql::get_all_sensors(&conn).unwrap(),
            &backup["sensors"],
            "name",
            &[],
        );
        every_record_holds(
            "Filters",
            &filters::sql::get_all_filters(&conn).unwrap(),
            &backup["filters"],
            "name",
            &[],
        );
        // A pin keeps its name and position only (#332): an older full-record pin loses the rest
        every_record_holds(
            "Pinned Targets",
            &pinned_targets::sql::get_all_pinned_targets(&conn).unwrap(),
            &backup["pinnedTargets"],
            "name",
            &[
                "object",
                "catalogue",
                "type",
                "mag",
                "constellation",
                "bestMonth",
            ],
        );
        every_record_holds(
            "To Do List",
            &todo_targets::sql::get_all_todo_targets(&conn).unwrap(),
            &backup["toDoTargets"],
            "targetId",
            &[],
        );
        every_record_holds(
            "Target Notes",
            &crate::commands::target_notes::sql::get_all_target_notes(&conn).unwrap(),
            &backup["targetNotes"],
            "designation",
            &[],
        );
        // A Best Month from before #307 is a single value; it comes back as it was
        every_record_holds(
            "Target Database",
            &targets::sql::get_all_targets(&conn).unwrap(),
            &backup["targetDatabase"],
            "object",
            &["bestMonthCalculated"],
        );
        every_record_holds(
            "Imaging Projects",
            &get_all_projects(&conn).unwrap(),
            &backup["imagingProjects"],
            "id",
            &[],
        );
        every_record_holds(
            "Imaging Sessions",
            &imaging_sessions::sql::query_sessions(&conn).unwrap(),
            &backup["imagingSessions"],
            "id",
            &[],
        );
        every_record_holds(
            "Imaging Programs",
            &get_all_programs(&conn).unwrap(),
            &backup["imagingPrograms"],
            "id",
            &[],
        );
    }
}

// ----------------------------------------------------------------------
