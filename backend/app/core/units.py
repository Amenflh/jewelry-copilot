"""Explicit weight units. 1 ct = 0.2 g. Units are never mixed implicitly."""
from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal

GRAM = "g"
CARAT = "ct"
_TO_GRAMS = {GRAM: Decimal("1"), CARAT: Decimal("0.2")}
Q4 = Decimal("0.0001")


class UnitError(ValueError):
    pass


def q(value: Decimal, step: Decimal = Q4) -> Decimal:
    return value.quantize(step, rounding=ROUND_HALF_UP)


def convert(value: Decimal, from_unit: str, to_unit: str) -> Decimal:
    if isinstance(value, float):
        raise TypeError("floats are not allowed for weights; use Decimal")
    try:
        return value * _TO_GRAMS[from_unit] / _TO_GRAMS[to_unit]
    except KeyError as exc:
        raise UnitError(f"unknown unit: {exc.args[0]}") from exc


@dataclass(frozen=True)
class Weight:
    value: Decimal
    unit: str

    def __post_init__(self) -> None:
        if self.unit not in _TO_GRAMS:
            raise UnitError(f"unknown unit: {self.unit}")
        if isinstance(self.value, float):
            raise TypeError("floats are not allowed for weights; use Decimal")

    def to(self, unit: str) -> "Weight":
        return Weight(convert(self.value, self.unit, unit), unit)

    def _same_unit(self, other: "Weight") -> None:
        if self.unit != other.unit:
            raise UnitError(f"cannot combine {self.unit} and {other.unit} without explicit conversion")

    def __add__(self, other: "Weight") -> "Weight":
        self._same_unit(other)
        return Weight(self.value + other.value, self.unit)

    def __sub__(self, other: "Weight") -> "Weight":
        self._same_unit(other)
        return Weight(self.value - other.value, self.unit)


def total_grams(items) -> Decimal:
    """Sum (value, unit) pairs, converting each explicitly to grams."""
    return sum((convert(v, u, GRAM) for v, u in items), Decimal("0"))
