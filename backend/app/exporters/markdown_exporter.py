import os
from typing import Dict, Any, Optional
from datetime import datetime, timezone


def _clean_md_cell(val: Any) -> str:
    """Escape pipe characters, collapse newlines, and strip backtick fences for Markdown table alignment."""
    if val is None:
        return ""
    s = str(val).replace("|", "\\|").replace("\r\n", " ").replace("\n", " ").strip()
    # Prevent triple-backtick fence breakout inside cells/inline content
    s = s.replace("```", "` ` `")
    return s


def _sanitize_url(url: Any) -> str:
    """Allow only safe web protocols (http, https) and neutralize Markdown link delimiters."""
    if not url or not isinstance(url, str):
        return "#"
    clean = url.strip()
    if clean.lower().startswith(("http://", "https://")):
        return (
            clean.replace("(", "%28")
            .replace(")", "%29")
            .replace('"', "%22")
            .replace(" ", "%20")
        )
    return "#"


def build_validation_kit(state: Dict[str, Any]) -> Dict[str, Any]:
    """Build a practical founder 'Talk to Humans' validation kit & Day 1-30 checklist from run deliverables."""
    idea = str(state.get("idea") or "your product").strip()
    prd = state.get("prd") or {}
    market = state.get("market") or {}
    personas = prd.get("personas") or []
    target_role = (
        personas[0].get("role")
        if personas and isinstance(personas[0], dict) and personas[0].get("role")
        else "target customers"
    )
    pain_points = (
        personas[0].get("pain_points", [])
        if personas and isinstance(personas[0], dict)
        else []
    )
    top_pain = pain_points[0] if pain_points else prd.get("problem_statement", "manual, slow workflows")
    p0_names = [
        f.get("name") for f in prd.get("features", [])
        if isinstance(f, dict) and f.get("priority") == "P0" and f.get("name")
    ][:3]
    som_val = market.get("som", {}).get("value", "initial niche traction")

    return {
        "interview_questions": [
            f"Walk me through the last time you dealt with: {top_pain}. What tools or workarounds did you use?",
            f"How much time or money does this problem cost you each week as a {target_role}?",
            "If this disappeared tomorrow, what breaks first in your workflow — and what have you already tried paying for?",
            "Who else approves software purchases like this, and what would make an MVP a no-brainer to pilot for 14 days?",
        ],
        "cold_outreach_dm": (
            f"Hi [Name] — quick question from a founder researching {target_role} workflows. "
            f"I'm building a lightweight tool around '{idea[:100]}' to cut down on {str(top_pain)[:90]}. "
            f"Not pitching anything yet — could I ask 3 quick questions about how you handle this today?"
        ),
        "landing_page_copy": {
            "headline": f"Stop losing hours to {str(top_pain)[:80]}",
            "subheadline": f"Built for {target_role}: {prd.get('mvp_scope', idea)[:140]}",
            "cta": "Join the 14-Day Design Partner Pilot",
        },
        "day_1_to_30_checklist": [
            f"Days 1-7: Run 10 customer discovery calls with {target_role} using the interview script above.",
            f"Days 8-14: Publish 1-page waitlist landing page targeting {som_val} early adopters.",
            f"Days 15-24: Ship thin P0 prototype ({', '.join(p0_names) if p0_names else 'core workflow'}) to 3 design partners.",
            "Days 25-30: Measure weekly active usage and validate willingness-to-pay before scaling infra.",
        ],
    }


class MarkdownExporter:
    """Exports entire startup package to structured, publication-ready Markdown (FR-10)."""

    def generate(self, run_id: str, state: Dict[str, Any]) -> str:
        """Render complete Markdown document from workflow state."""
        idea = state.get("idea", "Startup Idea")
        market = state.get("market") or {}
        prd = state.get("prd") or {}
        arch = state.get("architecture") or {}
        pitch = state.get("pitch") or {}
        scores = state.get("scores") or {}
        debate_log = state.get("debate_log") or []
        created_at = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")

        md_lines = [
            f"# Startup Package: {idea}",
            f"\n**Run ID:** `{run_id}` | **Generated:** {created_at} | **Status:** {state.get('status', 'completed')}\n",
            "---\n",
            "## Table of Contents",
            "1. [Executive Summary & Scores](#1-executive-summary--scores)",
            "2. [Market Analysis](#2-market-analysis)",
            "3. [Product Requirements Document (PRD)](#3-product-requirements-document-prd)",
            "4. [Technical Architecture](#4-technical-architecture)",
            "5. [Pitch Deck (10-12 Slides)](#5-pitch-deck)",
            "6. [Peer Debate & Critique Transcript](#6-peer-debate--critique-transcript)",
            "\n---\n",
            "## 1. Executive Summary & Scores\n",
            "| Deliverable | Evaluation Score | Gate Status |",
            "|---|---|---|"
        ]

        for deliverable, score_list in scores.items():
            deliv_clean = _clean_md_cell(deliverable.capitalize())
            if score_list:
                latest_score = score_list[-1]
                gate_status = "PASS" if latest_score >= 7.0 else "NEEDS REVIEW"
                md_lines.append(f"| {deliv_clean} | {latest_score}/10 | {gate_status} |")
            else:
                md_lines.append(f"| {deliv_clean} | N/A | PENDING |")

        # 2. Market Analysis
        tam_src = _sanitize_url(market.get('tam', {}).get('source_url'))
        sam_src = _sanitize_url(market.get('sam', {}).get('source_url'))
        som_src = _sanitize_url(market.get('som', {}).get('source_url'))

        md_lines.extend([
            "\n---\n",
            "## 2. Market Analysis\n",
            *[f"- {label} · {_clean_md_cell(value)}" for label, value in [
                ("Hypothesis", market.get("opportunity")),
                ("Alternative", (market.get("research") or {}).get("current_alternative")),
                ("Counterargument", (market.get("research") or {}).get("contrary_case")),
                ("Experiment", market.get("experiment"))] if value],
            *[f"- Unknown · {_clean_md_cell(gap)}" for gap in (market.get("research") or {}).get("unknowns", [])],
            f"- **Total Addressable Market (TAM):** {market.get('tam', {}).get('value', 'N/A')} *(Source: [{tam_src}]({tam_src}))*",
            f"- **Serviceable Addressable Market (SAM):** {market.get('sam', {}).get('value', 'N/A')} *(Source: [{sam_src}]({sam_src}))*",
            f"- **Serviceable Obtainable Market (SOM):** {market.get('som', {}).get('value', 'N/A')} *(Source: [{som_src}]({som_src}))*\n",
            "### Competitor Landscape\n",
            "| Competitor | Description | Strengths | Weaknesses |",
            "|---|---|---|---|"
        ])
        for comp in market.get("competitors", []):
            name = _clean_md_cell(comp.get("name", "N/A"))
            desc = _clean_md_cell(comp.get("description", "N/A"))
            strengths = _clean_md_cell(", ".join(comp.get("strengths", [])))
            weaknesses = _clean_md_cell(", ".join(comp.get("weaknesses", [])))
            md_lines.append(f"| {name} | {desc} | {strengths} | {weaknesses} |")

        md_lines.extend([
            "\n### Market Trends",
            *[f"- {trend}" for trend in market.get("trends", [])],
            "\n### Key Market Risks",
            *[f"- {risk}" for risk in market.get("risks", [])],
            "\n### Citations & Sources",
            *[f"- [{_sanitize_url(src)}]({_sanitize_url(src)})" for src in market.get("sources", [])]
        ])

        # 3. PRD
        md_lines.extend([
            "\n---\n",
            "## 3. Product Requirements Document (PRD)\n",
            f"### Core Problem Statement\n> {prd.get('problem_statement', 'N/A')}\n",
            f"### MVP Scope Boundary (<= 8 Weeks, 2 Devs)\n{prd.get('mvp_scope', 'N/A')}\n",
            "### User Personas\n"
        ])
        for p in prd.get("personas", []):
            md_lines.extend([
                f"#### Persona: {p.get('name', 'N/A')} ({p.get('role', 'N/A')})",
                "**Pain Points:**",
                *[f"- {pt}" for pt in p.get("pain_points", [])],
                "**Goals:**",
                *[f"- {g}" for g in p.get("goals", [])],
                ""
            ])

        md_lines.extend([
            "### Prioritized Feature Backlog (Max 8 P0)\n",
            "| Priority | Feature | Description |",
            "|---|---|---|"
        ])
        for f in prd.get("features", []):
            f_prio = _clean_md_cell(f.get("priority"))
            f_name = _clean_md_cell(f.get("name"))
            f_desc = _clean_md_cell(f.get("description", ""))
            md_lines.append(f"| **{f_prio}** | {f_name} | {f_desc} |")

        md_lines.extend([
            "\n### Core User Stories",
            *[f"- {story}" for story in prd.get("user_stories", [])],
            "\n### Success Metrics & KPIs",
            *[f"- {metric}" for metric in prd.get("success_metrics", [])]
        ])

        # 4. Architecture
        md_lines.extend([
            "\n---\n",
            "## 4. Technical Architecture\n",
            "### Technology Stack & Justifications\n",
            "| Category | Technology | Justification |",
            "|---|---|---|"
        ])
        for s in arch.get("stack", []):
            s_cat = _clean_md_cell(s.get("category"))
            s_tech = _clean_md_cell(s.get("technology"))
            s_just = _clean_md_cell(s.get("justification"))
            md_lines.append(f"| {s_cat} | **{s_tech}** | {s_just} |")

        safe_mermaid = str(arch.get("diagram_mermaid", "flowchart TD\n    Client --> API --> DB")).replace("```", "")
        md_lines.extend([
            "\n### System Architecture Diagram\n",
            "```mermaid",
            safe_mermaid,
            "```\n",
            f"### Monthly Cloud Infrastructure Cost Estimate: ${arch.get('monthly_cost_estimate', {}).get('total_usd', 'N/A')}/mo\n",
            "| Item | Estimated Monthly Cost |",
            "|---|---|"
        ])
        for item, cost in arch.get("monthly_cost_estimate", {}).get("breakdown", {}).items():
            try:
                cost_fmt = f"${float(cost):.2f}"
            except (ValueError, TypeError):
                cost_fmt = str(cost)
            md_lines.append(f"| {_clean_md_cell(item)} | {cost_fmt} |")

        md_lines.extend([
            f"\n### Scalability Pathway\n{arch.get('scalability_notes', 'N/A')}\n",
            "### Technical Risks",
            *[f"- {r}" for r in arch.get("risks", [])]
        ])

        # 5. Pitch Deck Slides
        md_lines.extend([
            "\n---\n",
            "## 5. Pitch Deck (10-12 Slides)\n"
        ])
        for slide in pitch.get("slides", []):
            s_num = slide.get("slide_number", "")
            title = slide.get("title", "")
            bullets = slide.get("bullets", [])
            notes = slide.get("speaker_notes", "")
            md_lines.extend([
                f"### Slide {s_num}: {title}\n",
                *[f"- {b}" for b in bullets],
                f"\n> **Speaker Notes:** {notes}\n"
            ])

        # 6. Debate Transcript
        md_lines.extend([
            "\n---\n",
            "## 6. Peer Debate & Critique Transcript\n"
        ])
        for stage in (state.get("telemetry") or {}).get("stages", []):
            review = stage.get("review")
            if not review:
                continue
            md_lines.append(f"### {stage.get('target')} review · {review.get('score')}/10")
            for key in ("strengths", "weaknesses", "required_changes"):
                for item in review.get(key, []):
                    md_lines.append(f"- {key.replace('_', ' ')} · {_clean_md_cell(item)}")
        if debate_log:
            for entry in debate_log:
                r_num = entry.get("round", 1)
                from_a = entry.get("from_agent", "Agent")
                to_a = entry.get("to_agent", "Agent")
                m_type = entry.get("type", "message")
                content = entry.get("content", {})
                safe_content = (content if isinstance(content, str) else str(content)).replace("```", "` ` `")
                md_lines.extend([
                    f"#### Round {r_num}: {from_a} $\\rightarrow$ {to_a} ({m_type.upper()})\n",
                    f"```json\n{safe_content}\n```\n"
                ])
        else:
            md_lines.append("*No debate rounds recorded.*")

        if (market.get("research") or {}).get("contrary_case"):
            pilot = [market.get("experiment"), market["research"]["contrary_case"],
                     *prd.get("success_metrics", []), *market["research"].get("unknowns", [])]
            md_lines.extend(["", "## 7. Proposed pilot and open questions", ""])
            md_lines.extend(f"- {_clean_md_cell(value)}" for value in pilot if value)
        else:
            # 7. Talk to Humans Validation Kit & Day 1-30 Checklist
            kit = build_validation_kit(state)
            md_lines.extend([
                "\n---\n",
                "## 7. Talk to Humans Validation Kit & Day 1-30 Action Plan\n",
                "### Customer Discovery Interview Questions",
                *[f"- {q}" for q in kit["interview_questions"]],
                "\n### Cold Outreach DM / Email Template",
                f"> {kit['cold_outreach_dm']}\n",
                "### Landing Page Hero Copy",
                f"- **Headline:** {kit['landing_page_copy']['headline']}",
                f"- **Subheadline:** {kit['landing_page_copy']['subheadline']}",
                f"- **CTA:** {kit['landing_page_copy']['cta']}",
                "\n### Day 1-30 Action Checklist",
                *[f"- [ ] {step}" for step in kit["day_1_to_30_checklist"]],
            ])

        audit = state.get("fact_check") or state.get("verification") or {}
        if audit.get("appendix_markdown"):
            md_lines.extend(["", audit["appendix_markdown"]])
        if audit.get("evidence"):
            from .evidence import source_text
            md_lines.extend(["", "## Source material (user notes and snippets are unverified)", ""])
            for source in source_text(audit):
                md_lines.extend(["    " + " ".join(source.split()), ""])
        return "\n".join(md_lines)

    def export_to_file(self, run_id: str, state: Dict[str, Any], output_path: str) -> str:
        """Write Markdown deliverable to disk."""
        content = self.generate(run_id, state)
        os.makedirs(os.path.dirname(os.path.abspath(output_path)), exist_ok=True)
        with open(output_path, "w", encoding="utf-8") as f:
            f.write(content)
        return output_path
