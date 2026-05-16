from pydantic import BaseModel, ConfigDict
from typing import Optional, List, Dict, Any, Union
from uuid import UUID

TemplateSelection = Union[List[UUID], UUID]

class GenerateRequest(BaseModel):
    topic: str
    template_ids: Dict[str, TemplateSelection]
    image_enabled: bool = False

class ImproveRequest(BaseModel):
    input_content: str
    template_ids: Dict[str, TemplateSelection]
    improvement_goals: Optional[TemplateSelection] = None

class RefineRequest(BaseModel):
    instruction: str
    image_enabled: bool = False

class RegenerateImageRequest(BaseModel):
    visual_guidelines_template_id: UUID

class ContentResponse(BaseModel):
    id: UUID
    mode: str
    topic: Optional[str]
    input_content: Optional[str]
    generated_content: Optional[str]
    explanation: Optional[str]
    evaluation_results: Optional[List[Dict[str, Any]]]
    template_ids: Optional[Dict[str, Union[str, List[str]]]]
    image_paths: Optional[List[str]]
    pinned: bool

    model_config = ConfigDict(from_attributes=True)
