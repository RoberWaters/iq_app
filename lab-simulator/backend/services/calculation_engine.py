import math

from data.registry import get_practice


def _sig(value, figures=4):
    """Round to `figures` significant figures (keeps at least 2 decimals for big values)."""
    if value is None or value == 0 or not math.isfinite(value):
        return value
    digits = figures - int(math.floor(math.log10(abs(value)))) - 1
    return round(value, max(2, digits))


def calculate_expected_volume(practice_config, measured_value, sample_id=None):
    """Calculate expected titrant volume based on practice config."""
    titration = practice_config["titration"]
    prop = titration["proportionality"]

    if sample_id and "volumesBySample" in titration:
        base_volume = titration["volumesBySample"][sample_id]
    else:
        base_volume = titration["expectedVolume"]

    if prop == "fixed":
        return base_volume
    elif prop == "direct":
        ref = titration["referenceValue"]
        return base_volume * (measured_value / ref)
    elif prop == "inverse":
        ref = titration["referenceValue"]
        return base_volume * (ref / measured_value)
    elif prop == "back_titration":
        # Back-titration is linear in the sample amount:
        #   V = (excess_mmol − k·m) / M_titrant
        # where k (mmol of reagent consumed per unit of sample) is derived from the
        # reference volume at the reference amount. Less sample → more excess left
        # → more titrant, and the analyte result stays constant for any amount.
        ref = titration["referenceValue"]
        molarity = titration["titrantConcentration"]
        excess = titration["backTitration"]["excessMmol"]
        k = (excess - molarity * base_volume) / ref
        return max(0.0, (excess - k * measured_value) / molarity)
    return base_volume


def validate_student_calculation(practice_id, recorded_volume, measured_value, student_result, inputs=None):
    """Validate student's calculation against the correct result using THEIR recorded volume.

    `inputs` (optional) maps formula variable symbols → the values the student typed in
    the calculation form. Measured/titration variables must match the values actually
    used in the practice (the recorded burette reading and weighed mass); otherwise the
    result is marked wrong even if the arithmetic is internally consistent.
    """
    practice = get_practice(practice_id)
    if practice is None:
        raise ValueError(f"Practice {practice_id} not found")

    calc = practice["calculation"]
    tolerance = calc["tolerance"]

    # Calculate correct result based on student's actual recorded volume
    if practice_id == 7:
        # H₂O₂ by permanganimetry: %H₂O₂ (p/v) = (V × N × PEq) / (V_muestra × 1000) × 100
        # recorded_volume = V_KMnO4 in mL; measured_value = aliquot volume in mL
        N_KMnO4 = 0.10
        PEq_H2O2 = 17.01  # g/eq (34.01 / 2)
        correct = (recorded_volume * N_KMnO4 * PEq_H2O2) / (measured_value * 1000) * 100
    elif practice_id == 6:
        # MgCl₂·6H₂O purity: %P = (V_EDTA × M_EDTA × PM × FD) / (m_muestra × 1000) × 100
        # recorded_volume = V_EDTA in mL; measured_value = sample mass in g
        M_EDTA = 0.10
        PM_sal = 203.33   # g/mol MgCl₂·6H₂O
        FD = 10           # dilution factor: 250 mL flask / 25 mL aliquot
        correct = (recorded_volume * M_EDTA * PM_sal * FD) / (measured_value * 1000) * 100
    elif practice_id == 5:
        M_EDTA = 0.01
        PM_CaCO3 = 100.09
        correct = (recorded_volume * M_EDTA * PM_CaCO3 * 1000) / measured_value
    elif practice_id == 4:
        # Volhard back-titration: [(V_AgNO3 × M_AgNO3) - (V_KSCN × M_KSCN)] × PM_Cl / V_muestra
        V_AgNO3 = 50.0
        M_AgNO3 = 0.10
        M_KSCN = 0.08
        PM_Cl = 35.45
        correct = ((V_AgNO3 * M_AgNO3) - (recorded_volume * M_KSCN)) * PM_Cl / measured_value
    elif practice_id == 3:
        # Argentometry (Mohr): mg Cl⁻/mL = (V_AgNO3 × M_AgNO3 × PM_Cl) / V_muestra
        M_AgNO3 = 0.010
        PM_Cl = 35.45
        correct = (recorded_volume * M_AgNO3 * PM_Cl) / measured_value
    elif practice_id == 2:
        # Saponification index: IS = [(V_KOH × M_KOH) - (V_HCl × M_HCl)] × PM_KOH × 1000 / m_grasa
        # recorded_volume = V_HCl in mL; measured_value = fat mass in g
        V_KOH = 25.0    # mL
        M_KOH = 0.50    # mol/L
        M_HCl = 0.50    # mol/L
        PM_KOH = 56.11  # g/mol
        correct = ((V_KOH / 1000 * M_KOH) - (recorded_volume / 1000 * M_HCl)) * PM_KOH * 1000 / measured_value
    else:
        correct = 0.0

    # Compare against the result recomputed from the student's actual inputs,
    # NOT against the practice's standard reference value. This way any valid
    # (recorded_volume, measured_value) combination is graded on whether the
    # student applied the formula correctly — not on whether they used the
    # textbook standard amounts.
    reference_for_grading = correct
    theoretical = calc.get("expectedResult", correct)

    if reference_for_grading == 0:
        percent_error = 0.0
    else:
        percent_error = abs(student_result - reference_for_grading) / reference_for_grading * 100

    is_within = percent_error <= tolerance

    # Validate that the student entered the values actually used in the practice.
    # Each measured/titration variable must match the recorded reading / weighed mass.
    input_mismatch = []
    if inputs:
        for var in calc.get("variables", []):
            source = var.get("source")
            if source == "titration_result":
                expected_input = recorded_volume
            elif source == "measurement":
                expected_input = measured_value
            else:
                continue
            if expected_input is None:
                continue
            raw = inputs.get(var["symbol"])
            try:
                entered = float(raw)
            except (TypeError, ValueError):
                entered = None
            # Small tolerance for display rounding (0.5%, min 0.01).
            tol = max(0.01, abs(expected_input) * 0.005)
            if entered is None or abs(entered - expected_input) > tol:
                input_mismatch.append(var["name"])

    if input_mismatch:
        is_within = False
        percent_error = 999.0  # force the calculation criterion to score 0
        feedback = (
            "Los valores ingresados no coinciden con los usados en la práctica: "
            + ", ".join(input_mismatch)
            + ". Debes usar la lectura de bureta y la cantidad de muestra que registraste."
        )
    elif is_within:
        feedback = f"Correcto. Tu resultado ({_sig(student_result)}) está dentro del {tolerance}% de tolerancia. Error: {percent_error:.2f}%."
    else:
        feedback = f"Tu resultado ({_sig(student_result)}) difiere del valor esperado ({_sig(reference_for_grading)}) con un error de {percent_error:.2f}%."

    return {
        # Significant figures, not fixed decimals: P3 results (~0.607 mg/mL) were
        # shown as "0.61", hiding the precision the student actually computed.
        "correct_result": _sig(correct),
        "theoretical_result": _sig(theoretical),
        "student_result": _sig(student_result),
        "percent_error": round(percent_error, 2),
        "is_within_tolerance": is_within,
        "tolerance": tolerance,
        "feedback": feedback,
        "input_mismatch": input_mismatch,
    }
