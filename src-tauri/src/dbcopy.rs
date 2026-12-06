//! Read another app's SQLite database safely: copy it (plus its write-ahead log)
//! to a private temp folder, open the copy, and always delete the copy after.
//! The original file is never opened, so the other app can't be disturbed.

use rusqlite::{Connection, OpenFlags};
use std::path::Path;

pub fn read<T>(
    db_path: &Path,
    tag: &str,
    f: impl FnOnce(&Connection) -> Result<T, String>,
) -> Result<T, String> {
    let tmp = std::env::temp_dir().join(format!("requiem-hub-{tag}-{}", std::process::id()));
    std::fs::create_dir_all(&tmp).map_err(|e| e.to_string())?;
    let name = db_path.file_name().ok_or("No database file name")?;
    let copy = tmp.join(name);
    let res = (|| {
        std::fs::copy(db_path, &copy).map_err(|e| e.to_string())?;
        // Recent changes may still sit in the write-ahead log next to it.
        let mut wal = name.to_os_string();
        wal.push("-wal");
        let wal_src = db_path.with_file_name(&wal);
        if wal_src.is_file() {
            let _ = std::fs::copy(&wal_src, tmp.join(&wal));
        }
        let db = Connection::open_with_flags(&copy, OpenFlags::SQLITE_OPEN_READ_WRITE)
            .map_err(|e| e.to_string())?;
        f(&db)
    })();
    let _ = std::fs::remove_dir_all(&tmp);
    res
}

#[cfg(test)]
mod tests {
    #[test]
    fn reads_a_copy_and_cleans_up() {
        let dir = std::env::temp_dir().join(format!("rh-dbcopy-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let db = dir.join("x.db");
        let c = rusqlite::Connection::open(&db).unwrap();
        c.execute_batch("create table t(v integer); insert into t values (7);")
            .unwrap();
        drop(c);
        let v: i64 = super::read(&db, "test", |c| {
            c.query_row("select v from t", [], |r| r.get(0))
                .map_err(|e| e.to_string())
        })
        .unwrap();
        assert_eq!(v, 7);
        assert!(!std::env::temp_dir()
            .join(format!("requiem-hub-test-{}", std::process::id()))
            .exists());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
