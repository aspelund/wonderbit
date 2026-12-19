import Proofs.Balloon.Program

namespace WonderBit.Balloon

def assign (m : Machine) (i v : UInt8) : Machine := {m with ram := write m.ram i v}
def increase (m : Machine) (i v : UInt8) : Machine := assign m i (read m.ram i + v)
def copy (m : Machine) (dst src : UInt8) : Machine := assign m dst (read m.ram src)
def indirect (m : Machine) (src : UInt8) : Machine := copy m (read m.ram 3) src

def setup (m : Machine) : Machine :=
  let m := assign m 3 192
  let m := assign m 4 1
  let m := copy m 5 1
  let m := copy m 6 0
  increase m 6 8

def putTile (m : Machine) (src : UInt8) : Machine :=
  let m := increase (indirect m src) 3 1
  let m := increase (indirect m 5) 3 1
  let m := increase (indirect m 4) 3 1
  increase m 4 1

def putRow (m : Machine) : Machine := increase (putTile (putTile m 0) 6) 5 8
def draw (m : Machine) : Machine := putRow (putRow (putRow (setup m)))

theorem setup_path {r : Rom} (h : Matches r) (m : Machine) :
    Path r 5 ⟨m,20⟩ ⟨setup m,25⟩ := by
  let a := assign m 3 192
  let b := assign a 4 1
  let c := copy b 5 1
  let d := copy c 6 0
  refine .next (q := ⟨a,21⟩) ?_ (.next (q := ⟨b,22⟩) ?_
    (.next (q := ⟨c,23⟩) ?_ (.next (q := ⟨d,24⟩) ?_ (.next ?_ .done))))
  all_goals dsimp only; rw [decoded h _ (by decide)]; rfl

theorem put_path {r : Rom} (m : Machine) (pc src : UInt8)
    (h0 : fetch r pc = .store 3 src)
    (h1 : fetch r (pc+1) = .alu .add 3 (.imm 1))
    (h2 : fetch r (pc+2) = .store 3 5)
    (h3 : fetch r (pc+3) = .alu .add 3 (.imm 1))
    (h4 : fetch r (pc+4) = .store 3 4)
    (h5 : fetch r (pc+5) = .alu .add 3 (.imm 1))
    (h6 : fetch r (pc+6) = .alu .add 4 (.imm 1)) :
    Path r 7 ⟨m,pc⟩ ⟨putTile m src,pc+7⟩ := by
  let a := indirect m src
  let b := increase a 3 1
  let c := indirect b 5
  let d := increase c 3 1
  let e := indirect d 4
  let f := increase e 3 1
  refine .next (q := ⟨a,pc+1⟩) ?_ (.next (q := ⟨b,pc+2⟩) ?_
    (.next (q := ⟨c,pc+3⟩) ?_ (.next (q := ⟨d,pc+4⟩) ?_
    (.next (q := ⟨e,pc+5⟩) ?_ (.next (q := ⟨f,pc+6⟩) ?_ (.next ?_ .done))))))
  all_goals simp only [h0,h1,h2,h3,h4,h5,h6,execute,commit,operand,alu8,UInt8.add_assoc]
  all_goals rfl

private theorem finish_row {r : Rom} (m : Machine) (pc : UInt8)
    (inc : fetch r pc = .alu .add 5 (.imm 8)) :
    Path r 1 ⟨m,pc⟩ ⟨increase m 5 8,pc+1⟩ := by
  refine .next ?_ .done
  simp only [inc,execute,commit,alu8,operand]
  rfl

theorem drawing {r : Rom} (h : Matches r) (m : Machine) :
    Path r 50 ⟨m,20⟩ ⟨draw m,70⟩ := by
  let a := setup m
  let b := putRow a
  let c := putRow b
  have p1 : Path r 7 ⟨a,25⟩ ⟨putTile a 0,32⟩ := by
    apply put_path a 25 0
    all_goals rw [decoded h _ (by decide)]; rfl
  have p2 : Path r 7 ⟨putTile a 0,32⟩ ⟨putTile (putTile a 0) 6,39⟩ := by
    apply put_path _ 32 6
    all_goals rw [decoded h _ (by decide)]; rfl
  have y1 := finish_row (r := r) (putTile (putTile a 0) 6) 39 (by rw [decoded h _ (by decide)]; rfl)
  have p3 : Path r 7 ⟨b,40⟩ ⟨putTile b 0,47⟩ := by
    apply put_path b 40 0
    all_goals rw [decoded h _ (by decide)]; rfl
  have p4 : Path r 7 ⟨putTile b 0,47⟩ ⟨putTile (putTile b 0) 6,54⟩ := by
    apply put_path _ 47 6
    all_goals rw [decoded h _ (by decide)]; rfl
  have y2 := finish_row (r := r) (putTile (putTile b 0) 6) 54 (by rw [decoded h _ (by decide)]; rfl)
  have p5 : Path r 7 ⟨c,55⟩ ⟨putTile c 0,62⟩ := by
    apply put_path c 55 0
    all_goals rw [decoded h _ (by decide)]; rfl
  have p6 : Path r 7 ⟨putTile c 0,62⟩ ⟨putTile (putTile c 0) 6,69⟩ := by
    apply put_path _ 62 6
    all_goals rw [decoded h _ (by decide)]; rfl
  have y3 := finish_row (r := r) (putTile (putTile c 0) 6) 69 (by rw [decoded h _ (by decide)]; rfl)
  exact (((setup_path h m).trans ((p1.trans p2).trans y1)).trans
    ((p3.trans p4).trans y2)).trans ((p5.trans p6).trans y3)

end WonderBit.Balloon
