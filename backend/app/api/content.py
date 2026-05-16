from fastapi import APIRouter, Depends, Request
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import or_, and_
from app.database import AsyncSessionLocal, get_db
from app.auth import decode_access_token, get_current_user
from app.models.all import User
from app.schemas.content import GenerateRequest, ImproveRequest, RefineRequest, RegenerateImageRequest
from app.services.content_service import ContentService
from app.services.settings_service import SettingsService
from app.agents.graph import graph
from app.agents.nodes import generate_image_prompt, generate_image
import json
import uuid

router = APIRouter(prefix="/api/content", tags=["Content"])


async def get_stream_user(db: AsyncSession, request: Request):
    from sqlalchemy.future import select

    authorization = request.headers.get("authorization", "")
    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise ValueError("Authentication required")
    payload = decode_access_token(token)
    result = await db.execute(select(User).where(User.id == uuid.UUID(payload["sub"])))
    user = result.scalars().first()
    if not user:
        raise ValueError("User not found")
    return user

async def stream_graph(state: dict, db: AsyncSession, req, template_ids: dict):
    # Process graph using stream_mode custom
    try:
        final_state = state.copy()
        async for event in graph.astream(state, stream_mode="custom"):
            yield f"data: {json.dumps(event)}\n\n"
        
        # We need the final state to save to DB, since stream_mode=custom only yields custom events.
        # Actually, if we use stream_mode=["values", "custom"], we can get state updates too.
        # For simplicity, let's just invoke it first, OR use stream_mode=["updates", "custom"].
        # Actually, let's just use astream with values and custom.
        
        # Re-run is not good. We should gather state from 'values' stream.
    except Exception as e:
        yield f"data: {json.dumps({'type': 'error', 'message': str(e)})}\n\n"
        return
        
@router.post("/generate")
async def generate_content(req: GenerateRequest, request: Request):
    async def event_generator():
        async with AsyncSessionLocal() as db:
            try:
                current_user = await get_stream_user(db, request)
                settings = await SettingsService.get_settings(db, current_user)
                state = await ContentService.build_initial_state(db, "generation", req, settings, current_user)
                final_state = None
                # stream_mode multiple returns a tuple of (stream_mode, chunk)
                async for stream_type, chunk in graph.astream(state, stream_mode=["values", "custom"]):
                    if stream_type == "custom":
                        yield f"data: {json.dumps(chunk)}\n\n"
                    elif stream_type == "values":
                        final_state = chunk
                
                if final_state:
                    entry = await ContentService.save_content_entry(
                        db,
                        final_state,
                        req,
                        ContentService.get_selected_template_ids(req),
                        current_user,
                    )
                    yield f"data: {json.dumps({'type': 'done', 'content_id': str(entry.id)})}\n\n"
            except Exception as e:
                yield f"data: {json.dumps({'type': 'error', 'message': str(e)})}\n\n"
    
    return StreamingResponse(event_generator(), media_type="text/event-stream")

@router.post("/improve")
async def improve_content(req: ImproveRequest, request: Request):
    async def event_generator():
        async with AsyncSessionLocal() as db:
            try:
                current_user = await get_stream_user(db, request)
                settings = await SettingsService.get_settings(db, current_user)
                state = await ContentService.build_initial_state(db, "improvement", req, settings, current_user)
                final_state = None
                async for stream_type, chunk in graph.astream(state, stream_mode=["values", "custom"]):
                    if stream_type == "custom":
                        yield f"data: {json.dumps(chunk)}\n\n"
                    elif stream_type == "values":
                        final_state = chunk
                
                if final_state:
                    entry = await ContentService.save_content_entry(
                        db,
                        final_state,
                        req,
                        ContentService.get_selected_template_ids(req),
                        current_user,
                    )
                    yield f"data: {json.dumps({'type': 'done', 'content_id': str(entry.id)})}\n\n"
            except Exception as e:
                yield f"data: {json.dumps({'type': 'error', 'message': str(e)})}\n\n"
    
    return StreamingResponse(event_generator(), media_type="text/event-stream")

@router.get("/{content_id}")
async def get_content(content_id: str, current_user: User = Depends(get_current_user)):
    async with AsyncSessionLocal() as db:
        from sqlalchemy.future import select
        from app.models.all import ContentEntry
        result = await db.execute(select(ContentEntry).where(ContentEntry.id == content_id, ContentEntry.user_id == current_user.id))
        entry = result.scalars().first()
        if not entry:
            from fastapi import HTTPException
            raise HTTPException(status_code=404, detail="Content not found")
        
        # Pydantic schema expects a dictionary, we can just return the SQLAlchemy model directly in FastAPI
        # if the endpoint has response_model, but here we'll just return it.
        return entry

@router.post("/refine/{content_id}")
async def refine_content(content_id: str, req: RefineRequest, request: Request):
    async def event_generator():
        async with AsyncSessionLocal() as db:
            from sqlalchemy.future import select
            from app.models.all import ContentEntry, Template
            
            try:
                current_user = await get_stream_user(db, request)
                result = await db.execute(select(ContentEntry).where(ContentEntry.id == content_id, ContentEntry.user_id == current_user.id))
                parent_entry = result.scalars().first()
                if not parent_entry:
                    yield f"data: {json.dumps({'type': 'error', 'message': 'Content not found'})}\n\n"
                    return

                settings = await SettingsService.get_settings(db, current_user)
                visual_context = parent_entry.generated_content or ""
                visual_guidelines_id = (parent_entry.template_ids or {}).get("visual_guidelines")
                if isinstance(visual_guidelines_id, list):
                    visual_guidelines_id = visual_guidelines_id[0] if visual_guidelines_id else None
                if visual_guidelines_id:
                    template_result = await db.execute(
                        select(Template).where(
                            Template.id == uuid.UUID(visual_guidelines_id),
                            Template.kind == "visual_guidelines",
                            or_(Template.user_id == current_user.id, Template.user_id == None),
                        )
                    )
                    visual_template = template_result.scalars().first()
                    if visual_template:
                        visual_context = visual_template.template
                
                # Form state based on parent content
                state = {
                    "mode": "refinement",
                    "topic": req.instruction,
                    "input_content": "",
                    "system_prompt": f"You are refining a piece of content. Here is the original draft you produced:\n{parent_entry.generated_content}\n\nThe user now requests the following refinement: {req.instruction}",
                    "rubrics": [{"name": "Refinement Check", "criteria": req.instruction}],
                    "max_iterations": settings.max_eval_iterations,
                    "content_model": settings.content_model,
                    "rubric_model": settings.rubric_model,
                    "image_model": settings.image_model,
                    "image_enabled": parent_entry.mode != "improvement" and req.image_enabled,
                    "visual_prompt_context": visual_context,
                    "image_prompt": "",
                    "current_draft": "",
                    "iteration": 0,
                    "evaluation_results": [],
                    "final_content": "",
                    "explanation": "",
                    "image_paths": []
                }
                final_state = None
                async for stream_type, chunk in graph.astream(state, stream_mode=["values", "custom"]):
                    if stream_type == "custom":
                        yield f"data: {json.dumps(chunk)}\n\n"
                    elif stream_type == "values":
                        final_state = chunk
                
                if final_state:
                    # Save as a child entry
                    entry = ContentEntry(
                        user_id=current_user.id,
                        mode="refinement",
                        topic=req.instruction,
                        input_content=parent_entry.generated_content,
                        generated_content=final_state.get("final_content", final_state.get("current_draft")),
                        explanation=final_state.get("explanation", ""),
                        evaluation_results=final_state.get("evaluation_results", []),
                        template_ids=parent_entry.template_ids,
                        image_paths=final_state.get("image_paths", []),
                        iteration_count=final_state.get("iteration", 0),
                        parent_id=parent_entry.id
                    )
                    db.add(entry)
                    await db.commit()
                    yield f"data: {json.dumps({'type': 'done', 'content_id': str(entry.id)})}\n\n"
            except Exception as e:
                yield f"data: {json.dumps({'type': 'error', 'message': str(e)})}\n\n"
    
    return StreamingResponse(event_generator(), media_type="text/event-stream")

@router.post("/image/{content_id}")
async def regenerate_image(content_id: str, req: RegenerateImageRequest, request: Request):
    async def event_generator():
        async with AsyncSessionLocal() as db:
            from sqlalchemy.future import select
            from app.models.all import ContentEntry, Template
            try:
                current_user = await get_stream_user(db, request)
                parent_result = await db.execute(select(ContentEntry).where(ContentEntry.id == content_id, ContentEntry.user_id == current_user.id))
                parent_entry = parent_result.scalars().first()
                if not parent_entry:
                    yield f"data: {json.dumps({'type': 'error', 'message': 'Content not found'})}\n\n"
                    return
                if parent_entry.mode == "improvement" or not parent_entry.image_paths:
                    yield f"data: {json.dumps({'type': 'error', 'message': 'Image regeneration is only available for generated content with images'})}\n\n"
                    return

                template_result = await db.execute(
                    select(Template).where(
                        Template.kind == "visual_guidelines",
                        or_(
                            and_(
                                Template.id == req.visual_guidelines_template_id,
                                or_(Template.user_id == current_user.id, Template.user_id == None),
                            ),
                            and_(
                                Template.source_template_id == req.visual_guidelines_template_id,
                                Template.user_id == current_user.id,
                            ),
                        ),
                    )
                )
                templates = template_result.scalars().all()
                template = next((t for t in templates if t.source_template_id), None) or next(iter(templates), None)
                if not template:
                    yield f"data: {json.dumps({'type': 'error', 'message': 'Visual guide template not found'})}\n\n"
                    return

                settings = await SettingsService.get_settings(db, current_user)
                pending_events = []
                def writer(chunk):
                    pending_events.append(chunk)
                state = {
                    "mode": "generation",
                    "topic": parent_entry.topic or "",
                    "input_content": parent_entry.input_content or "",
                    "system_prompt": "",
                    "rubrics": [],
                    "max_iterations": 0,
                    "content_model": settings.content_model,
                    "rubric_model": settings.rubric_model,
                    "image_model": settings.image_model,
                    "image_enabled": True,
                    "visual_prompt_context": template.template,
                    "image_prompt": "",
                    "current_draft": parent_entry.generated_content or "",
                    "iteration": parent_entry.iteration_count or 0,
                    "evaluation_results": parent_entry.evaluation_results or [],
                    "final_content": parent_entry.generated_content or "",
                    "explanation": parent_entry.explanation or "",
                    "image_paths": [],
                }
                prompt_result = generate_image_prompt(state, writer)
                state = {**state, **prompt_result}
                result = generate_image(state, writer)
                for chunk in pending_events:
                    yield f"data: {json.dumps(chunk)}\n\n"
                image_paths = result.get("image_paths", [])
                if not image_paths:
                    yield f"data: {json.dumps({'type': 'error', 'message': 'Image regeneration did not return an image'})}\n\n"
                    return

                entry = ContentEntry(
                    user_id=current_user.id,
                    mode="generation",
                    topic=parent_entry.topic,
                    input_content=parent_entry.input_content,
                    generated_content=parent_entry.generated_content,
                    explanation=parent_entry.explanation,
                    evaluation_results=parent_entry.evaluation_results,
                    template_ids={
                        **(parent_entry.template_ids or {}),
                        "visual_guidelines": str(req.visual_guidelines_template_id),
                    },
                    image_paths=image_paths,
                    iteration_count=parent_entry.iteration_count,
                    parent_id=parent_entry.id
                )
                db.add(entry)
                await db.commit()
                yield f"data: {json.dumps({'type': 'done', 'content_id': str(entry.id)})}\n\n"
            except Exception as e:
                yield f"data: {json.dumps({'type': 'error', 'message': str(e)})}\n\n"

    return StreamingResponse(event_generator(), media_type="text/event-stream")

@router.get("")
async def list_content(page: int = 1, limit: int = 10, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    from sqlalchemy.future import select
    from app.models.all import ContentEntry
    offset = (page - 1) * limit
    result = await db.execute(
        select(ContentEntry)
        .where(ContentEntry.user_id == current_user.id)
        .order_by(ContentEntry.pinned.desc(), ContentEntry.created_at.desc())
        .offset(offset).limit(limit)
    )
    return result.scalars().all()

@router.patch("/{content_id}/pin")
async def toggle_pin(content_id: str, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    from sqlalchemy.future import select
    from app.models.all import ContentEntry
    from fastapi import HTTPException
    
    result = await db.execute(select(ContentEntry).where(ContentEntry.id == content_id, ContentEntry.user_id == current_user.id))
    entry = result.scalars().first()
    if not entry:
        raise HTTPException(status_code=404, detail="Content not found")
        
    entry.pinned = not entry.pinned
    await db.commit()
    await db.refresh(entry)
    return entry

@router.delete("/{content_id}")
async def delete_content(content_id: str, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    from sqlalchemy.future import select
    from app.models.all import ContentEntry
    from fastapi import HTTPException
    
    result = await db.execute(select(ContentEntry).where(ContentEntry.id == content_id, ContentEntry.user_id == current_user.id))
    entry = result.scalars().first()
    if not entry:
        raise HTTPException(status_code=404, detail="Content not found")
        
    await db.delete(entry)
    await db.commit()
    return {"status": "deleted"}

@router.post("/{content_id}/copy")
async def copy_content(content_id: str, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    from sqlalchemy.future import select
    from app.models.all import ContentEntry
    from fastapi import HTTPException
    
    result = await db.execute(select(ContentEntry).where(ContentEntry.id == content_id, ContentEntry.user_id == current_user.id))
    entry = result.scalars().first()
    if not entry:
        raise HTTPException(status_code=404, detail="Content not found")
        
    new_entry = ContentEntry(
        user_id=current_user.id,
        mode=entry.mode,
        topic=entry.topic,
        input_content=entry.input_content,
        generated_content=entry.generated_content,
        explanation=entry.explanation,
        evaluation_results=entry.evaluation_results,
        template_ids=entry.template_ids,
        image_paths=entry.image_paths,
        iteration_count=entry.iteration_count
    )
    db.add(new_entry)
    await db.commit()
    await db.refresh(new_entry)
    return new_entry
@router.get("/{content_id}/download")
async def download_content(content_id: str, db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    from sqlalchemy.future import select
    from app.models.all import ContentEntry
    from fastapi import HTTPException
    from fastapi.responses import StreamingResponse
    import io
    import zipfile
    import os
    
    result = await db.execute(select(ContentEntry).where(ContentEntry.id == content_id, ContentEntry.user_id == current_user.id))
    entry = result.scalars().first()
    if not entry:
        raise HTTPException(status_code=404, detail="Content not found")
        
    zip_buffer = io.BytesIO()
    with zipfile.ZipFile(zip_buffer, "w", zipfile.ZIP_DEFLATED) as zip_file:
        # Add the text content
        text_filename = f"{entry.topic[:30].replace(' ', '_') if entry.topic else 'content'}_{entry.id}.txt"
        zip_file.writestr(text_filename, entry.generated_content or "")
        
        # Add explanation
        if entry.explanation:
            zip_file.writestr("explanation.txt", entry.explanation)
            
        # Add images
        if entry.image_paths:
            for i, img_path in enumerate(entry.image_paths):
                if os.path.exists(img_path):
                    ext = os.path.splitext(img_path)[1]
                    zip_file.write(img_path, f"image_{i+1}{ext}")
                    
    zip_buffer.seek(0)
    
    return StreamingResponse(
        zip_buffer,
        media_type="application/zip",
        headers={
            "Content-Disposition": f"attachment; filename=magnify_content_{entry.id}.zip"
        }
    )
