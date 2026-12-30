"""
Analytics helper module for IT-EMS (reads SQLite DB directly when requested).
"""
import os
import sqlite3
from pathlib import Path


def _get_db_path() -> str:
    env_path = os.getenv("SQLITE_PATH")
    if env_path:
        p = Path(env_path)
        if not p.is_absolute():
            p = (Path(__file__).resolve().parent.parent / "server" / env_path).resolve()
        if p.exists():
            return str(p)
    return str((Path(__file__).resolve().parent.parent / "data" / "ems.db").resolve())


def compute_attrition_analytics() -> dict:
    db_path = _get_db_path()
    if not os.path.exists(db_path):
        return {"attrition_rate_pct": 0, "total_employees": 0, "exited": 0, "by_department": []}

    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    try:
        total = conn.execute("SELECT COUNT(*) AS c FROM employees").fetchone()["c"]
        exited = conn.execute("SELECT COUNT(*) AS c FROM employees WHERE status IN ('Resigned', 'Terminated')").fetchone()["c"]
        active = conn.execute("SELECT COUNT(*) AS c FROM employees WHERE status IN ('Active', 'On Notice', 'On Leave')").fetchone()["c"]
        by_dept = conn.execute("""
            SELECT d.name AS department,
                   COUNT(e.id) AS total,
                   SUM(CASE WHEN e.status IN ('Resigned','Terminated') THEN 1 ELSE 0 END) AS exited
            FROM departments d
            LEFT JOIN employees e ON e.department_id = d.id
            GROUP BY d.id
            ORDER BY total DESC
        """).fetchall()
        rate = round((exited / total) * 100, 2) if total else 0.0
        return {
            "attrition_rate_pct": rate,
            "total_employees": total,
            "active_employees": active,
            "exited": exited,
            "by_department": [dict(r) for r in by_dept],
        }
    finally:
        conn.close()


def compute_asset_utilisation() -> dict:
    db_path = _get_db_path()
    if not os.path.exists(db_path):
        return {"total": 0, "assigned": 0, "utilisation_pct": 0}
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    try:
        rows = conn.execute("SELECT status, COUNT(*) AS cnt FROM assets WHERE deleted_at IS NULL GROUP BY status").fetchall()
        counts = {r["status"]: r["cnt"] for r in rows}
        total = sum(counts.values())
        assigned = counts.get("Assigned", 0)
        return {
            "total": total,
            "assigned": assigned,
            "in_stock": counts.get("In Stock", 0),
            "under_repair": counts.get("Under Repair", 0),
            "retired_or_lost": counts.get("Retired", 0) + counts.get("Lost", 0),
            "utilisation_pct": round((assigned / total) * 100, 1) if total else 0.0,
        }
    finally:
        conn.close()
