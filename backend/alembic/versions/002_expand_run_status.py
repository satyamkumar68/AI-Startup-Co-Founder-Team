"""Expand runs status check constraint

Revision ID: 002_expand_run_status
Revises: 001_initial_schema
Create Date: 2026-11-12 00:00:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


revision: str = '002_expand_run_status'
down_revision: Union[str, None] = '001_initial_schema'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.drop_constraint('ck_runs_status', 'runs', type_='check')
    op.alter_column('runs', 'status', type_=sa.String(length=32), existing_nullable=False)
    op.create_check_constraint(
        'ck_runs_status',
        'runs',
        "status IN ('queued','running','awaiting_approval','completed','failed','cancelled','needs_review','budget_exceeded')"
    )


def downgrade() -> None:
    op.drop_constraint('ck_runs_status', 'runs', type_='check')
    op.alter_column('runs', 'status', type_=sa.Text(), existing_nullable=False)
    op.create_check_constraint(
        'ck_runs_status',
        'runs',
        "status IN ('queued','running','completed','failed','cancelled')"
    )
