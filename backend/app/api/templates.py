from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from typing import List
from uuid import UUID
from app.auth import get_current_user
from app.database import get_db
from app.models.all import User
from app.schemas.template import TemplateCreate, TemplateUpdate, TemplateResponse, GenerateAIRequest, GenerateAIResponse
from app.services.template_service import TemplateService

router = APIRouter(prefix="/api/templates", tags=["Templates"])

@router.get("", response_model=List[TemplateResponse])
async def list_templates(kind: str, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    return await TemplateService.get_templates_by_kind(db, kind, current_user)

@router.post("/generate-ai", response_model=GenerateAIResponse)
async def generate_ai(req: GenerateAIRequest, current_user: User = Depends(get_current_user)):
    result = await TemplateService.generate_ai(req.template, req.kind)
    return GenerateAIResponse(**result)

@router.get("/{template_id}", response_model=TemplateResponse)
async def get_template(template_id: UUID, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    return await TemplateService.get_template(db, template_id, current_user)

@router.post("", response_model=TemplateResponse)
async def create_template(template: TemplateCreate, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    return await TemplateService.create_template(db, template, current_user)

@router.put("/{template_id}", response_model=TemplateResponse)
async def update_template(template_id: UUID, template: TemplateUpdate, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    return await TemplateService.update_template(db, template_id, template, current_user)

@router.delete("/{template_id}")
async def delete_template(template_id: UUID, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    await TemplateService.delete_template(db, template_id, current_user)
    return {"status": "deleted"}
