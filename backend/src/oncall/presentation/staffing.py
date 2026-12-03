"""HTTP contract for the count of people left to take a role on a day."""

from datetime import date

from pydantic import BaseModel, ConfigDict

from oncall.domain.vocabulary import AssignmentRole


class StaffingResponse(BaseModel):
    """Roles that entries leave with exactly as many people as the day needs
    (no reserve) or with fewer (they cannot be staffed)."""

    model_config = ConfigDict(from_attributes=True)

    service_date: date
    roles: list[AssignmentRole]
    available: int
    needed: int
