from typing import Any, List, Literal, Optional
from pydantic import BaseModel, Field, field_validator

MatchStatus = Literal[
    "matched",
    "needs_confirmation",
    "missing_information",
    "product_not_found",
    "unreadable",
]


class ExtractedOrderLine(BaseModel):
    original_text: str = Field(..., min_length=1, max_length=255)
    product_name: Optional[str] = Field(None, max_length=180)
    quantity: Optional[float] = Field(None, gt=0)
    unit: Optional[str] = Field(None, max_length=40)
    size: Optional[str] = Field(None, max_length=60)
    additional_notes: Optional[str] = Field(None, max_length=255)
    confidence: float = Field(0.0, ge=0.0, le=1.0)
    is_unreadable: bool = False

    @field_validator("product_name", "unit", "size", "additional_notes", mode="before")
    @classmethod
    def empty_string_to_none(cls, v: Any) -> Any:
        if isinstance(v, str) and not v.strip():
            return None
        return v


class GeminiExtractionOutput(BaseModel):
    raw_text: str = ""
    items: List[ExtractedOrderLine] = Field(default_factory=list)
    order_notes: Optional[str] = None


class VariantOption(BaseModel):
    id: int
    size_label: str
    packaging_type: str
    sku: str
    unit_price: float
    stock_quantity: int
    is_default: bool


class MatchCandidate(BaseModel):
    product_id: int
    product_name: str
    brand: str
    category: str
    variant_id: Optional[int] = None
    size_label: Optional[str] = None
    sku: Optional[str] = None
    unit_price: Optional[float] = None
    score: float
    variants: List[VariantOption] = Field(default_factory=list)


class MatchedOrderLine(BaseModel):
    line_number: int
    original_text: str
    extracted_product_name: Optional[str] = None
    extracted_size: Optional[str] = None
    extracted_unit: Optional[str] = None
    additional_notes: Optional[str] = None
    quantity: Optional[float] = None
    unit: Optional[str] = None
    confidence: float
    match_status: MatchStatus
    match_reason: str
    matched_product_id: Optional[int] = None
    matched_product_name: Optional[str] = None
    matched_variant_id: Optional[int] = None
    matched_size: Optional[str] = None
    sku: Optional[str] = None
    unit_price: Optional[float] = None
    line_total: Optional[float] = None
    is_resolved: bool
    candidates: List[MatchCandidate] = Field(default_factory=list)
    available_variants: List[VariantOption] = Field(default_factory=list)


class ProcessingSummary(BaseModel):
    total_lines: int
    matched_lines: int
    needs_confirmation_lines: int
    missing_information_lines: int
    product_not_found_lines: int
    unreadable_lines: int
    estimated_subtotal: float
