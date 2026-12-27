"""Constrained local outputs. Only formatting and arithmetic are deterministic."""
import re
from typing import Annotated, Literal
from pydantic import BaseModel, Field, StringConstraints

from backend.app.models.schemas import ProductManagerOutput, TechArchitectOutput, PitchWriterOutput

Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=220)]


class LocalResearch(BaseModel):
    opportunity: Text
    current_alternative: Text
    contrary_case: Text
    unknowns: list[Text] = Field(min_length=2, max_length=4)
    risks: list[Text] = Field(min_length=3, max_length=4)
    experiment: Text


class LocalReading(BaseModel):
    relevant: bool
    quote: Text
    implication: Text
    limitation: Text


class LocalProduct(BaseModel):
    problem: Text
    buyer: Text
    buyer_pain: Text
    buyer_goal: Text
    user: Text
    user_pain: Text
    user_goal: Text
    scope: Text
    essentials: list[Text] = Field(min_length=2, max_length=4)
    later: Text
    stories: list[Text] = Field(min_length=3, max_length=4)
    metrics: list[Text] = Field(min_length=2, max_length=3)

    def expand(self):
        personas = [dict(name=role, role=role, pain_points=[pain], goals=[goal])
                    for role, pain, goal in [(self.buyer, self.buyer_pain, self.buyer_goal),
                                             (self.user, self.user_pain, self.user_goal)]]
        features = [dict(name=task, priority="P0") for task in self.essentials]
        features.append(dict(name=self.later, priority="P1"))
        return ProductManagerOutput(personas=personas, problem_statement=self.problem,
            features=features, mvp_scope=self.scope, success_metrics=self.metrics,
            user_stories=self.stories)


class Layer(BaseModel):
    component: Text
    technology: Text
    responsibility: Text
    rationale: Text


class LocalDesign(BaseModel):
    layers: list[Layer] = Field(min_length=2, max_length=5)
    diagram: Text
    data_model: Text
    scaling: Text
    risks: list[Text] = Field(min_length=2, max_length=4)
    hosting: list[Literal["web_service", "database", "background_worker", "redis",
                          "object_storage", "monitoring"]] = Field(min_length=1, max_length=6)
    cost_limitations: Text

    def expand(self, estimator, validator):
        costs = estimator.estimate(list(dict.fromkeys(self.hosting)), include_ai_budget=False)
        costs["assumptions"].append(self.cost_limitations)
        diagram = validator.validate(self.diagram)
        return TechArchitectOutput(
            stack=[dict(category=l.component, technology=l.technology, justification=l.rationale) for l in self.layers],
            components=[dict(name=l.component, responsibility=l.responsibility, technologies=[l.technology])
                        for l in self.layers],
            diagram_mermaid=diagram["sanitized_code"] if diagram["valid"] else "",
            data_model=self.data_model, scalability_notes=self.scaling, risks=self.risks,
            monthly_cost_estimate=costs)


class LocalReview(BaseModel):
    evidence: int = Field(ge=1, le=5)
    feasibility: int = Field(ge=1, le=5)
    specificity: int = Field(ge=1, le=5)
    consistency: int = Field(ge=1, le=5)
    strength: Text
    weakness: Text
    required_changes: list[Text] = Field(max_length=2)


class LocalChallenge(BaseModel):
    issue: Text
    suggestion: Text


class LocalReply(BaseModel):
    accept: bool
    reason: Text
    replacement: Text


class LocalVerdict(BaseModel):
    resolved: bool
    summary: Text


class Slide(BaseModel):
    title: Text
    bullets: list[Text] = Field(min_length=2, max_length=4)
    speaker_notes: Text


class LocalPitch(BaseModel):
    slides: list[Slide] = Field(min_length=10, max_length=10)

    def expand(self):
        return PitchWriterOutput(slides=[dict(slide_number=i, **slide.model_dump())
                                         for i, slide in enumerate(self.slides, 1)])


def quality_issues(target, draft):
    """Block demonstrable defects independently of the model's numeric ratings."""
    issues = []
    if target == "architecture":
        costs = draft.get("monthly_cost_estimate") or {}
        databases = [part["technology"].casefold() for part in draft.get("stack", [])
                     if "database" in part["category"].casefold()]
        if databases and "postgres" in " ".join(costs.get("breakdown", {})).casefold() and not any(
            db in " ".join(databases) for db in ("postgres", "neon", "supabase")
        ):
            issues.append("Reconcile the PostgreSQL estimate with the proposed database or flag the missing price.")
    if target == "pitch":
        slides = draft.get("slides", [])
        def normalized(value):
            return " ".join(value.casefold().split())
        for field in ("title", "bullets", "speaker_notes"):
            values = [slide.get(field) for slide in slides if slide.get(field)]
            keys = [tuple(sorted(map(normalized, v))) if isinstance(v, list) else normalized(v) for v in values]
            if len(set(keys)) < len(keys):
                issues.append(f"Rewrite repeated {field.replace('_', ' ')} so each slide adds a distinct point.")
        bullets = [normalized(b) for slide in slides for b in slide.get("bullets", [])]
        if len(bullets) != len(set(bullets)) and not any("bullets" in issue for issue in issues):
            issues.append("Replace duplicate bullets with distinct details grounded in the report.")
        if any(re.search(r"</?[a-zA-Z][^>]*>", str(slide)) for slide in slides):
            issues.append("Remove markup tags and write plain language for the audience.")
    return issues
