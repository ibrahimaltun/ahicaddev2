from pathlib import Path

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parents[2]

# Üretim ortamında bırakılmaması gereken varsayılan dev secret.
_DEV_JWT_SECRET = "dev-only-change-this-secret"


class Settings(BaseSettings):
    database_url: str

    jwt_secret: str
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 30
    refresh_token_expire_days: int = 14

    # ── K1: CORS ─────────────────────────────────────────────────────────────
    # İzin verilen frontend origin'leri (virgülle ayrılmış).
    # Üretimde .env.prod'a alan adınızı ekleyin, örn.:
    #   CORS_ORIGINS=https://ahicadde.com,https://www.ahicadde.com
    cors_origins: str = "http://localhost:3000,http://localhost:3100"

    # Rate limit altyapisi:
    # - "memory": tek proseslik kurulumlar icin bellek-ici limiter.
    # - "redis": coklu proses/makine kurulumlarinda paylasik limiter.
    #   redis paketi/sunucusu erisilemezse otomatik bellek-ici moda duser.
    rate_limit_backend: str = "memory"
    redis_url: str = "redis://localhost:6379/0"

    # Ters proxy arkasinda X-Forwarded-For okuma politikasi.
    # Varsayilan kapali: istemciler baslik uzerinden IP taklidi yapamaz.
    # Ters proxy arkasinda acilirken, guvenilir proxy IP'leri virgullu
    # liste olarak verilir (tek IP veya CIDR, orn. "10.0.0.0/8,127.0.0.1").
    trust_proxy_headers: bool = False
    trusted_proxies: str = ""

    payment_iban: str = "TR00 0000 0000 0000 0000 0000 0000"
    payment_receiver: str = "Ahicadde Ödemeleri"

    # Urun gorselleri dosya dizininde tutulur; DB'de sadece URL saklanir.
    # Goreceli yol verilirse backend dizinine (BASE_DIR) gore cozulur.
    uploads_dir: str = "uploads"
    max_upload_size_mb: int = 5

    # E-posta dogrulama / sifre sifirlama
    frontend_url: str = "http://localhost:3100"
    email_backend: str = "console"  # "console" | "smtp"
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    email_from: str = "no-reply@ahicadde.local"
    email_verification_expire_hours: int = 24
    password_reset_expire_minutes: int = 60

    # ── K2: JWT secret doğrulaması ───────────────────────────────────────────
    @field_validator("jwt_secret")
    @classmethod
    def validate_jwt_secret(cls, v: str) -> str:
        # Dev modundaki varsayılan değer hariç üretimde en az 32 karakter zorunlu
        if v != _DEV_JWT_SECRET and len(v) < 32:
            raise ValueError(
                "JWT_SECRET en az 32 karakter olmalidir. "
                "Guvenli bir deger uretmek icin: "
                "python -c \"import secrets; print(secrets.token_hex(32))\""
            )
        return v

    @property
    def cors_origins_list(self) -> list[str]:
        """CORS_ORIGINS virgülle ayrılmış stringi listeye çevirir."""
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    model_config = SettingsConfigDict(
        env_file=BASE_DIR.parent / ".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )


settings = Settings()
