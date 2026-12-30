from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Shared configuration for all MapLead AI agents and FastAPI service."""

    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash"
    ai_service_port: int = 8000
    request_timeout_seconds: int = 15
    website_fetch_timeout_seconds: int = 10

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def gemini_configured(self) -> bool:
        return bool(self.gemini_api_key and self.gemini_api_key.strip())


@lru_cache
def get_settings() -> Settings:
    return Settings()
