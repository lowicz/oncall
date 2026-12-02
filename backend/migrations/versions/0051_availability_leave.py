"""Leave is a fourth kind of availability entry.

Leave keeps a person off duty exactly as `unavailable` does and stays a
separate entry, so the vocabulary check on `availability.kind` takes one more
value. No row changes: every existing entry keeps its kind.

The check is replaced NOT VALID and validated on its own, as in
0038_integrity_constraints: where that earlier check stayed NOT VALID because
old rows broke it, those rows must not stop this upgrade either.

The earlier vocabulary has no word for leave, so a downgrade turns leave
entries into `unavailable`, the kind that plans the same way, and drops the Undo
snapshots, which may still name leave.

Revision ID: 0051_availability_leave
Revises: 0050_schedule_run_started_at
"""

import logging

import sqlalchemy as sa
from alembic import op

revision = "0051_availability_leave"
down_revision = "0050_schedule_run_started_at"
branch_labels = None
depends_on = None

log = logging.getLogger("alembic.runtime.migration")

WITH_LEAVE = ("unavailable", "leave", "prefer_not", "prefer")
WITHOUT_LEAVE = ("unavailable", "prefer_not", "prefer")


def _replace_kind_check(kinds: tuple[str, ...]) -> None:
    values = ", ".join(repr(kind) for kind in kinds)
    op.execute("ALTER TABLE availability DROP CONSTRAINT ck_availability_kind")
    op.execute(
        "ALTER TABLE availability ADD CONSTRAINT ck_availability_kind "
        f"CHECK (kind IN ({values})) NOT VALID"
    )
    bind = op.get_bind()
    try:
        with bind.begin_nested():
            bind.execute(
                sa.text("ALTER TABLE availability VALIDATE CONSTRAINT ck_availability_kind")
            )
    except sa.exc.DBAPIError as error:
        log.warning(
            "availability.ck_availability_kind holds for new rows only: existing rows break "
            "it (%s). Correct them, then run ALTER TABLE availability VALIDATE CONSTRAINT "
            "ck_availability_kind.",
            str(error.orig).strip(),
        )


def upgrade() -> None:
    _replace_kind_check(WITH_LEAVE)


def downgrade() -> None:
    op.execute("UPDATE availability SET kind = 'unavailable' WHERE kind = 'leave'")
    op.execute("DELETE FROM availability_range_snapshots")
    _replace_kind_check(WITHOUT_LEAVE)
