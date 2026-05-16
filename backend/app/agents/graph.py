from langgraph.graph import StateGraph, END
from app.agents.state import ContentGenState
from app.agents.nodes import generate_draft, evaluate, refine_draft, finalize, generate_image_prompt, generate_image

def should_refine(state: ContentGenState):
    iteration = state.get("iteration", 0)
    max_iter = state.get("max_iterations", 3)
    current_results = [r for r in state.get("evaluation_results", []) if r["iteration"] == iteration]
    all_passed = all(r.get("passed", False) for r in current_results)
    
    if all_passed or iteration >= max_iter:
        return "finalize"
    return "refine_draft"

def should_generate_image(state: ContentGenState):
    if state.get("mode") != "improvement" and state.get("image_enabled"):
        return "generate_image_prompt"
    return END

# Build the graph
workflow = StateGraph(ContentGenState)

workflow.add_node("generate_draft", generate_draft)
workflow.add_node("evaluate", evaluate)
workflow.add_node("refine_draft", refine_draft)
workflow.add_node("finalize", finalize)
workflow.add_node("generate_image_prompt", generate_image_prompt)
workflow.add_node("generate_image", generate_image)

# Routing
workflow.set_entry_point("generate_draft")
workflow.add_edge("generate_draft", "evaluate")
workflow.add_conditional_edges("evaluate", should_refine, {
    "refine_draft": "refine_draft",
    "finalize": "finalize"
})
workflow.add_edge("refine_draft", "evaluate")

workflow.add_conditional_edges("finalize", should_generate_image, {
    "generate_image_prompt": "generate_image_prompt",
    END: END
})
workflow.add_edge("generate_image_prompt", "generate_image")
workflow.add_edge("generate_image", END)

# Compile
graph = workflow.compile()
