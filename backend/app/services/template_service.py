from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from uuid import UUID
from app.models.all import Template, User
from app.schemas.template import TemplateCreate, TemplateUpdate
from fastapi import HTTPException
from google import genai
from google.genai import types
from app.config import settings


class TemplateService:
    @staticmethod
    async def get_templates_by_kind(db: AsyncSession, kind: str, user: User):
        from sqlalchemy import or_
        result = await db.execute(
            select(Template).where(
                Template.kind == kind,
                or_(Template.user_id == user.id, Template.user_id == None)
            )
        )
        templates = result.scalars().all()
        customized_default_ids = {
            template.source_template_id
            for template in templates
            if template.user_id == user.id and template.source_template_id
        }
        return [
            template
            for template in templates
            if template.user_id is not None or template.id not in customized_default_ids
        ]

    @staticmethod
    async def get_template(db: AsyncSession, template_id: UUID, user: User):
        from sqlalchemy import or_
        result = await db.execute(
            select(Template).where(
                Template.id == template_id,
                or_(Template.user_id == user.id, Template.user_id == None)
            )
        )
        template = result.scalars().first()
        if not template:
            raise HTTPException(status_code=404, detail="Template not found")
        return template

    @staticmethod
    async def create_template(db: AsyncSession, template_in: TemplateCreate, user: User):
        db_template = Template(**template_in.model_dump(), user_id=user.id)
        db.add(db_template)
        await db.commit()
        await db.refresh(db_template)
        return db_template

    @staticmethod
    async def update_template(db: AsyncSession, template_id: UUID, template_in: TemplateUpdate, user: User):
        from sqlalchemy import or_

        result = await db.execute(
            select(Template).where(
                Template.id == template_id,
                or_(Template.user_id == user.id, Template.user_id == None)
            )
        )
        db_template = result.scalars().first()
        if not db_template:
            raise HTTPException(status_code=404, detail="Template not found")

        update_data = template_in.model_dump(exclude_unset=True)

        if db_template.user_id is None:
            result = await db.execute(
                select(Template).where(
                    Template.source_template_id == db_template.id,
                    Template.user_id == user.id
                )
            )
            user_template = result.scalars().first()
            if not user_template:
                user_template = Template(
                    user_id=user.id,
                    source_template_id=db_template.id,
                    kind=db_template.kind,
                    name=db_template.name,
                    template=db_template.template,
                    evaluation_rubrics=db_template.evaluation_rubrics,
                    excerpts=db_template.excerpts,
                )
                db.add(user_template)
            db_template = user_template

        for key, value in update_data.items():
            setattr(db_template, key, value)

        await db.commit()
        await db.refresh(db_template)
        return db_template

    @staticmethod
    async def delete_template(db: AsyncSession, template_id: UUID, user: User):
        result = await db.execute(
            select(Template).where(
                Template.id == template_id,
                Template.user_id == user.id
            )
        )
        db_template = result.scalars().first()
        if not db_template:
            raise HTTPException(status_code=404, detail="Template not found")
        await db.delete(db_template)
        await db.commit()

    @staticmethod
    async def generate_ai(template_text: str, kind: str) -> dict:
        if not settings.gemini_api_key:
            raise HTTPException(status_code=500, detail="Gemini API Key is not configured")

        client = genai.Client(api_key=settings.gemini_api_key)
        prompt = f"""You are an expert content marketer.
Given the following template definition, generate:
1. A list of clear, specific evaluation rubric criteria (each as a short statement) that can be used to judge whether generated content meets the template's requirements.
2. A list of short example excerpts (1-3 sentences each) that demonstrate the ideal style and tone described by the template.

Template Kind: {kind}
Template Content: {template_text}

Return a JSON object with keys "evaluation_rubrics" (array of strings) and "excerpts" (array of strings).
"""

        response_schema = types.Schema(
            type=types.Type.OBJECT,
            required=["evaluation_rubrics", "excerpts"],
            properties={
                "evaluation_rubrics": types.Schema(
                    type=types.Type.ARRAY,
                    items=types.Schema(type=types.Type.STRING),
                ),
                "excerpts": types.Schema(
                    type=types.Type.ARRAY,
                    items=types.Schema(type=types.Type.STRING),
                ),
            },
        )

        try:
            response = client.models.generate_content(
                model="gemini-3-flash-preview",
                contents=prompt,
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    response_schema=response_schema,
                ),
            )
            import json
            data = json.loads(response.text)
            return {
                "evaluation_rubrics": data.get("evaluation_rubrics", []),
                "excerpts": data.get("excerpts", []),
            }
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"Failed to generate AI content: {str(e)}")
