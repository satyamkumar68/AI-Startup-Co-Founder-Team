import os
from typing import Dict, Any
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import MSO_AUTO_SIZE


class PPTXExporter:
    """Exports Pitch Deck deliverable to professional 16:9 PowerPoint presentation (FR-10)."""

    DARK_BG = RGBColor(15, 23, 42)       # Slate 900
    TEXT_LIGHT = RGBColor(248, 250, 252)  # Slate 50
    TEXT_MUTED = RGBColor(148, 163, 184)  # Slate 400
    ACCENT = RGBColor(99, 102, 241)       # Indigo 500
    AMBER = RGBColor(245, 158, 11)        # Amber 500
    CARD_BG = RGBColor(30, 41, 59)        # Slate 800

    def generate(self, run_id: str, state: Dict[str, Any], output_path: Any = None) -> Any:
        """Create PowerPoint file or return in-memory BytesIO stream."""
        import io
        prs = Presentation()
        # Set 16:9 widescreen dimensions
        prs.slide_width = Inches(13.333)
        prs.slide_height = Inches(7.5)

        slides_data = (state.get("pitch") or {}).get("slides") or []
        blank_layout = prs.slide_layouts[6]
        audit = state.get("fact_check") or state.get("verification") or {}
        has_audit = bool(audit.get("audit_records") or audit.get("evidence"))
        total = len(slides_data) + int(has_audit)
        for index, slide in enumerate(slides_data):
            self._add_standard_slide(prs, blank_layout, slide, index, total)
        if not total:
            self._add_standard_slide(prs, blank_layout, {"title": "No pitch generated", "bullets": [
                "This run has no saved pitch slides."]}, 0, 1)
        if has_audit:
            from .evidence import source_text
            claims = [" | ".join(str(row.get(k) or "-") for k in ("claim_id", "claim", "status", "evidence_id"))
                      for row in audit.get("audit_records", [])]
            count = len(prs.slides)
            self._add_standard_slide(prs, blank_layout, {"title": "Evidence review", "bullets": [
                f"{audit.get('assumption_count', 0)} assumptions",
                f"{audit.get('unverified_count', 0)} claims require review",
                "See the Markdown or CSV export for sources and excerpts."
            ], "speaker_notes": "\n".join([*claims, "Source material (user notes and snippets are unverified)", *source_text(audit)])}, count, count + 1)
        # Return BytesIO buffer or save to file
        if output_path is None or isinstance(output_path, io.BytesIO):
            buffer = output_path if isinstance(output_path, io.BytesIO) else io.BytesIO()
            prs.save(buffer)
            buffer.seek(0)
            return buffer

        os.makedirs(os.path.dirname(os.path.abspath(output_path)), exist_ok=True)
        prs.save(output_path)
        return output_path

    def _set_dark_bg(self, slide):
        fill = slide.background.fill
        fill.solid()
        fill.fore_color.rgb = self.DARK_BG

    def _add_text(self, slide, left, top, width, height, text, size=18, color=None, bold=False, alignment=None):
        box = slide.shapes.add_textbox(Inches(left), Inches(top), Inches(width), Inches(height))
        tf = box.text_frame
        tf.word_wrap = True
        p = tf.paragraphs[0]
        p.text = str(text)[:500]
        p.font.size = Pt(size)
        p.font.bold = bold
        p.font.color.rgb = color or self.TEXT_LIGHT
        if alignment:
            p.alignment = alignment

    def _attach_notes(self, slide, slide_info):
        notes = slide_info.get("speaker_notes", "") if slide_info else ""
        if notes:
            slide.notes_slide.notes_text_frame.text = str(notes)

    def _add_standard_slide(self, prs, layout, slide_info, s_idx, total):
        slide = prs.slides.add_slide(layout)
        self._set_dark_bg(slide)

        title_text = slide_info.get("title", f"Slide {s_idx + 1}")
        bullets = slide_info.get("bullets", [])

        # Slide Number Badge
        self._add_text(slide, 0.8, 0.6, 2.0, 0.4, f"SLIDE {s_idx + 1:02d} / {total:02d}", size=10, color=self.ACCENT, bold=True)

        # Title
        self._add_text(slide, 0.8, 1.1, 11.7, 1.2, str(title_text)[:200], size=28, bold=True)

        # Bullets
        body_box = slide.shapes.add_textbox(Inches(0.8), Inches(2.5), Inches(11.7), Inches(4.2))
        body_tf = body_box.text_frame
        body_tf.word_wrap = True
        body_tf.auto_size = MSO_AUTO_SIZE.TEXT_TO_FIT_SHAPE

        for b_idx, bullet in enumerate(bullets[:12]):
            p = body_tf.paragraphs[0] if b_idx == 0 else body_tf.add_paragraph()
            p.text = f"•  {str(bullet)}"
            p.font.size = Pt(14 if sum(len(str(b)) for b in bullets) > 400 else 18)
            p.font.color.rgb = self.TEXT_LIGHT
            p.space_after = Pt(14)

        self._attach_notes(slide, slide_info)
