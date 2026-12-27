"""Align migrated Postgres users with the ORM without rewriting existing accounts."""
import sqlalchemy as sa
from alembic import op

revision = "004_user_password"
down_revision = "003_durable_runs"


def upgrade():
    if "password_hash" not in {c["name"] for c in sa.inspect(op.get_bind()).get_columns("users")}:
        op.add_column("users", sa.Column("password_hash", sa.Text(), nullable=True))


def downgrade():
    # Older applications ignore this nullable field. Never discard account credentials.
    pass
