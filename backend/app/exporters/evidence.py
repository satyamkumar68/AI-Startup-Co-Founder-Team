"""Keep provenance identical across export formats."""
FIELDS = ("id", "kind", "publisher", "retrieved_at", "url", "excerpt")


def source_rows(audit):
    for row in audit.get("evidence") or []:
        yield [str(row.get(key) or "Unknown") for key in FIELDS]


def source_text(audit):
    return [" | ".join(row) for row in source_rows(audit)]
