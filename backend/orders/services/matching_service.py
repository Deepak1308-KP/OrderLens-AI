import re
from typing import Optional

from rapidfuzz import fuzz

from catalogue.models import Product, ProductVariant
from orders.services.schemas import (
    ExtractedOrderLine,
    GeminiExtractionOutput,
    MatchCandidate,
    MatchedOrderLine,
    ProcessingSummary,
    VariantOption,
)

TOKEN_CORRECTIONS: dict[str, str] = {
    "colgt": "colgate",
    "colgat": "colgate",
    "colgte": "colgate",
    "pepsodnt": "pepsodent",
    "ashirwad": "aashirvaad",
    "ashirvad": "aashirvaad",
    "aashirwad": "aashirvaad",
    "parleg": "parle g",
    "goodday": "good day",
    "britania": "britannia",
    "magi": "maggi",
    "maggie": "maggi",
    "yippe": "yippee",
    "yipee": "yippee",
    "safola": "saffola",
    "fortun": "fortune",
    "lifebouy": "lifebuoy",
    "lifeboy": "lifebuoy",
    "detol": "dettol",
    "horlics": "horlicks",
    "bornvita": "bournvita",
    "burbon": "bourbon",
    "monako": "monaco",
    "crackjack": "krackjack",
    "vaselin": "vaseline",
    "namak": "salt",
    "chini": "sugar",
    "cheeni": "sugar",
    "doodh": "milk",
    "tel": "oil",
    "sabun": "soap",
    "chawal": "rice",
    "makkhan": "butter",
    "mirchi": "mirch",
    "haldi": "turmeric",
    "paste": "toothpaste",
    "pwd": "powder",
    "pdr": "powder",
    "liq": "liquid",
    "biskut": "biscuit",
    "biscut": "biscuit",
    "pkt": "pack",
    "pkts": "pack",
    "btl": "bottle",
    "sarso": "mustard",
    "sarson": "mustard",
    "tur": "toor",
    "arhar": "toor",
    "mung": "moong",
    "channa": "chana",
}

SIZE_REGEX = re.compile(
    r"(\d+(?:\.\d+)?\s*(?:x\s*\d+\s*)?(?:kg|kgs|kilogram|g|gm|gms|gram|grams|ml|mls|l|ltr|liter|litre))",
    re.IGNORECASE,
)


def normalize_query_text(text: Optional[str]) -> str:
    if not text:
        return ""
    cleaned = re.sub(r"[^a-z0-9\s]", " ", text.lower())
    tokens = []
    for tok in cleaned.split():
        if re.fullmatch(r"\d+(?:\.\d+)?(?:kg|kgs|g|gm|gms|ml|l|ltr)", tok):
            continue
        tokens.append(TOKEN_CORRECTIONS.get(tok, tok))
    return re.sub(r"\s+", " ", " ".join(tokens)).strip()


def normalize_size_label(size: Optional[str]) -> str:
    if not size:
        return ""
    s = size.lower().strip()
    s = re.sub(r"\s+", "", s)
    s = s.replace("kilogram", "kg").replace("kgs", "kg")
    s = s.replace("grams", "g").replace("gram", "g").replace("gms", "g").replace("gm", "g")
    s = s.replace("litres", "l").replace("litre", "l").replace("liters", "l").replace("liter", "l").replace("ltr", "l")
    s = s.replace("mls", "ml")
    return s


def _variant_to_option(v: ProductVariant) -> VariantOption:
    return VariantOption(
        id=v.id,
        size_label=v.size_label,
        packaging_type=v.packaging_type,
        sku=v.sku,
        unit_price=float(v.unit_price),
        stock_quantity=v.stock_quantity,
        is_default=v.is_default,
    )


def _score_product(query: str, product: Product) -> float:
    if not query:
        return 0.0
    targets = [product.normalized_name, normalize_query_text(product.brand)]
    if product.aliases:
        for alias in product.aliases.split(","):
            norm_alias = normalize_query_text(alias)
            if norm_alias:
                targets.append(norm_alias)

    best = 0.0
    for target in targets:
        if not target:
            continue
        if query == target:
            return 100.0
        s1 = fuzz.token_set_ratio(query, target)
        s2 = fuzz.WRatio(query, target)
        s3 = fuzz.partial_ratio(query, target) if len(query) >= 4 else s1
        combined = (0.45 * s1) + (0.40 * s2) + (0.15 * s3)
        if combined > best:
            best = combined
    return round(best, 2)


def _extract_size_hint(line: ExtractedOrderLine) -> Optional[str]:
    if line.size:
        return line.size.strip()
    m = SIZE_REGEX.search(line.original_text or "")
    if m:
        return m.group(1).strip()
    return None


def match_line_against_catalogue(
    line_number: int,
    line: ExtractedOrderLine,
    products: list[Product],
) -> MatchedOrderLine:
    extracted_size = _extract_size_hint(line)
    norm_size = normalize_size_label(extracted_size)
    qty = line.quantity
    unit = line.unit

    if line.is_unreadable or line.confidence < 0.35 or not line.product_name:
        return MatchedOrderLine(
            line_number=line_number,
            original_text=line.original_text,
            extracted_product_name=line.product_name,
            extracted_size=extracted_size,
            extracted_unit=unit,
            additional_notes=line.additional_notes,
            quantity=qty,
            unit=unit,
            confidence=line.confidence,
            match_status="unreadable",
            match_reason="Handwriting is unclear or unreadable. Please enter product details manually.",
            is_resolved=False,
        )

    query = normalize_query_text(line.product_name) or normalize_query_text(line.original_text)

    scored: list[tuple[float, Product]] = []
    for prod in products:
        score = _score_product(query, prod)
        if score >= 55.0:
            scored.append((score, prod))

    scored.sort(key=lambda pair: pair[0], reverse=True)
    top_matches = scored[:4]

    if not top_matches or top_matches[0][0] < 60.0:
        return MatchedOrderLine(
            line_number=line_number,
            original_text=line.original_text,
            extracted_product_name=line.product_name,
            extracted_size=extracted_size,
            extracted_unit=unit,
            additional_notes=line.additional_notes,
            quantity=qty,
            unit=unit,
            confidence=round(line.confidence * 0.5, 2),
            match_status="product_not_found",
            match_reason="No matching product found in your catalogue.",
            is_resolved=False,
            candidates=[
                MatchCandidate(
                    product_id=p.id,
                    product_name=p.name,
                    brand=p.brand,
                    category=p.category,
                    score=sc,
                    variants=[_variant_to_option(v) for v in p.variants.all()],
                )
                for sc, p in top_matches
            ],
        )

    best_score, best_product = top_matches[0]
    second_score = top_matches[1][0] if len(top_matches) > 1 else 0.0
    variants = list(best_product.variants.all())
    variant_options = [_variant_to_option(v) for v in variants]

    candidates = []
    for sc, p in top_matches:
        p_vars = list(p.variants.all())
        candidates.append(
            MatchCandidate(
                product_id=p.id,
                product_name=p.name,
                brand=p.brand,
                category=p.category,
                variant_id=p_vars[0].id if len(p_vars) == 1 else None,
                size_label=p_vars[0].size_label if len(p_vars) == 1 else None,
                sku=p_vars[0].sku if len(p_vars) == 1 else p.sku,
                unit_price=float(p_vars[0].unit_price) if len(p_vars) == 1 else float(p.base_price),
                score=sc,
                variants=[_variant_to_option(v) for v in p_vars],
            )
        )

    matched_variant: Optional[ProductVariant] = None
    size_ambiguous = False
    if norm_size and variants:
        for v in variants:
            if v.normalized_size == norm_size:
                matched_variant = v
                break
        if matched_variant is None:
            size_ambiguous = True
    elif not norm_size and len(variants) == 1:
        matched_variant = variants[0]
    elif not norm_size and len(variants) > 1:
        size_ambiguous = True

    combined_confidence = round(min(1.0, (line.confidence * 0.55) + ((best_score / 100.0) * 0.45)), 2)
    product_ambiguous = len(top_matches) > 1 and (best_score - second_score) < 7.5 and best_score < 92.0

    if qty is None:
        return MatchedOrderLine(
            line_number=line_number,
            original_text=line.original_text,
            extracted_product_name=line.product_name,
            extracted_size=extracted_size,
            extracted_unit=unit,
            additional_notes=line.additional_notes,
            quantity=None,
            unit=unit or best_product.default_unit,
            confidence=combined_confidence,
            match_status="missing_information",
            match_reason="Quantity is missing from the handwritten order. Please enter quantity.",
            matched_product_id=best_product.id,
            matched_product_name=best_product.name,
            matched_variant_id=matched_variant.id if matched_variant else None,
            matched_size=matched_variant.size_label if matched_variant else None,
            sku=matched_variant.sku if matched_variant else best_product.sku,
            unit_price=float(matched_variant.unit_price) if matched_variant else None,
            line_total=None,
            is_resolved=False,
            candidates=candidates,
            available_variants=variant_options,
        )

    if size_ambiguous:
        reason = (
            f"Size '{extracted_size}' not found for {best_product.name}. Please choose a variant."
            if norm_size
            else f"Multiple sizes available for {best_product.name}. Please select the exact pack size."
        )
        return MatchedOrderLine(
            line_number=line_number,
            original_text=line.original_text,
            extracted_product_name=line.product_name,
            extracted_size=extracted_size,
            extracted_unit=unit,
            additional_notes=line.additional_notes,
            quantity=qty,
            unit=unit or best_product.default_unit,
            confidence=combined_confidence,
            match_status="missing_information" if not norm_size else "needs_confirmation",
            match_reason=reason,
            matched_product_id=best_product.id,
            matched_product_name=best_product.name,
            matched_variant_id=None,
            matched_size=None,
            sku=best_product.sku,
            unit_price=None,
            line_total=None,
            is_resolved=False,
            candidates=candidates,
            available_variants=variant_options,
        )

    unit_price = float(matched_variant.unit_price) if matched_variant else float(best_product.base_price)
    line_total = round(unit_price * float(qty), 2)
    matched_size_label = matched_variant.size_label if matched_variant else None
    matched_sku = matched_variant.sku if matched_variant else best_product.sku
    resolved_unit = unit or (matched_variant.packaging_type if matched_variant else best_product.default_unit)

    if product_ambiguous or best_score < 82.0 or line.confidence < 0.72:
        reason = (
            "Multiple catalogue products are close matches. Please confirm the right product."
            if product_ambiguous
            else "Moderate handwriting or fuzzy match confidence. Please review before confirming."
        )
        return MatchedOrderLine(
            line_number=line_number,
            original_text=line.original_text,
            extracted_product_name=line.product_name,
            extracted_size=extracted_size,
            extracted_unit=unit,
            additional_notes=line.additional_notes,
            quantity=qty,
            unit=resolved_unit,
            confidence=combined_confidence,
            match_status="needs_confirmation",
            match_reason=reason,
            matched_product_id=best_product.id,
            matched_product_name=best_product.name,
            matched_variant_id=matched_variant.id if matched_variant else None,
            matched_size=matched_size_label,
            sku=matched_sku,
            unit_price=unit_price,
            line_total=line_total,
            is_resolved=False,
            candidates=candidates,
            available_variants=variant_options,
        )

    return MatchedOrderLine(
        line_number=line_number,
        original_text=line.original_text,
        extracted_product_name=line.product_name,
        extracted_size=extracted_size,
        extracted_unit=unit,
        additional_notes=line.additional_notes,
        quantity=qty,
        unit=resolved_unit,
        confidence=combined_confidence,
        match_status="matched",
        match_reason="High-confidence catalogue & variant match.",
        matched_product_id=best_product.id,
        matched_product_name=best_product.name,
        matched_variant_id=matched_variant.id if matched_variant else None,
        matched_size=matched_size_label,
        sku=matched_sku,
        unit_price=unit_price,
        line_total=line_total,
        is_resolved=True,
        candidates=candidates,
        available_variants=variant_options,
    )


def match_extracted_order(extraction: GeminiExtractionOutput) -> tuple[list[MatchedOrderLine], ProcessingSummary]:
    products = list(Product.objects.prefetch_related("variants").filter(is_active=True))

    matched_lines: list[MatchedOrderLine] = []
    for idx, line in enumerate(extraction.items, start=1):
        matched_lines.append(match_line_against_catalogue(idx, line, products))

    summary = ProcessingSummary(
        total_lines=len(matched_lines),
        matched_lines=sum(1 for l in matched_lines if l.match_status == "matched"),
        needs_confirmation_lines=sum(1 for l in matched_lines if l.match_status == "needs_confirmation"),
        missing_information_lines=sum(1 for l in matched_lines if l.match_status == "missing_information"),
        product_not_found_lines=sum(1 for l in matched_lines if l.match_status == "product_not_found"),
        unreadable_lines=sum(1 for l in matched_lines if l.match_status == "unreadable"),
        estimated_subtotal=round(sum((l.line_total or 0.0) for l in matched_lines), 2),
    )
    return matched_lines, summary
