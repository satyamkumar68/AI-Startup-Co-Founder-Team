"""Add internal workflow checkpoints and worker leases."""
from alembic import op
import sqlalchemy as sa
from backend.app.models.db import GUID, UniversalJSON

revision = "003_durable_runs"
down_revision = "002_expand_run_status"


def upgrade():
    op.create_table("run_checkpoints",
        sa.Column("run_id", GUID(), sa.ForeignKey("runs.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("checkpoint_id", sa.String(64), primary_key=True),
        sa.Column("graph_version", sa.Integer(), nullable=False),
        sa.Column("payload", UniversalJSON()),
        sa.Column("writes", UniversalJSON()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False))
    op.create_table("run_leases",
        sa.Column("run_id", GUID(), sa.ForeignKey("runs.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), index=True, nullable=False))


def downgrade():
    op.drop_table("run_leases")
    op.drop_table("run_checkpoints")
