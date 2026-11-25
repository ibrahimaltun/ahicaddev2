import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from sqlalchemy import text

from app.core.config import settings, _DEV_JWT_SECRET
from app.db.session import engine

from app.api.v1.auth import router as auth_router
from app.api.v1.cart import router as cart_router
from app.api.v1.categories import router as categories_router
from app.api.v1.orders import router as orders_router
from app.api.v1.products import router as products_router
from app.api.v1.seller_applications import router as seller_applications_router
from app.api.v1.admin import router as admin_router
from app.api.v1.uploads import (
    MEDIA_PUBLIC_PREFIX,
    resolve_uploads_root,
    router as uploads_router,
)

startup_logger = logging.getLogger("ahicadde.startup")


# ── K2: Başlangıç güvenlik kontrolü ─────────────────────────────────────────
@asynccontextmanager
async def lifespan(app: FastAPI):
    if settings.jwt_secret == _DEV_JWT_SECRET:
        startup_logger.critical(
            "⚠️  KRİTİK GÜVENLİK UYARISI: JWT_SECRET varsayılan dev değerinde! "
            "Üretim ortamında mutlaka değiştirin. "
            "Güvenli değer üretmek için: "
            "python -c \"import secrets; print(secrets.token_hex(32))\""
        )
    yield


app = FastAPI(
    title="Ahicadde",
    version="0.1.0",
    lifespan=lifespan,
)

# ── K1: CORS Middleware ──────────────────────────────────────────────────────
# İzin verilen origin'ler .env / .env.prod'daki CORS_ORIGINS değişkeninden
# gelir (virgülle ayrılmış). Üretimde alan adınızı eklemeyi unutmayın.
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization", "X-Requested-With"],
    expose_headers=["X-Total-Count"],
)

app.include_router(auth_router, prefix="/api/v1")
app.include_router(cart_router, prefix="/api/v1")
app.include_router(categories_router, prefix="/api/v1")
app.include_router(orders_router, prefix="/api/v1")
app.include_router(products_router, prefix="/api/v1")
app.include_router(seller_applications_router, prefix="/api/v1")
app.include_router(admin_router, prefix="/api/v1")
app.include_router(uploads_router, prefix="/api/v1")

# ── K3: Güvenli medya sunumu ─────────────────────────────────────────────────
# StaticFiles yerine özel route: path traversal koruması + güvenlik başlıkları.
# Ürün görselleri herkese açık (e-ticaret gereksinimi) ama dosya sistemi
# dışına çıkma girişimleri 404 ile engellenir.
_uploads_root = resolve_uploads_root()
_uploads_root.mkdir(parents=True, exist_ok=True)


@app.get(f"{MEDIA_PUBLIC_PREFIX}/{{file_path:path}}", include_in_schema=False)
async def serve_media(file_path: str):
    """Yüklenen görselleri güvenli biçimde sunar.

    - Path traversal koruması: istenen yol uploads kök dizini dışına çıkamaz.
    - X-Content-Type-Options: nosniff — tarayıcı MIME sniffing'i devre dışı.
    - Cache-Control: immutable — uuid dosya adları değişmeyeceğinden uzun önbellek.
    """
    try:
        full_path = (_uploads_root / file_path).resolve()
        # Çözümlenen yol uploads kök dizini altında mı?
        full_path.relative_to(_uploads_root.resolve())
    except (ValueError, OSError):
        raise HTTPException(status_code=404, detail="Not found")

    if not full_path.is_file():
        raise HTTPException(status_code=404, detail="Not found")

    return FileResponse(
        full_path,
        headers={
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "public, max-age=31536000, immutable",
        },
    )


@app.get("/")
async def root():
    return {
        "name": "Ahicadde",
        "status": "running",
    }


@app.get("/health")
async def health():
    return {
        "status": "healthy",
    }


@app.get("/health/db")
async def database_health():
    try:
        with engine.connect() as connection:
            result = connection.execute(text("SELECT 1"))
            value = result.scalar()
    except Exception:
        return JSONResponse(
            status_code=503,
            content={
                "database": "unavailable",
            },
        )

    return {
        "database": "connected",
        "result": value,
    }
