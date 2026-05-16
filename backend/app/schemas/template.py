from pydantic import BaseModel, ConfigDict
from typing import Optional, List
from datetime import datetime
from uuid import UUID


class TemplateBase(BaseModel):
    kind: str
    name: str
    template: str
    evaluation_rubrics: Optional[List[str]] = None
    excerpts: Optional[List[str]] = None


class TemplateCreate(TemplateBase):
    pass


class TemplateUpdate(BaseModel):
    name: Optional[str] = None
    template: Optional[str] = None
    evaluation_rubrics: Optional[List[str]] = None
    excerpts: Optional[List[str]] = None


class TemplateResponse(TemplateBase):
    id: UUID
    user_id: Optional[UUID] = None
    source_template_id: Optional[UUID] = None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class GenerateAIRequest(BaseModel):
    template: str
    kind: str


class GenerateAIResponse(BaseModel):
    evaluation_rubrics: List[str]
    excerpts: List[str]
