"""Varsayilan urun kategorileri katalogu ve idempotent cozumleme yardimcisi.

Frontend'deki urun girisi formu ve seed script'i ayni kategori listesini
paylasir. Veritabaninda henuz olusturulmamis bir varsayilan kategori slug'i
gelirse, musteri urun gonderimi sirasinda otomatik olusturulur.
"""
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.category import Category

DEFAULT_PRODUCT_CATEGORIES: tuple[tuple[str, str], ...] = (
    ("El Yapımı Yapay Çiçekler", "el-yapimi-yapay-cicekler"),
    ("Buket Çiçekler", "buket-cicekler"),
    ("Saksı Bitkileri", "saksi-bitkileri"),
    ("Çelenk & Özel Gün", "celenk-ozel-gun"),
)

DEFAULT_PRODUCT_CATEGORY_MAP: dict[str, str] = {
    slug: name for name, slug in DEFAULT_PRODUCT_CATEGORIES
}


def resolve_customer_category(
    db: Session,
    *,
    category_id: int | None = None,
    category_slug: str | None = None,
) -> Category | None:
    """Musteri urun girisi icin kategoriyi ID veya slug ile cozumler.

    - ``category_id`` verilmissse yalnizca mevcut kaydi arar.
    - ``category_slug`` verilmissse DB'de arar; yoksa ve slug yerlesik
      katalogda tanimliysa yaris durumuna dayanikli sekilde olusturur.
    """
    if category_id is not None:
        return db.get(Category, category_id)

    if not category_slug:
        return None

    normalized_slug = category_slug.strip().lower()
    existing = db.scalar(
        select(Category).where(Category.slug == normalized_slug)
    )

    if existing is not None:
        return existing

    default_name = DEFAULT_PRODUCT_CATEGORY_MAP.get(normalized_slug)

    if default_name is None:
        return None

    category = Category(name=default_name, slug=normalized_slug)

    try:
        with db.begin_nested():
            db.add(category)
            db.flush()
    except IntegrityError:
        return db.scalar(
            select(Category).where(Category.slug == normalized_slug)
        )

    return category
