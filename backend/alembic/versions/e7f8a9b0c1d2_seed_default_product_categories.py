"""seed default product categories

Revision ID: e7f8a9b0c1d2
Revises: d5e6f7a8b9c0
Create Date: 2026-12-07
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "e7f8a9b0c1d2"
down_revision: Union[str, Sequence[str], None] = "d5e6f7a8b9c0"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

DEFAULT_CATEGORIES: tuple[tuple[str, str], ...] = (
    ("El Yapımı Yapay Çiçekler", "el-yapimi-yapay-cicekler"),
    ("Buket Çiçekler", "buket-cicekler"),
    ("Saksı Bitkileri", "saksi-bitkileri"),
    ("Çelenk & Özel Gün", "celenk-ozel-gun"),
)


def upgrade() -> None:
    """Varsayilan urun kategorilerini idempotent olarak ekler."""
    bind = op.get_bind()
    categories_table = sa.table(
        "categories",
        sa.column("name", sa.String),
        sa.column("slug", sa.String),
    )

    for name, slug in DEFAULT_CATEGORIES:
        exists = bind.execute(
            sa.select(categories_table.c.slug).where(
                categories_table.c.slug == slug
            )
        ).scalar()

        if exists is None:
            bind.execute(
                categories_table.insert().values(name=name, slug=slug)
            )


def downgrade() -> None:
    """Eklenen varsayilan kategorileri yalnizca urunu olmayanlar icin temizler."""
    bind = op.get_bind()
    slugs = [slug for _, slug in DEFAULT_CATEGORIES]
    categories_table = sa.table(
        "categories",
        sa.column("id", sa.Integer),
        sa.column("slug", sa.String),
    )
    products_table = sa.table(
        "products",
        sa.column("category_id", sa.Integer),
    )

    used_ids = sa.select(products_table.c.category_id).where(
        products_table.c.category_id.is_not(None)
    )
    bind.execute(
        categories_table.delete().where(
            categories_table.c.slug.in_(slugs),
            categories_table.c.id.notin_(used_ids),
        )
    )
