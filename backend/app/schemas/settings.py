from pydantic import BaseModel, ConfigDict
from typing import Optional

class UserSettingsUpdate(BaseModel):
    max_eval_iterations: Optional[int] = None
    content_model: Optional[str] = None
    rubric_model: Optional[str] = None
    image_model: Optional[str] = None

class UserSettingsResponse(BaseModel):
    id: int
    max_eval_iterations: int
    content_model: str
    rubric_model: str
    image_model: str

    model_config = ConfigDict(from_attributes=True)
