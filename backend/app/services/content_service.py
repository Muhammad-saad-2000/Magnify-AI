from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy import or_, and_
from app.models.all import ContentEntry, Template, User, UserSettings
from app.schemas.content import GenerateRequest, ImproveRequest
from app.agents.graph import graph
from uuid import UUID
import json
from fastapi import HTTPException

class ContentService:
    @staticmethod
    def flatten_template_ids(template_ids: dict):
        ids = []
        for value in template_ids.values():
            if isinstance(value, list):
                ids.extend(value)
            else:
                ids.append(value)
        return ids

    @staticmethod
    def format_improvement_topic(improvement_goal_names: list[str]):
        if improvement_goal_names:
            return ", ".join(improvement_goal_names)
        return "Improved Content"

    @staticmethod
    def get_selected_template_ids(req):
        template_ids = dict(getattr(req, "template_ids", {}) or {})
        improvement_goals = getattr(req, "improvement_goals", None)
        if improvement_goals:
            template_ids["improvement_goals"] = improvement_goals
        return template_ids

    @staticmethod
    def serialize_template_ids(template_ids: dict):
        serialized = {}
        for key, value in template_ids.items():
            if isinstance(value, list):
                serialized[key] = [str(item) for item in value]
            else:
                serialized[key] = str(value)
        return serialized

    @staticmethod
    async def build_initial_state(db: AsyncSession, mode: str, req, settings: UserSettings, user: User):
        # Fetch selected templates
        selected_template_ids = ContentService.get_selected_template_ids(req)
        template_ids = ContentService.flatten_template_ids(selected_template_ids)
        result = await db.execute(
            select(Template).where(
                or_(
                    and_(
                        Template.id.in_(template_ids),
                        or_(Template.user_id == user.id, Template.user_id == None)
                    ),
                    and_(
                        Template.source_template_id.in_(template_ids),
                        Template.user_id == user.id
                    )
                )
            )
        )
        templates = result.scalars().all()
        customized_default_ids = {
            t.source_template_id
            for t in templates
            if t.user_id == user.id and t.source_template_id
        }
        templates = [
            t
            for t in templates
            if t.user_id is not None or t.id not in customized_default_ids
        ]
        
        system_prompt = "You are an expert AI content creator. Follow these guidelines:\n\n"
        rubrics = []
        visual_prompt = ""
        improvement_goal_names = []
        
        for t in templates:
            if t.kind == "visual_guidelines":
                visual_prompt += t.template + "\n"
                continue

            if t.evaluation_rubrics:
                for idx, criteria in enumerate(t.evaluation_rubrics):
                    rubrics.append({
                        "name": f"{t.kind} - Rubric {idx+1}",
                        "criteria": criteria
                    })

            system_prompt += f"--- {t.kind.upper()} ({t.name}) ---\n"
            system_prompt += f"{t.template}\n"
            if t.excerpts:
                system_prompt += "Examples:\n"
                for ex in t.excerpts:
                    system_prompt += f"- {ex}\n"
            system_prompt += "\n"

            if t.kind == "improvement_goals":
                improvement_goal_names.append(t.name)

        state = {
            "mode": mode,
            "topic": getattr(req, "topic", "") if mode == "generation" else ContentService.format_improvement_topic(improvement_goal_names),
            "input_content": getattr(req, "input_content", ""),
            "system_prompt": system_prompt,
            "rubrics": rubrics,
            "max_iterations": settings.max_eval_iterations,
            "content_model": settings.content_model,
            "rubric_model": settings.rubric_model,
            "image_model": settings.image_model,
            "image_enabled": mode == "generation" and getattr(req, "image_enabled", False),
            "visual_prompt_context": visual_prompt,
            "image_prompt": "",
            "current_draft": "",
            "iteration": 0,
            "evaluation_results": [],
            "final_content": "",
            "explanation": "",
            "image_paths": []
        }
        return state

    @staticmethod
    async def save_content_entry(db: AsyncSession, state: dict, req, template_ids: dict, user: User):
        entry = ContentEntry(
            user_id=user.id,
            mode=state["mode"],
            topic=state["topic"],
            input_content=state["input_content"],
            generated_content=state.get("final_content", state.get("current_draft")),
            explanation=state.get("explanation", ""),
            evaluation_results=state.get("evaluation_results", []),
            template_ids=ContentService.serialize_template_ids(template_ids),
            image_paths=state.get("image_paths", []),
            iteration_count=state.get("iteration", 0)
        )
        db.add(entry)
        await db.commit()
        await db.refresh(entry)
        return entry
