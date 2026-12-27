"""Conservative claim inventory. Text overlap alone cannot establish entailment."""
import re
from decimal import Decimal


def scoped_support(label, metric, cited, evidence):
    """Only accept an explicit, fully scoped statement. Never infer facts from a snippet."""
    fields = [metric.get(k) for k in ("segment", "geography", "period", "unit")]
    if not all(isinstance(f, str) and f.strip() for f in fields):
        return None
    segment, geography, period, unit = [f.strip() for f in fields]
    if unit not in ("USD", "INR", "GBP", "EUR") or not re.fullmatch(r"20\d{2}", period):
        return None
    factor = {"": 1, "k": 1000, "m": 10**6, "b": 10**9, "million": 10**6, "billion": 10**9}

    def amount(text):
        match = re.fullmatch(r"(\d+(?:\.\d+)?)\s*(k|m|b|million|billion)?", text.strip(), re.I)
        if match:
            return Decimal(match[1]) * factor[(match[2] or "").lower()]

    claimed = amount(str(metric.get("value", "")).removeprefix(unit))
    if claimed is None:
        return None
    # Match a declarative source line, excluding forecasts, qualifiers and unrelated figures.
    pattern = re.compile(rf"{re.escape(segment)}\s+{label}\s+in\s+{re.escape(geography)}\s+"
                         rf"for\s+{period}\s+(?:was|is)\s+{unit}\s+(.+?)\.?", re.I)
    matched = False
    conflict = False
    for row in evidence.values():
        if row.get("kind") != "page" or not row.get("retrieved_at"):
            continue
        for line in re.split(r"(?<=\.)\s+|\n", row.get("excerpt", "")):
            match = pattern.fullmatch(line.strip())
            if not match:
                continue
            observed = amount(match[1])
            if observed is not None:
                if observed != claimed:
                    conflict = True
                elif row == cited:
                    matched = True
    if conflict:
        return "CONTRADICTED"
    if matched:
        return "VERIFIED SOURCE"


class FactCheckEngine:
    def verify(self, state):
        market = state.get("market") or {}
        evidence = {r["url"]: r for r in state.get("evidence") or []}
        records, flags = [], []

        def record(label, value, url=None, assumed=False, metric=None):
            source = evidence.get(url, {})
            status = "UNGROUNDED CLAIM"
            if assumed:
                status = "EXPLICIT ASSUMPTION"
            elif source and value not in (None, "", "Unknown"):
                match = re.search(r"(?<!\w)" + re.escape(str(value)) + r"(?!\w)", source["excerpt"], re.I)
                status = "TEXT MATCH · REVIEW SCOPE" if match else "SOURCE DOES NOT SHOW VALUE"
                if metric:
                    requested = str((state.get("options") or {}).get("geography") or "").strip()
                    if requested and requested.casefold() != str(metric.get("geography")).strip().casefold():
                        status = "GEOGRAPHY MISMATCH · REVIEW SCOPE"
                    else:
                        status = scoped_support(label, metric, source, evidence) or status
            if not assumed and status != "VERIFIED SOURCE":
                flags.append(f"{label} — {status}")
            context = {k: (metric or {}).get(k) for k in ("segment", "geography", "period", "unit")}
            records.append(dict(**context, claim_id=f"C{len(records) + 1}", claim=label, value=str(value), source=source.get("url", "—"),
                                status=status, date=source.get("retrieved_at") or "—",
                                evidence_id=source.get("id"), excerpt=source.get("excerpt", "")))

        for name in ("tam", "sam", "som"):
            metric = market.get(name)
            if metric:
                record(name.upper(), metric.get("value", "Unknown"), metric.get("source_url"),
                       metric.get("is_assumption") or metric.get("estimated"), metric)
        for item in market.get("competitors", []):
            record("Competitor", item.get("name", ""), item.get("url"))
            if item.get("pricing"):
                record("Competitor pricing", item["pricing"], item.get("url"))
        cost = (state.get("architecture") or {}).get("monthly_cost_estimate") or {}
        if cost.get("total_usd") is not None:
            record("Monthly infrastructure (USD)", cost["total_usd"], assumed=True)
        for key, amount in (cost.get("breakdown") or {}).items():
            record(f"Infrastructure — {key}", amount, assumed=True)

        def scan(path, obj):
            if isinstance(obj, dict):
                for key, value in obj.items():
                    scan(f"{path}.{key}", value)
            elif isinstance(obj, list):
                for i, value in enumerate(obj):
                    scan(f"{path}[{i}]", value)
            elif re.search(r"[$€£₹]\s*\d|\d\s*%|\d\s*(?:million|billion|users|customers|USD)\b", str(obj), re.I):
                record(path, str(obj)[:300])

        for key in ("trends", "risks", "opportunity", "experiment", "research"):
            scan(f"market.{key}", market.get(key))
        for key in ("prd", "pitch"):
            scan(key, state.get(key))

        def cell(value):
            return " ".join(str(value).split()).replace("|", "\\|").replace("<", "&lt;")

        lines = ["## Verification & Sourcing Appendix", "",
                 "Text matches require manual checks for geography, year, population and units.", "",
                 "| Claim | Value | Source | Status | Retrieved | Excerpt |", "|---|---|---|---|---|---|"]
        for row in records:
            lines.append("| " + " | ".join(cell(row[k]) for k in
                         ("claim", "value", "source", "status", "date", "excerpt")) + " |")
        verified = sum(row["status"] == "VERIFIED SOURCE" for row in records)
        return dict(verified_count=verified, assumption_count=len(records)-len(flags)-verified, unverified_count=len(flags),
                    flagged_claims=flags, appendix_markdown="\n".join(lines), audit_records=records,
                    evidence=list(evidence.values()), audited_count=len(records), audit_version=2)
