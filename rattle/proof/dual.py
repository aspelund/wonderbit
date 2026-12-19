"""Cross-check every unsat result, including paths discarded as infeasible."""
import cvc5
import z3 as z


def refute(facts):
    # Export the unsimplified assertion, before any Z3-specific preprocessing.
    raw = z.Solver()
    raw.add(*facts)
    text = raw.sexpr()
    manager = cvc5.TermManager()
    solver = cvc5.Solver(manager)
    solver.setOption("arrays-exp", "true")
    solver.setOption("check-proofs", "true")
    solver.setLogic("QF_AUFBV")
    parser = cvc5.InputParser(solver)
    parser.setStringInput(cvc5.InputLanguage.SMT_LIB_2_6, text, "WonderBit")
    while True:
        command = parser.nextCommand()
        if command.isNull():
            break
        output = command.invoke(solver, parser.getSymbolManager())
        if output.strip():
            raise ValueError(output)
    result = solver.checkSat()
    if not result.isUnsat():
        raise AssertionError(f'cvc5 did not confirm unsatisfiability: {result}')
