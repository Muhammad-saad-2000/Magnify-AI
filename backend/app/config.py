from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    database_url: str = "postgresql+asyncpg://user:password@localhost:5433/magnifyai"
    gemini_api_key: str = ""
    auth_secret_key: str = "change-me-in-production"
    auth_token_expire_minutes: int = 60 * 24 * 7

    model_config = SettingsConfigDict(env_file=".env")

settings = Settings()
