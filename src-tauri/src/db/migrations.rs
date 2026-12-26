// src-tauri/src/db/migrations.rs
// Schema migration runner using PRAGMA user_version.
// To add a new migration: append a migrate_vN function to MIGRATIONS.
// CURRENT_SCHEMA_VERSION follows from its length. Never edit existing entries.

use crate::db::schema;
use rusqlite::{Connection, Result, Transaction, TransactionBehavior};

type Migration = fn(&Connection) -> Result<()>;

const MIGRATIONS: &[Migration] = &[
    migrate_v1, // version 0 → 1: create all tables
    migrate_v2, // version 1 → 2: location time zones
    migrate_v3, // version 2 → 3: target position angles (Issue #467)
    migrate_v4, // version 3 → 4: target twin groups (Issue #477)
    migrate_v5, // version 4 → 5: filter and sensor details for SPCC (Issue #504)
    migrate_v6, // version 5 → 6: guide scopes and guide cameras (Issue #506)
    migrate_v7, // version 6 → 7: the user's target notes (Issue #530)
    migrate_v8, // version 7 → 8: when a session's subs were taken (Issue #538)
];

pub const CURRENT_SCHEMA_VERSION: u32 = MIGRATIONS.len() as u32;

pub fn run_migrations(conn: &Connection) -> Result<()> {
    apply(conn, MIGRATIONS)
}

/// Each migration and its version bump commit together, so one cut short
/// leaves the old version and schema and simply runs again (Issue #301)
fn apply(conn: &Connection, migrations: &[Migration]) -> Result<()> {
    let version = stored_version(conn)?;
    log::info!("DB schema version on open: {}", version);

    for (i, migration) in migrations.iter().enumerate() {
        let target = (i + 1) as u32;
        if version < target {
            log::info!("Applying DB migration to version {}", target);
            let tx = Transaction::new_unchecked(conn, TransactionBehavior::Immediate)?;
            migration(&tx)?;
            set_version(&tx, target)?;
            tx.commit()?;
            log::info!("DB migration to version {} complete", target);
        }
    }

    Ok(())
}

pub fn stored_version(conn: &Connection) -> Result<u32> {
    conn.query_row("PRAGMA user_version", [], |row| row.get(0))
}

fn set_version(conn: &Connection, version: u32) -> Result<()> {
    conn.execute_batch(&format!("PRAGMA user_version = {}", version))
}

fn migrate_v1(conn: &Connection) -> Result<()> {
    conn.execute_batch(&format!(
        "{}{}{}{}{}{}{}{}{}{}{}{}{}{}{}{}{}{}{}{}{}{}",
        schema::CREATE_SETTINGS,
        schema::CREATE_LOCATIONS,
        schema::CREATE_TELESCOPES,
        schema::CREATE_SENSORS,
        schema::CREATE_FILTERS,
        schema::CREATE_TARGETS,
        schema::CREATE_TARGETS_IDX_CATALOGUE,
        schema::CREATE_TARGETS_IDX_CONSTELLATION,
        schema::CREATE_PINNED_TARGETS,
        schema::CREATE_TODO_TARGETS,
        schema::CREATE_TODO_TARGETS_IDX_DATE,
        schema::CREATE_IMAGING_PROJECTS,
        schema::CREATE_PROJECT_TARGETS,
        schema::CREATE_PROJECT_TARGETS_IDX_DESIGNATION,
        schema::CREATE_IMAGING_SESSIONS,
        schema::CREATE_IMAGING_SESSIONS_IDX_PROJECT,
        schema::CREATE_IMAGING_SESSIONS_IDX_DESIGNATION,
        schema::CREATE_IMAGING_SESSIONS_IDX_DATE,
        schema::CREATE_IMAGING_PROGRAMS,
        schema::CREATE_PROGRAM_TARGETS,
        schema::CREATE_PROGRAM_TARGETS_IDX_DESIGNATION,
        schema::CREATE_TUTORIAL_PROGRESS,
    ))
}

fn migrate_v2(conn: &Connection) -> Result<()> {
    conn.execute_batch(schema::ADD_LOCATIONS_TIME_ZONE)
}

fn migrate_v3(conn: &Connection) -> Result<()> {
    conn.execute_batch(schema::ADD_TARGETS_POS_ANGLE)
}

fn migrate_v4(conn: &Connection) -> Result<()> {
    conn.execute_batch(schema::ADD_TARGETS_OBJECT_GROUP)
}

fn migrate_v5(conn: &Connection) -> Result<()> {
    conn.execute_batch(&format!(
        "{}{}",
        schema::ADD_FILTERS_DETAILS,
        schema::ADD_SENSORS_DETAILS
    ))
}

fn migrate_v6(conn: &Connection) -> Result<()> {
    conn.execute_batch(&format!(
        "{}{}",
        schema::ADD_TELESCOPES_GUIDE_GEAR,
        schema::ADD_SENSORS_ROLE
    ))
}

fn migrate_v7(conn: &Connection) -> Result<()> {
    conn.execute_batch(schema::CREATE_TARGET_NOTES)
}

fn migrate_v8(conn: &Connection) -> Result<()> {
    conn.execute_batch(schema::ADD_IMAGING_SESSIONS_SUB_TIMES)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::test_conn;

    fn names(conn: &Connection, kind: &str) -> Vec<String> {
        let mut stmt = conn
            .prepare("SELECT name FROM sqlite_master WHERE type = ?1 AND name NOT LIKE 'sqlite_%'")
            .unwrap();
        stmt.query_map([kind], |row| row.get(0))
            .unwrap()
            .map(|r| r.unwrap())
            .collect()
    }

    /// Names created by `CREATE <kind> IF NOT EXISTS <name>` in schema.rs.
    fn declared(kind: &str) -> Vec<String> {
        let marker = format!("CREATE {} IF NOT EXISTS ", kind);
        include_str!("schema.rs")
            .lines()
            .filter_map(|line| line.trim().strip_prefix(marker.as_str()))
            .map(|rest| rest.split([' ', '(']).next().unwrap().to_string())
            .collect()
    }

    #[test]
    fn fresh_database_reaches_current_version() {
        let conn = test_conn();
        assert_eq!(stored_version(&conn).unwrap(), CURRENT_SCHEMA_VERSION);
    }

    #[test]
    fn every_table_in_schema_is_created() {
        let conn = test_conn();
        let tables = names(&conn, "table");
        let declared = declared("TABLE");
        assert!(!declared.is_empty());
        for table in &declared {
            assert!(
                tables.contains(table),
                "table {} not created by migrations",
                table
            );
        }
        assert_eq!(tables.len(), declared.len(), "tables: {:?}", tables);
    }

    #[test]
    fn every_index_in_schema_is_created() {
        let conn = test_conn();
        let indexes = names(&conn, "index");
        let declared = declared("INDEX");
        assert!(!declared.is_empty());
        for index in &declared {
            assert!(
                indexes.contains(index),
                "index {} not created by migrations",
                index
            );
        }
    }

    #[test]
    fn v2_keeps_existing_locations_without_a_time_zone() {
        let conn = Connection::open_in_memory().unwrap();
        migrate_v1(&conn).unwrap();
        set_version(&conn, 1).unwrap();
        conn.execute(
            "INSERT INTO locations VALUES ('Home', 39.3, -78.2, 233.0, -5, 4, '[]')",
            [],
        )
        .unwrap();
        run_migrations(&conn).unwrap();
        let (timezone, time_zone): (f64, Option<String>) = conn
            .query_row("SELECT timezone, time_zone FROM locations", [], |row| {
                Ok((row.get(0)?, row.get(1)?))
            })
            .unwrap();
        assert_eq!((timezone, time_zone), (-5.0, None));
    }

    #[test]
    fn v3_keeps_existing_targets_without_a_position_angle() {
        let conn = Connection::open_in_memory().unwrap();
        apply(&conn, &[migrate_v1, migrate_v2]).unwrap();
        conn.execute(
            "INSERT INTO targets (object, catalogue, type, ra, dec, constellation)
             VALUES ('M 31', 'Messier', 'GALXY', 0.712, 41.269, 'AND')",
            [],
        )
        .unwrap();
        run_migrations(&conn).unwrap();
        let pos_angle: Option<f64> = conn
            .query_row("SELECT pos_angle FROM targets", [], |row| row.get(0))
            .unwrap();
        assert_eq!(pos_angle, None);
    }

    #[test]
    fn v4_keeps_existing_targets_without_a_group() {
        let conn = Connection::open_in_memory().unwrap();
        apply(&conn, &[migrate_v1, migrate_v2, migrate_v3]).unwrap();
        conn.execute(
            "INSERT INTO targets (object, catalogue, type, ra, dec, constellation, pos_angle)
             VALUES ('M 31', 'Messier', 'GALXY', 0.712, 41.269, 'AND', 35)",
            [],
        )
        .unwrap();
        run_migrations(&conn).unwrap();
        let (pos_angle, group): (Option<f64>, Option<String>) = conn
            .query_row("SELECT pos_angle, object_group FROM targets", [], |row| {
                Ok((row.get(0)?, row.get(1)?))
            })
            .unwrap();
        assert_eq!((pos_angle, group), (Some(35.0), None));
    }

    #[test]
    fn v5_keeps_existing_filters_and_sensors_without_details() {
        let conn = Connection::open_in_memory().unwrap();
        apply(&conn, &[migrate_v1, migrate_v2, migrate_v3, migrate_v4]).unwrap();
        conn.execute("INSERT INTO filters (name) VALUES ('L-eXtreme')", [])
            .unwrap();
        conn.execute(
            "INSERT INTO sensors VALUES ('ASI533MC Pro', 3008, 3008, 3.76, 3.76)",
            [],
        )
        .unwrap();
        run_migrations(&conn).unwrap();
        let (filter, kind): (String, Option<String>) = conn
            .query_row("SELECT name, kind FROM filters", [], |row| {
                Ok((row.get(0)?, row.get(1)?))
            })
            .unwrap();
        assert_eq!((filter.as_str(), kind), ("L-eXtreme", None));
        let (width, qe_curve): (i64, Option<String>) = conn
            .query_row("SELECT resolution_x, qe_curve FROM sensors", [], |row| {
                Ok((row.get(0)?, row.get(1)?))
            })
            .unwrap();
        assert_eq!((width, qe_curve), (3008, None));
    }

    #[test]
    fn v6_keeps_existing_telescopes_and_sensors_as_imaging_gear() {
        let conn = Connection::open_in_memory().unwrap();
        apply(
            &conn,
            &[migrate_v1, migrate_v2, migrate_v3, migrate_v4, migrate_v5],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO telescopes VALUES ('RedCat 51', 250.0, 51.0, 1.0)",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO sensors (name, resolution_x, resolution_y, pixel_size_x, pixel_size_y)
             VALUES ('ASI533MC Pro', 3008, 3008, 3.76, 3.76)",
            [],
        )
        .unwrap();
        run_migrations(&conn).unwrap();
        let (focal_length, role, guide_scope): (f64, Option<String>, Option<String>) = conn
            .query_row(
                "SELECT focal_length, role, guide_scope FROM telescopes",
                [],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .unwrap();
        assert_eq!((focal_length, role, guide_scope), (250.0, None, None));
        let role: Option<String> = conn
            .query_row("SELECT role FROM sensors", [], |row| row.get(0))
            .unwrap();
        assert_eq!(role, None);
    }

    #[test]
    fn v8_keeps_existing_sessions_without_sub_times() {
        let conn = Connection::open_in_memory().unwrap();
        apply(&conn, &MIGRATIONS[..7]).unwrap();
        conn.execute_batch(
            "INSERT INTO imaging_projects (id, name, created, modified)
             VALUES (1, 'Orion', '2026-09-01', '2026-09-01');
             INSERT INTO imaging_sessions (project_id, date, sub_length, num_exposures, created)
             VALUES (1, '2026-09-01', 300, 48, '2026-09-02');",
        )
        .unwrap();
        run_migrations(&conn).unwrap();
        let (exposures, start, end): (i64, Option<String>, Option<String>) = conn
            .query_row(
                "SELECT num_exposures, first_sub_start, last_sub_end FROM imaging_sessions",
                [],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .unwrap();
        assert_eq!((exposures, start, end), (48, None, None));
    }

    #[test]
    fn rerunning_migrations_changes_nothing() {
        let conn = test_conn();
        let before = names(&conn, "table");
        run_migrations(&conn).unwrap();
        assert_eq!(stored_version(&conn).unwrap(), CURRENT_SCHEMA_VERSION);
        assert_eq!(names(&conn, "table"), before);
    }

    /// Leaves its first change behind if not rolled back
    fn v2_then_fail(conn: &Connection) -> Result<()> {
        migrate_v2(conn)?;
        conn.execute_batch("NOT VALID SQL")
    }

    fn has_time_zone(conn: &Connection) -> bool {
        conn.prepare("SELECT time_zone FROM locations").is_ok()
    }

    #[test]
    fn a_migration_that_fails_halfway_changes_nothing() {
        let conn = Connection::open_in_memory().unwrap();
        assert!(apply(&conn, &[migrate_v1, v2_then_fail]).is_err());
        assert_eq!(stored_version(&conn).unwrap(), 1);
        assert!(!has_time_zone(&conn));
    }

    #[test]
    fn migrating_again_after_a_failure_succeeds() {
        let conn = Connection::open_in_memory().unwrap();
        assert!(apply(&conn, &[migrate_v1, v2_then_fail]).is_err());
        run_migrations(&conn).unwrap();
        assert_eq!(stored_version(&conn).unwrap(), CURRENT_SCHEMA_VERSION);
        assert!(has_time_zone(&conn));
    }

    #[test]
    fn foreign_keys_are_enforced() {
        let conn = test_conn();
        let on: i64 = conn
            .query_row("PRAGMA foreign_keys", [], |row| row.get(0))
            .unwrap();
        assert_eq!(on, 1);
        let orphan = conn.execute(
            "INSERT INTO project_targets (project_id, designation) VALUES (999, 'M 42')",
            [],
        );
        assert!(
            orphan.is_err(),
            "insert referencing a missing project should fail"
        );
    }
}

// ----------------------------------------------------------------------
