from google import genai
from pydantic import BaseModel
from typing import List, Dict, Any
from app.config import settings
from app.agents.state import ContentGenState
from langgraph.types import StreamWriter
import json

client = genai.Client(api_key=settings.gemini_api_key)

class RubricEvalResult(BaseModel):
    passed: bool
    feedback: str

class DraftResult(BaseModel):
    content: str

class ImagePromptResult(BaseModel):
    prompt: str

DEFAULT_CONTENT_MODEL = "gemini-flash-latest"
DEFAULT_RUBRIC_MODEL = "gemini-flash-latest"
DEFAULT_IMAGE_MODEL = "gemini-3.1-flash-image-preview"

def generate_structured_draft(prompt: str, model: str) -> str:
    response = client.models.generate_content(
        model=model,
        contents=prompt,
        config={"response_mime_type": "application/json", "response_schema": DraftResult}
    )
    result_json = json.loads(response.text)
    return result_json.get("content", "").strip()

def generate_structured_image_prompt(prompt: str, model: str) -> str:
    response = client.models.generate_content(
        model=model,
        contents=prompt,
        config={"response_mime_type": "application/json", "response_schema": ImagePromptResult}
    )
    result_json = json.loads(response.text)
    return result_json.get("prompt", "").strip()

def generate_draft(state: ContentGenState, writer: StreamWriter):
    writer({"type": "custom", "data": {"type": "step", "name": "generate_draft", "status": "running"}})
    
    prompt = state["system_prompt"]
    if state["mode"] == "generation":
        prompt += (
            f"\n\nTopic to write about: {state['topic']}"
            "\n\nReturn JSON with a single field named content containing only the final written content."
            " Do not include image prompts, image-generation directions, commentary, alternatives, or examples."
        )
    else:
        goal_label = f" ({state['topic']})" if state["topic"] else ""
        prompt += (
            "\n\nUse the selected improvement goal template data above as the rewrite brief, including template content and examples"
            f"{goal_label}."
            "\n\nImprove this content while preserving the original meaning:"
            f"\n{state['input_content']}"
            "\n\nReturn JSON with a single field named content containing exactly one improved version."
            " Do not include explanations, examples, alternatives, or multiple refinement options."
        )

    try:
        content = generate_structured_draft(prompt, state.get("content_model", DEFAULT_CONTENT_MODEL))
        writer({"type": "custom", "data": {"type": "step", "name": "generate_draft", "status": "passed"}})
        return {"current_draft": content, "iteration": 0}
    except Exception as e:
        writer({"type": "custom", "data": {"type": "step", "name": "generate_draft", "status": "failed", "error": str(e)}})
        raise

def evaluate(state: ContentGenState, writer: StreamWriter):
    if not state["rubrics"]:
        return {"evaluation_results": []}

    iteration = state.get("iteration", 0) + 1
    writer({"type": "custom", "data": {"type": "step", "name": f"evaluate_iter_{iteration}", "status": "running"}})
    
    results = []
    all_passed = True
    
    for rubric in state["rubrics"]:
        writer({"type": "custom", "data": {"type": "rubric_check", "rubric": rubric["name"], "status": "checking", "iteration": iteration}})
        
        eval_prompt = f"""
        Evaluate the following content against the provided rubric criteria.
        Content:
        {state['current_draft']}
        
        Rubric Name: {rubric['name']}
        Criteria: {rubric['criteria']}
        
        Respond with a JSON object containing "passed" (boolean) and "feedback" (string, if failed, explain why and how to fix it).
        """
        try:
            response = client.models.generate_content(
                model=state.get("rubric_model", DEFAULT_RUBRIC_MODEL),
                contents=eval_prompt,
                config={"response_mime_type": "application/json", "response_schema": RubricEvalResult}
            )
            
            # The SDK parses it if schema is provided, or we can just parse the text.
            result_json = json.loads(response.text)
            passed = result_json.get("passed", False)
            feedback = result_json.get("feedback", "")
            
            results.append({
                "iteration": iteration,
                "name": rubric["name"],
                "passed": passed,
                "feedback": feedback
            })
            
            writer({"type": "custom", "data": {"type": "rubric_check", "rubric": rubric["name"], "status": "passed" if passed else "failed", "feedback": feedback, "iteration": iteration}})
            
            if not passed:
                all_passed = False
                
        except Exception as e:
            results.append({"iteration": iteration, "name": rubric["name"], "passed": False, "feedback": f"Error: {str(e)}"})
            all_passed = False
            writer({"type": "custom", "data": {"type": "rubric_check", "rubric": rubric["name"], "status": "failed", "feedback": str(e), "iteration": iteration}})

    writer({"type": "custom", "data": {"type": "step", "name": f"evaluate_iter_{iteration}", "status": "passed" if all_passed else "failed"}})
    return {"evaluation_results": results, "iteration": iteration}

def refine_draft(state: ContentGenState, writer: StreamWriter):
    writer({"type": "custom", "data": {"type": "step", "name": "refine_draft", "status": "running", "iteration": state["iteration"]}})
    
    failed_rubrics = [r for r in state["evaluation_results"] if r["iteration"] == state["iteration"] and not r["passed"]]
    feedback_text = "\n".join([f"- {r['name']}: {r['feedback']}" for r in failed_rubrics])
    
    prompt = f"""
    {state['system_prompt']}
    
    You previously generated this draft:
    {state['current_draft']}
    
    However, it failed the following evaluations:
    {feedback_text}
    
    Please refine the draft to address these issues.
    Return JSON with a single field named content containing only the refined draft.
    Do not include image prompts, explanations, examples, alternatives, or multiple refinement options.
    """
    
    try:
        content = generate_structured_draft(prompt, state.get("content_model", DEFAULT_CONTENT_MODEL))
        writer({"type": "custom", "data": {"type": "step", "name": "refine_draft", "status": "passed", "iteration": state["iteration"]}})
        return {"current_draft": content}
    except Exception as e:
        writer({"type": "custom", "data": {"type": "step", "name": "refine_draft", "status": "failed", "error": str(e), "iteration": state["iteration"]}})
        raise

from google.genai import types
import mimetypes
import uuid
import os

def finalize(state: ContentGenState, writer: StreamWriter):
    writer({"type": "custom", "data": {"type": "step", "name": "finalize", "status": "running"}})
    if state["mode"] == "improvement":
        prompt = f"""
        Write a concise note for the user in 1-2 short sentences.
        Mention the main changes made and why they help, based on the selected improvement goal templates.

        Original Content: {state['input_content'][:1000]}...
        Improved Content: {state['current_draft'][:1000]}...
        """
    else:
        prompt = f"""
        You have generated a final piece of content. Write a short 1-2 sentence explanation of what was produced and (if applicable) what improvements were made during the iterations.
        
        Final Content: {state['current_draft'][:1000]}...
        """
    try:
        response = client.models.generate_content(model=state.get("content_model", DEFAULT_CONTENT_MODEL), contents=prompt)
        writer({"type": "custom", "data": {"type": "step", "name": "finalize", "status": "passed"}})
        return {"final_content": state["current_draft"], "explanation": response.text}
    except Exception as e:
        writer({"type": "custom", "data": {"type": "step", "name": "finalize", "status": "failed", "error": str(e)}})
        return {"final_content": state["current_draft"], "explanation": "Generated content successfully."}

def generate_image(state: ContentGenState, writer: StreamWriter):
    if not state.get("image_enabled"):
        return {"image_paths": []}
        
    writer({"type": "custom", "data": {"type": "step", "name": "generate_image", "status": "running"}})
    
    image_prompt = state.get("image_prompt", "")
    if not image_prompt:
        writer({"type": "custom", "data": {"type": "step", "name": "generate_image", "status": "failed", "error": "Image prompt was not generated."}})
        return {"image_paths": []}
    
    try:
        model = state.get("image_model", DEFAULT_IMAGE_MODEL)
        contents = [types.Content(role="user", parts=[types.Part.from_text(text=image_prompt)])]
        config = types.GenerateContentConfig(
            image_config = types.ImageConfig(aspect_ratio="1:1", image_size="1K"),
            response_modalities=["IMAGE", "TEXT"],
        )
        
        image_paths = []
        for chunk in client.models.generate_content_stream(model=model, contents=contents, config=config):
            if chunk.parts is None:
                continue
            if chunk.parts[0].inline_data and chunk.parts[0].inline_data.data:
                inline_data = chunk.parts[0].inline_data
                file_extension = mimetypes.guess_extension(inline_data.mime_type) or ".png"
                file_name = f"image_{uuid.uuid4()}{file_extension}"
                file_path = os.path.join("uploads", file_name)
                with open(file_path, "wb") as f:
                    f.write(inline_data.data)
                image_paths.append(file_path)
                
        writer({"type": "custom", "data": {"type": "step", "name": "generate_image", "status": "passed"}})
        return {"image_paths": image_paths}
    except Exception as e:
        writer({"type": "custom", "data": {"type": "step", "name": "generate_image", "status": "failed", "error": str(e)}})
        return {"image_paths": []}

def generate_image_prompt(state: ContentGenState, writer: StreamWriter):
    if not state.get("image_enabled"):
        return {"image_prompt": ""}

    writer({"type": "custom", "data": {"type": "step", "name": "generate_image_prompt", "status": "running"}})

    final_content = state.get("final_content") or state.get("current_draft", "")
    prompt = f"""
    Create a production-ready prompt for an AI image model.

    Visual guide:
    {state.get('visual_prompt_context', '').strip() or 'No visual guide was provided.'}

    Generated content:
    {final_content[:2000]}

    Requirements:
    - Return JSON with a single field named prompt.
    - The prompt must be specific, visual, and ready to send directly to an image generation model.
    - Incorporate the visual guide and the generated content.
    - Include subject, composition, style, lighting, mood, and any important brand or layout constraints.
    - Do not ask the image model to render long readable text unless the content explicitly requires it.
    - Do not include explanations, alternatives, markdown, or commentary.
    """

    try:
        image_prompt = generate_structured_image_prompt(prompt, state.get("content_model", DEFAULT_CONTENT_MODEL))
        writer({"type": "custom", "data": {"type": "step", "name": "generate_image_prompt", "status": "passed"}})
        return {"image_prompt": image_prompt}
    except Exception as e:
        writer({"type": "custom", "data": {"type": "step", "name": "generate_image_prompt", "status": "failed", "error": str(e)}})
        return {"image_prompt": ""}
