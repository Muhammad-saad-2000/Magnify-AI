from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from app.models.all import User, UserSettings
from app.schemas.settings import UserSettingsUpdate

DEFAULT_CONTENT_MODEL = "gemini-flash-latest"
DEFAULT_RUBRIC_MODEL = "gemini-flash-latest"
DEFAULT_IMAGE_MODEL = "gemini-3.1-flash-image-preview"

CONTENT_MODELS = {DEFAULT_CONTENT_MODEL, "gemini-pro-latest"}
RUBRIC_MODELS = {DEFAULT_RUBRIC_MODEL, "gemini-pro-latest"}
IMAGE_MODELS = {DEFAULT_IMAGE_MODEL, "gemini-3-pro-image-preview"}

LEGACY_MODEL_ALIASES = {
    "gemini-3-flash-preview": DEFAULT_CONTENT_MODEL,
}

class SettingsService:
    @staticmethod
    def normalize_settings(settings: UserSettings):
        settings.content_model = LEGACY_MODEL_ALIASES.get(settings.content_model, settings.content_model)
        settings.rubric_model = LEGACY_MODEL_ALIASES.get(settings.rubric_model, settings.rubric_model)

        if settings.content_model not in CONTENT_MODELS:
            settings.content_model = DEFAULT_CONTENT_MODEL
        if settings.rubric_model not in RUBRIC_MODELS:
            settings.rubric_model = DEFAULT_RUBRIC_MODEL
        if settings.image_model not in IMAGE_MODELS:
            settings.image_model = DEFAULT_IMAGE_MODEL

    @staticmethod
    async def get_settings(db: AsyncSession, user: User):
        result = await db.execute(select(UserSettings).where(UserSettings.user_id == user.id))
        settings = result.scalars().first()
        if not settings:
            settings = UserSettings(user_id=user.id)
            db.add(settings)
            await db.commit()
            await db.refresh(settings)
        else:
            original = (settings.content_model, settings.rubric_model, settings.image_model)
            SettingsService.normalize_settings(settings)
            if original != (settings.content_model, settings.rubric_model, settings.image_model):
                await db.commit()
                await db.refresh(settings)
        return settings

    @staticmethod
    async def update_settings(db: AsyncSession, settings_in: UserSettingsUpdate, user: User):
        settings = await SettingsService.get_settings(db, user)
        update_data = settings_in.model_dump(exclude_unset=True)
        for key, value in update_data.items():
            setattr(settings, key, value)
        SettingsService.normalize_settings(settings)
        await db.commit()
        await db.refresh(settings)
        return settings
