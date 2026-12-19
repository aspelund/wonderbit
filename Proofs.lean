import Proofs.Balloon
import Proofs.Determinism

namespace WonderBit

attribute [local irreducible] limit

/-- A nonzero limit reported on inspection is a certificate for every future
    frame with this ROM, even after importing an arbitrary snapshot. -/
theorem certified (rom : Rom) (any m : Machine) (buttons : UInt8)
    (h : 0 < (inspectFrame rom any).cycles) :
    (tick rom m buttons).exhausted = false ∧
    (tick rom m buttons).cycles ≤ (inspectFrame rom any).cycles :=
  limit_sound rom m buttons h

end WonderBit
