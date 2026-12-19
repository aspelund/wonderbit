import Proofs.Balloon.Drawing
import Proofs.Balloon.Steering
import Proofs.Console

namespace WonderBit.Balloon

theorem computed {r : Rom} (h : Matches r) (m : Machine) (buttons : UInt8) :
    (tick r m buttons).state = latch (draw (move (start m buttons).mem)) := by
  let s := (start m buttons).mem
  have path := (movement h s).trans (drawing h (move s))
  have done : fetch r 70 = .stop := by rw [decoded h _ (by decide)]; rfl
  exact congrArg latch (path.finish done 256 (by decide)).1

def TileAt (m : Machine) (slot x y id : UInt8) : Prop :=
  read m.ram slot = x ∧ read m.ram (slot+1) = y ∧ read m.ram (slot+2) = id

def Layout (m : Machine) (x y : UInt8) : Prop :=
  read m.ram 0 = x ∧ read m.ram 1 = y ∧
  TileAt m 192 x y 1 ∧ TileAt m 195 (x+8) y 2 ∧
  TileAt m 198 x (y+8) 3 ∧ TileAt m 201 (x+8) (y+8) 4 ∧
  TileAt m 204 x (y+16) 5 ∧ TileAt m 207 (x+8) (y+16) 6

theorem read_after (b : Bank) (i v j : UInt8) :
    read (write b i v) j = if i = j then v else read b j := by
  simp [read, write, Vector.getElem_set, UInt8.toNat_inj]

theorem layout (m : Machine) :
    Layout (latch (draw m)) (read m.ram 0) (read m.ram 1) := by
  simp [Layout, TileAt, latch, draw, putRow, setup, putTile, indirect, increase, copy,
        assign, read_after, UInt8.add_assoc]

def Fits (m : Machine) : Prop :=
  (read m.ram 0).toNat + 16 ≤ 128 ∧ (read m.ram 1).toNat + 24 ≤ 96

theorem control {r : Rom} (h : Matches r) (m : Machine) (buttons : UInt8) :
    Layout (tick r m buttons).state
      (axisStep (read m.ram 0) buttons 1 2 112)
      (axisStep (read m.ram 1) buttons 4 8 72) := by
  rw [computed h]
  have result := layout (move (start m buttons).mem)
  rw [(position _).1, (position _).2] at result
  simpa [start, read_after] using result

theorem stays_inside {r : Rom} (h : Matches r) (m : Machine) (buttons : UInt8)
    (bounds : Fits m) : Fits (tick r m buttons).state := by
  have hxy := control h m buttons
  unfold Fits at *
  rw [hxy.1, hxy.2.1]
  have hx := axis_bounded (read m.ram 0) buttons 1 2 112 (by simp; omega)
  have hy := axis_bounded (read m.ram 1) buttons 4 8 72 (by simp; omega)
  simp at hx hy
  omega

/-- The entire 16×24 sprite assembly fits on screen on every emitted frame,
    for every finite sequence of button bytes. -/
theorem always_inside {r : Rom} (h : Matches r) (m : Machine) (buttons : List UInt8)
    (startFits : Fits m) :
    ∀ f ∈ replay m (buttons.map fun pad => (r,pad)),
      Fits f.state ∧ Layout f.state (read f.state.ram 0) (read f.state.ram 1) := by
  induction buttons generalizing m with
  | nil => simp [replay]
  | cons b tail ih =>
    rw [List.map_cons, replay]
    intro f hf
    have stays := stays_inside h m b startFits
    rcases List.mem_cons.mp hf with rfl | later
    · have action := control h m b
      exact ⟨stays, by rw [action.1, action.2.1]; exact action⟩
    · exact ih _ stays f later

end WonderBit.Balloon
