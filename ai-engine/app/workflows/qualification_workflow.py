from typing import Optional, TypedDict

from langgraph.graph import END, START, StateGraph

from app.agents.lead_qualification_agent import (
    apply_qualification_guardrails,
    has_insufficient_evidence,
)
from app.prompts.qualification_prompt import (
    QUALIFICATION_SYSTEM_PROMPT,
    build_qualification_prompt,
)
from app.schemas.lead_qualification import (
    GeminiQualificationOutput,
    LeadQualificationRequest,
    LeadQualificationResponse,
)
from app.services.gemini_service import GeminiService, gemini_service


class QualificationGraphState(TypedDict):
    request: LeadQualificationRequest
    prompt: str
    insufficient_evidence: bool
    raw_output: Optional[GeminiQualificationOutput]
    token_usage: Optional[dict]
    final_response: Optional[LeadQualificationResponse]


def build_qualification_graph(ai_service: GeminiService = gemini_service):
    def prepare_evidence(state: QualificationGraphState) -> dict:
        req = state["request"]
        return {
            "prompt": build_qualification_prompt(req),
            "insufficient_evidence": has_insufficient_evidence(req),
        }

    def invoke_gemini(state: QualificationGraphState) -> dict:
        ai_output, token_usage = ai_service.generate_structured_json(
            system_prompt=QUALIFICATION_SYSTEM_PROMPT,
            user_prompt=state["prompt"],
            response_schema=GeminiQualificationOutput,
        )
        return {
            "raw_output": ai_output,
            "token_usage": token_usage,
        }

    def enforce_guardrails(state: QualificationGraphState) -> dict:
        response = apply_qualification_guardrails(state["request"], state["raw_output"])
        response.tokenUsage = state["token_usage"]
        return {"final_response": response}

    graph = StateGraph(QualificationGraphState)
    graph.add_node("prepare_evidence", prepare_evidence)
    graph.add_node("invoke_gemini", invoke_gemini)
    graph.add_node("enforce_guardrails", enforce_guardrails)

    graph.add_edge(START, "prepare_evidence")
    graph.add_edge("prepare_evidence", "invoke_gemini")
    graph.add_edge("invoke_gemini", "enforce_guardrails")
    graph.add_edge("enforce_guardrails", END)

    return graph.compile()


def run_qualification_workflow(
    payload: LeadQualificationRequest,
    *,
    ai_service: GeminiService = gemini_service,
) -> LeadQualificationResponse:
    compiled = build_qualification_graph(ai_service=ai_service)
    result = compiled.invoke(
        {
            "request": payload,
            "prompt": "",
            "insufficient_evidence": False,
            "raw_output": None,
            "token_usage": None,
            "final_response": None,
        }
    )
    return result["final_response"]
