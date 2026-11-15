# backend/alembic/versions/0002_add_user_details.py
"""Add realistic user profile and policy underwriting fields.

Revision ID: 0002_add_user_details
Revises: 0001_initial
"""

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision = "0002_add_user_details"
down_revision = "0001_initial"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("users") as batch_op:
        batch_op.add_column(sa.Column("full_name", sa.String(), nullable=True))
        batch_op.add_column(sa.Column("phone", sa.String(), nullable=True))
        batch_op.add_column(sa.Column("dob", sa.Date(), nullable=True))
        batch_op.add_column(sa.Column("gender", sa.String(), nullable=True))
        batch_op.add_column(sa.Column("city", sa.String(), nullable=True))
        batch_op.add_column(sa.Column("state", sa.String(), nullable=True))
        batch_op.add_column(sa.Column("occupation", sa.String(), nullable=True))
        batch_op.add_column(sa.Column("annual_income", sa.Float(), nullable=True))
        batch_op.add_column(sa.Column("smoker", sa.Boolean(), nullable=True, server_default=sa.text("0")))
        batch_op.add_column(sa.Column("existing_conditions", sa.JSON(), nullable=True))
        batch_op.create_unique_constraint("uq_users_phone", ["phone"])


def downgrade():
    with op.batch_alter_table("users") as batch_op:
        batch_op.drop_constraint("uq_users_phone", type_="unique")
        batch_op.drop_column("existing_conditions")
        batch_op.drop_column("smoker")
        batch_op.drop_column("annual_income")
        batch_op.drop_column("occupation")
        batch_op.drop_column("state")
        batch_op.drop_column("city")
        batch_op.drop_column("gender")
        batch_op.drop_column("dob")
        batch_op.drop_column("phone")
        batch_op.drop_column("full_name")

