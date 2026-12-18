PRACTICE_7 = {
    "id": 7,
    "number": 7,
    "name": "Permanganimetría",
    "fullName": "Determinación de Peróxido de Hidrógeno en Agua Oxigenada por Permanganimetría",
    "description": "Determinación de la concentración de peróxido de hidrógeno en agua oxigenada comercial mediante titulación óxido-reducción con permanganato de potasio 0.10 N en medio ácido (H₂SO₄).",
    "objective": "Determinar el porcentaje (p/v) de H₂O₂ en agua oxigenada comercial valorando una alícuota de 2 mL con KMnO₄ 0.10 N en medio sulfúrico. El permanganato actúa como su propio indicador: el punto final es el primer rosa tenue persistente.",
    "category": "Óxido-Reducción",
    "methodType": "titulación directa (autoindicadora)",
    "difficulty": "alta",
    "estimatedTime": "30 minutos",
    "implemented": True,
    "comingSoon": False,

    # ── Stage 2: Materials ───────────────────────────────────────────────────
    # The 25 mL graduated cylinder is used twice: to take ~10 mL of the
    # commercial peroxide (from which the 2 mL aliquot is pipetted) and to
    # measure the 10 mL of 10 % H₂SO₄. No indicator: KMnO₄ is self-indicating.
    "requiredInstruments": ["PRO-025", "PIP-V02", "ERL-050", "BUR-050"],
    "requiredReagents": ["H2SO4-10P", "KMNO4-01N"],
    "requiredSample": "AGUA-OXIG",

    "distractorInstruments": ["PRO-250", "PIP-V10", "ERL-250", "BUR-025"],
    "distractorReagents": ["H2SO4-2N", "IND-FENOL", "IND-ALMIDON", "EDTA-010M"],

    # ── Stage 3: Measurement — 2 mL volumetric pipette (fixed) ──────────────
    "measurement": {
        "type": "volume",
        "instrument": "PIP-V02",
        "defaultValue": 2,
        "fixedValue": True,
        "range": [2, 2],
        "unit": "mL",
        "label": "Volumen de agua oxigenada (pipeta volumétrica)",
        "instruction": "Se vertieron unos 10 mL de agua oxigenada del frasco café a la probeta de 25 mL. Toma exactamente 2 mL con la pipeta volumétrica y transfiérelos al Erlenmeyer de 50 mL.",
        # PipetteBench source-vessel labels
        "sourceTag": ["H₂O₂", "~10 mL"],
        "sourceCaption": "Agua oxigenada",
    },

    # Sample already in the 50 mL Erlenmeyer after S3 (2 mL → 0.04 of 50 mL)
    "initialFlaskState": {
        "fillLevel": 0.04,
        "containerColor": "#DCE8F5",
        "label": "2 mL agua oxigenada",
    },

    # ── Stage 4: Assembly — acidify with 10 mL H₂SO₄ 10 % ───────────────────
    "assemblySteps": [
        {
            "order": 1,
            "id": "agregar_acido",
            "action": "measure_with_bottle",
            "description": "Medir 10 mL de ácido sulfúrico al 10 % con la probeta de 25 mL y agregar al Erlenmeyer",
            "reagent": "H2SO4-10P",
            "volume": 10,
            "unit": "mL",
            "bottleLabel": "H₂SO₄\n10 %",
            "bottleStyle": "clear",
            "cylinderCapacity": 25,
            "liquidColor": "#D6E2EC",
            "flaskShape": "erlenmeyer",
            "flaskLabel": "Erlenmeyer 50 mL",
            "criticalNote": "El medio fuertemente ácido es indispensable: solo así el MnO₄⁻ se reduce hasta Mn²⁺ (incoloro). Sin ácido se forma MnO₂ café y el punto final no se observa.",
            "visualAfter": {
                # 2 mL sample + 10 mL acid = 12 mL in the 50 mL Erlenmeyer
                "fillLevel": 0.24,
                "containerColor": "#DCE8F5",
                "label": "Muestra acidificada — lista para titular",
                "isTransparent": True,
            },
        },
    ],

    "assemblyConfig": None,
    "preReaction": None,

    # ── Stage 5: Titration with KMnO₄ 0.10 N ────────────────────────────────
    # 2 MnO₄⁻ + 5 H₂O₂ + 6 H⁺ → 2 Mn²⁺ + 5 O₂ + 8 H₂O
    # Expected 38.80 mL for the 2 mL aliquot (≈ 3.30 % p/v H₂O₂).
    "titration": {
        "titrant": "KMNO4-01N",
        "titrantConcentration": 0.10,
        "titrantConcentrationUnit": "N",
        # Deep fuchsia-violet permanganate in the burette and in the falling drops
        "titrantColor": "#9C1F7A",
        "dropColor": "#9C1F7A",
        # Each drop/stream looks blackish-violet where it lands and fades as the
        # MnO₄⁻ is reduced to colourless Mn²⁺ — until the equivalence point.
        "transientDropColor": "#3A1030",
        "titrantInstrument": "BUR-050",
        "sampleContainer": "ERL-050",
        "maxBuretteVolume": 50,

        "expectedVolume": 38.80,
        "referenceValue": 2,
        "proportionality": "direct",

        # 12 mL (2 sample + 10 acid) in the 50 mL Erlenmeyer
        "flaskFillLevel": 0.24,

        "colorTransitions": [
            # Every MnO₄⁻ is consumed while H₂O₂ remains → the bulk stays
            # colourless; the first excess drop leaves a faint persistent pink.
            {"progress": 0.00, "color": "#DCE8F5", "description": "Incoloro — H₂O₂ en medio ácido"},
            {"progress": 0.90, "color": "#DCE8F5", "description": "Incoloro (el MnO₄⁻ se decolora al instante)"},
            {"progress": 0.99, "color": "#E2E4F2", "description": "Incoloro"},
            {"progress": 1.00, "color": "#F8D8EA", "description": "Rosa tenue persistente — PUNTO FINAL"},
            {"progress": 1.03, "color": "#F0B0D6", "description": "Rosa (exceso de KMnO₄)"},
            {"progress": 1.08, "color": "#D870B4", "description": "Fucsia (exceso marcado)"},
            {"progress": 1.15, "color": "#B03C94", "description": "Violeta (gran exceso)"},
        ],

        "endpointDescription": "Cada gota de KMnO₄ se ve negruzca/violeta al caer pero se decolora al reaccionar con el H₂O₂. El punto final es el primer color rosa tenue que persiste (solución transparente): el KMnO₄ es su propio indicador.",
        "solutionIsTransparent": True,
        "precipitate": None,

        "dropVolume": 0.05,
        "streamVolume": 0.50,
        "endpointTolerance": 0.3,
    },

    # ── Stages 6-7: Calculation ─────────────────────────────────────────────
    # % H₂O₂ (p/v) = (V_KMnO₄ × N_KMnO₄ × PEq_H₂O₂) / (V_muestra × 1000) × 100
    #   PEq(H₂O₂) = 34.01 / 2 = 17.01 g/eq  (2 e⁻ per H₂O₂ → O₂)
    # At 38.80 mL, 2 mL: 38.80 × 0.10 × 17.01 / 2000 × 100 = 3.30 %
    "calculation": {
        "formulaText": "% H₂O₂ (p/v) = (V_KMnO₄ × N_KMnO₄ × PEq_H₂O₂ × 100) / (V_muestra × 1000)",
        "formulaLatex": r"\%\,\text{H}_2\text{O}_2 = \frac{V_{KMnO_4} \times N_{KMnO_4} \times PEq_{H_2O_2}}{V_{muestra} \times 1000} \times 100",
        "variables": [
            {"symbol": "V_KMnO4", "name": "Volumen de KMnO₄ gastado", "unit": "mL", "source": "titration_result", "description": "Lectura de la bureta al punto final"},
            {"symbol": "N_KMnO4", "name": "Normalidad del KMnO₄", "unit": "eq/L", "source": "constant", "value": 0.10},
            {"symbol": "PEq_H2O2", "name": "Peso equivalente del H₂O₂ (PM/2)", "unit": "g/eq", "source": "constant", "value": 17.01},
            {"symbol": "V_muestra", "name": "Volumen de muestra", "unit": "mL", "source": "measurement", "description": "Volumen pipeteado de agua oxigenada"},
        ],
        "resultUnit": "% H₂O₂ (p/v)",
        "expectedResult": 3.30,
        "displayExpectedResult": 3.3,
        "tolerance": 2,
        "interpretation": {
            "ranges": [
                {"min": 0, "max": 2.5, "label": "Agua oxigenada degradada — H₂O₂ descompuesto (frasco viejo o expuesto a la luz)", "color": "#F44336"},
                {"min": 2.5, "max": 2.9, "label": "Ligeramente bajo el valor rotulado (3 %)", "color": "#FF9800"},
                {"min": 2.9, "max": 3.6, "label": "Concentración comercial típica (~3 %, 10 volúmenes)", "color": "#4CAF50"},
                {"min": 3.6, "max": 9999, "label": "Superior al 3 % rotulado — posible sobretitulación o error de cálculo", "color": "#F44336"},
            ],
            "explanation": "El agua oxigenada comercial se rotula al 3 % (≈10 volúmenes de O₂). El H₂O₂ se descompone lentamente con la luz y el calor (por eso se envasa en frasco café), así que un valor bajo indica degradación. En la titulación el H₂O₂ se oxida a O₂ cediendo 2 electrones, de ahí que su peso equivalente sea PM/2 = 17.01 g/eq.",
        },
    },

    # ── Stage 8: Evaluation ─────────────────────────────────────────────────
    "evaluation": {
        "criteria": [
            {"id": "materials", "label": "Selección correcta de materiales", "weight": 15, "type": "boolean"},
            {"id": "measurement", "label": "Medición correcta de la muestra", "weight": 10, "type": "boolean"},
            {"id": "assembly", "label": "Acidificación del medio", "weight": 15, "type": "boolean"},
            {
                "id": "endpoint", "label": "Detección del punto final", "weight": 35, "type": "range",
                "scoring": [
                    {"maxError": 0.2, "score": 35, "feedback": "Excelente: punto final detectado con precisión"},
                    {"maxError": 0.5, "score": 28, "feedback": "Muy bien: punto final cercano al teórico"},
                    {"maxError": 1.0, "score": 21, "feedback": "Aceptable: punto final dentro de tolerancia"},
                    {"maxError": 2.0, "score": 14, "feedback": "Deficiente: punto final alejado del teórico"},
                    {"maxError": 999, "score": 0, "feedback": "Incorrecto: punto final no detectado"},
                ],
            },
            {
                "id": "calculation", "label": "Cálculo correcto del % de H₂O₂", "weight": 15, "type": "range",
                "scoring": [
                    {"maxError": 1, "score": 15, "feedback": "Cálculo exacto"},
                    {"maxError": 2, "score": 12, "feedback": "Cálculo con error menor al 2%"},
                    {"maxError": 5, "score": 9, "feedback": "Cálculo con error menor al 5%"},
                    {"maxError": 10, "score": 3, "feedback": "Cálculo con error significativo"},
                    {"maxError": 999, "score": 0, "feedback": "Cálculo incorrecto"},
                ],
            },
            {"id": "interpretation", "label": "Interpretación del resultado", "weight": 10, "type": "boolean"},
        ],
        "maxScore": 100,
        "passingScore": 60,
    },
}
