PRACTICE_6 = {
    "id": 6,
    "number": 6,
    "name": "Pureza de MgCl₂·6H₂O",
    "fullName": "Determinación de la Pureza de Cloruro de Magnesio Hexahidratado por Complejometría con EDTA",
    "description": "Se determina la pureza de una muestra sólida de MgCl₂·6H₂O: se pesa la sal, se disuelve y se afora a 250 mL, se toman 25 mL de la muestra con pipeta volumétrica y se valora el Mg²⁺ con EDTA Na₂ 0.10 M usando NET como indicador a pH 10.",
    "objective": "Determinar el porcentaje de pureza del cloruro de magnesio hexahidratado mediante titulación complejométrica del ion Mg²⁺ con EDTA, aplicando el factor de dilución de la muestra tomada.",
    "category": "Complejometría",
    "methodType": "directa",
    "difficulty": "media",
    "estimatedTime": "45 minutos",
    "implemented": True,
    "comingSoon": False,

    # Stage 2: Materials
    "requiredInstruments": ["BAL-001", "BEA-250", "MVL-250", "PIP-V25", "ERL-100", "BUR-050"],
    "requiredReagents": ["AGUA-DEST", "TAMPON-PH10", "IND-NET", "EDTA-010M"],
    "requiredSample": None,   # sample (the MgCl₂·6H₂O jar) is weighed by the student in S3

    "distractorInstruments": ["PRO-250", "ERL-250", "PIP-V10", "MAT-250", "BUR-025"],
    "distractorReagents": ["EDTA-001M", "IND-FENOL", "IND-K2CRO4", "HCL-050M"],

    # Stage 3: Measurement — analytical balance, ~5 g of MgCl₂·6H₂O
    # The mass is recorded as measuredValue; expected EDTA volume scales
    # directly with it (4.92 mL per gram).
    "measurement": {
        "type": "mass",
        "instrument": "BAL-001",
        "defaultValue": 4.7500,  # starts below 5 g so the student must add mass
        "fixedValue": False,
        "range": [4.500, 5.500],   # g
        "unit": "g",
        "label": "Masa de MgCl₂·6H₂O (balanza analítica)",
        "instruction": "Coloca el papel de pesada en la balanza, tárala (TARE) y pesa aproximadamente 5 g de cloruro de magnesio hexahidratado. La masa neta exacta se usará en el cálculo de pureza.",
        "sampleOptions": ["MGCL2-6H2O"],
        "sampleLabel": "Coloca la muestra en la balanza:",
    },

    # Initial flask visual for S4: the working container starts as an empty
    # 250 mL beaker (the weighed salt is transferred into it in step 1).
    "initialFlaskState": {
        "containerShape": "beaker",
        "fillLevel": 0,
        "containerColor": "#EDF4FA",
        "label": "Beaker de 250 mL",
    },

    # Stage 4: Sequential assembly — solution preparation + aliquot + buffer + indicator
    "assemblySteps": [
        {
            "order": 1,
            "id": "transferir_sal",
            "action": "weigh_and_transfer",
            "description": "Transferir la sal pesada al beaker de 250 mL",
            "visualAfter": {
                "containerShape": "beaker",
                "fillLevel": 0.04,
                "containerColor": "#F4F7FA",
                # Gray-blue tint so the white salt reads against the white
                # canvas background (pure near-white is invisible)
                "precipitate": {"type": "granular", "color": "#B9C6D4", "opacity": 0.95, "density": 0.9},
                "label": "MgCl₂·6H₂O en el beaker",
            },
        },
        {
            "order": 2,
            "id": "disolver_sal",
            "action": "measure_with_bottle",
            "description": "Medir ~150 mL de agua destilada y disolver la sal en el beaker",
            "reagent": "AGUA-DEST",
            "volume": 150,
            "unit": "mL",
            "bottleLabel": "Agua\nDestilada",
            "bottleStyle": "clear",
            "cylinderCapacity": 250,
            "liquidColor": "#C8E4F4",
            "flaskShape": "beaker",
            "flaskLabel": "Beaker 250 mL",
            "dissolvesPrecipitate": True,
            "criticalNote": "La sal se disuelve por completo al agregar el agua: la solución queda incolora y transparente. El volumen no necesita ser exacto porque después se afora a 250.0 mL.",
            "visualAfter": {
                "containerShape": "beaker",
                "fillLevel": 0.58,
                "containerColor": "#D5E7F3",
                "precipitate": None,
                "label": "Sal disuelta en ~150 mL de agua",
            },
        },
        {
            "order": 3,
            "id": "transferir_aforado",
            "action": "transfer",
            "description": "Transferir la solución al matraz volumétrico de 250 mL",
            "from": "BEA-250",
            "to": "MVL-250",
            "visualBefore": {
                "containerShape": "volumetric",
                "fillLevel": 0,
                "precipitate": None,
                "label": "Matraz volumétrico de 250 mL",
            },
            "visualAfter": {
                "containerShape": "volumetric",
                "fillLevel": 0.60,
                "containerColor": "#D5E7F3",
                "label": "Solución en el matraz volumétrico",
            },
        },
        {
            "order": 4,
            "id": "aforar",
            "action": "add_reagent",
            "description": "Completar con agua destilada hasta la marca de aforo (250.0 mL)",
            "reagent": "AGUA-DEST",
            "criticalNote": "El menisco debe quedar exactamente sobre la marca de aforo. Este volumen (250.0 mL) define el factor de dilución de la muestra: FD = 250/25 = 10.",
            "visualAfter": {
                "containerShape": "volumetric",
                "fillLevel": 0.88,
                "containerColor": "#D9EAF5",
                "label": "Aforado a 250.0 mL",
            },
        },
        {
            "order": 5,
            "id": "tomar_alicuota",
            "action": "measure_and_transfer",
            "description": "Tomar 25 mL de la muestra con la pipeta volumétrica desde el matraz aforado y vaciarlos en el Erlenmeyer de 100 mL",
            "instrument": "PIP-V25",
            "volume": 25,
            "unit": "mL",
            "visualBefore": {
                "containerShape": "erlenmeyer",
                "fillLevel": 0,
                "label": "Erlenmeyer de 100 mL",
            },
            "visualAfter": {
                "containerShape": "erlenmeyer",
                # 25 mL in the 100 mL Erlenmeyer — level on the "25" graduation
                "fillLevel": 0.25,
                "containerColor": "#D9EAF5",
                "label": "Muestra de 25.0 mL",
            },
        },
        {
            "order": 6,
            "id": "agregar_tampon",
            "action": "measure_with_bottle",
            "description": "Medir 10 mL de solución tampón pH 10 y agregar al Erlenmeyer",
            "reagent": "TAMPON-PH10",
            "volume": 10,
            "unit": "mL",
            "bottleLabel": "Tampón\npH 10",
            "bottleStyle": "amber",
            "cylinderCapacity": 25,
            "liquidColor": "#E8E0D0",
            "flaskShape": "erlenmeyer",
            "flaskLabel": "Erlenmeyer 100 mL",
            "criticalNote": "El tampón mantiene el pH en 10, necesario para que el complejo Mg-EDTA sea estable y el NET funcione como indicador.",
            "visualAfter": {
                "containerShape": "erlenmeyer",
                # 25 mL sample + 10 mL buffer = 35 mL on the graduation scale
                "fillLevel": 0.35,
                "containerColor": "#D8E4EC",
                "label": "pH ajustado a 10",
            },
        },
        {
            "order": 7,
            "id": "agregar_indicador",
            "action": "add_indicator",
            "description": "Agregar 5 gotas del indicador NET (Negro de Eriocromo T)",
            "reagent": "IND-NET",
            "drops": 5,
            "dropColor": "#3A2A6E",
            "criticalNote": "La solución se torna rojiza/vino transparente: el NET forma un complejo rojo con el Mg²⁺. Al titular, el EDTA desplaza al indicador y el color vira a azul.",
            "visualAfter": {
                "containerShape": "erlenmeyer",
                "containerColor": "#CD5C5C",
                "fillLevel": 0.35,
                "label": "Solución rojiza — lista para titular",
                "isTransparent": True,
            },
        },
    ],

    # Sequential mode (no interactive sliders)
    "assemblyConfig": None,

    "preReaction": None,

    # Stage 5: Titration with EDTA Na₂ 0.10 M
    # Expected volume 24.6 mL at 5.000 g; scales directly with mass
    # (4.92 mL per gram: 0.492 mL per 100 mg).
    "titration": {
        "titrant": "EDTA-010M",
        "titrantConcentration": 0.10,
        "titrantConcentrationUnit": "M",
        "titrantColor": "#F0F0F0",
        "titrantInstrument": "BUR-050",
        "sampleContainer": "ERL-100",
        "maxBuretteVolume": 50,

        "expectedVolume": 24.6,
        "referenceValue": 5.000,     # reference mass in grams
        "proportionality": "direct", # more salt → more EDTA

        # 35 mL (25 sample + 10 buffer) in the 100 mL Erlenmeyer; flaskCapacity
        # makes the flask graduations read 20/40/60/80 so the level matches.
        "flaskFillLevel": 0.35,
        "flaskCapacity": 100,

        "colorTransitions": [
            {"progress": 0.00, "color": "#CD5C5C", "description": "Rojizo/vino — complejo Mg-NET"},
            {"progress": 0.20, "color": "#C46070", "description": "Rojizo con tinte"},
            {"progress": 0.40, "color": "#B06080", "description": "Rojo-púrpura"},
            {"progress": 0.60, "color": "#906898", "description": "Púrpura"},
            {"progress": 0.75, "color": "#7070B0", "description": "Púrpura-azulado"},
            {"progress": 0.85, "color": "#5878C0", "description": "Azul-violeta"},
            {"progress": 0.92, "color": "#4A80D0", "description": "Azul claro"},
            {"progress": 0.97, "color": "#4570DD", "description": "Azul"},
            {"progress": 1.00, "color": "#4169E1", "description": "Azul royal — PUNTO FINAL"},
            {"progress": 1.05, "color": "#3358D0", "description": "Azul intenso (exceso)"},
            {"progress": 1.15, "color": "#2040B0", "description": "Azul oscuro (exceso marcado)"},
        ],

        "endpointDescription": "La solución cambia de color rojizo/vino a azul: el EDTA desplaza al NET del complejo Mg-NET. El punto final es el azul limpio sin tinte violáceo.",
        "solutionIsTransparent": True,
        "precipitate": None,

        "dropVolume": 0.05,
        "streamVolume": 0.50,
        "endpointTolerance": 0.3,
    },

    # Stages 6-7: Calculation
    # % Pureza = (V_EDTA × M_EDTA × PM × FD) / (m_muestra × 1000) × 100
    #   V_EDTA en mL, M_EDTA = 0.10 mol/L, PM(MgCl₂·6H₂O) = 203.33 g/mol,
    #   FD = 250/25 = 10, m_muestra en g.
    # A valores estándar (24.6 mL, 5.000 g) → ≈ 100.04 % (grado analítico).
    "calculation": {
        "formulaText": "% Pureza = (V_EDTA × M_EDTA × PM_sal × FD × 100) / (m_muestra × 1000)",
        "formulaLatex": r"\%\,\text{Pureza} = \frac{V_{EDTA} \times M_{EDTA} \times PM_{sal} \times FD}{m_{muestra} \times 1000} \times 100",
        "variables": [
            {"symbol": "V_EDTA", "name": "Volumen de EDTA gastado", "unit": "mL", "source": "titration_result", "description": "Lectura de la bureta al punto final"},
            {"symbol": "M_EDTA", "name": "Molaridad del EDTA", "unit": "mol/L", "source": "constant", "value": 0.10},
            {"symbol": "PM_sal", "name": "Peso molar del MgCl₂·6H₂O", "unit": "g/mol", "source": "constant", "value": 203.33},
            {"symbol": "FD", "name": "Factor de dilución (250 mL / 25 mL)", "unit": "", "source": "constant", "value": 10},
            {"symbol": "m_muestra", "name": "Masa de la muestra pesada", "unit": "g", "source": "measurement", "description": "Masa registrada en la balanza analítica"},
        ],
        "resultUnit": "% de pureza",
        "expectedResult": 100.04,
        "displayExpectedResult": 100.0,
        "tolerance": 2,
        "interpretation": {
            "ranges": [
                {"min": 0, "max": 95, "label": "Pureza baja — reactivo degradado, húmedo o adulterado", "color": "#F44336"},
                {"min": 95, "max": 98, "label": "Pureza de grado técnico/industrial", "color": "#FF9800"},
                {"min": 98, "max": 102, "label": "Pureza de grado analítico (especificación ACS: 99–102 %)", "color": "#4CAF50"},
                {"min": 102, "max": 9999, "label": "Resultado > 102 % — posible sobretitulación o error de cálculo", "color": "#F44336"},
            ],
            "explanation": "El MgCl₂·6H₂O es higroscópico: absorbe humedad y su pureza aparente baja. La especificación de grado analítico (ACS) admite 99–102 % porque la titulación cuantifica el Mg²⁺ total, y pequeñas variaciones en el agua de hidratación pueden dar resultados levemente superiores al 100 %.",
        },
    },

    # Stage 8: Evaluation
    "evaluation": {
        "criteria": [
            {"id": "materials", "label": "Selección correcta de materiales", "weight": 15, "type": "boolean"},
            {"id": "measurement", "label": "Pesada correcta de la muestra", "weight": 10, "type": "boolean"},
            {"id": "assembly", "label": "Preparación de la solución y montaje en orden", "weight": 15, "type": "boolean"},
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
                "id": "calculation", "label": "Cálculo correcto de la pureza", "weight": 15, "type": "range",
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
