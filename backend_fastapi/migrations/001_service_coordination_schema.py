"""
Idempotent database migration script 001:
Extends NyayaSahaya schema (SQLite prototype or PostgreSQL target via DATABASE_URL)
with the Women-Centred Legal Service Marketplace, Booking Lifecycle, Safety & Location
Resources, Provider Credentials, and Citizen Reviews tables.

Run standalone:
  python3 backend_fastapi/migrations/001_service_coordination_schema.py upgrade
  python3 backend_fastapi/migrations/001_service_coordination_schema.py downgrade
"""
import os
import sys
from pathlib import Path
from sqlalchemy import text

ROOT_DIR = Path(__file__).resolve().parents[1]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from database import Base, engine  # noqa: E402


NEW_SERVICE_TABLES = [
    "Reviews",
    "Booking_Status_History",
    "Bookings",
    "Service_Requests",
    "Provider_Availability",
    "Provider_Services",
    "Provider_Qualifications",
    "Service_Providers",
    "Emergency_Resources",
]


def _ensure_sqlite_user_columns() -> None:
    if not str(engine.url).startswith("sqlite"):
        return
    with engine.begin() as conn:
        cols = {row[1] for row in conn.execute(text("PRAGMA table_info(Users)")).fetchall()}
        if not cols:
            return
        if "role" not in cols:
            conn.execute(text("ALTER TABLE Users ADD COLUMN role TEXT NOT NULL DEFAULT 'citizen'"))
        if "district" not in cols:
            conn.execute(text("ALTER TABLE Users ADD COLUMN district TEXT"))
        if "state" not in cols:
            conn.execute(text("ALTER TABLE Users ADD COLUMN state TEXT"))
        if "is_demo" not in cols:
            conn.execute(text("ALTER TABLE Users ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 0"))


def upgrade() -> None:
    _ensure_sqlite_user_columns()
    Base.metadata.create_all(bind=engine)
    print(f"[Migration 001] Upgraded schema cleanly on {engine.url}")


def downgrade() -> None:
    with engine.begin() as conn:
        for table_name in NEW_SERVICE_TABLES:
            conn.execute(text(f'DROP TABLE IF EXISTS "{table_name}"'))
    print(f"[Migration 001] Rolled back marketplace & booking tables on {engine.url}")


if __name__ == "__main__":
    action = sys.argv[1].lower() if len(sys.argv) > 1 else "upgrade"
    if action == "downgrade":
        downgrade()
    else:
        upgrade()
