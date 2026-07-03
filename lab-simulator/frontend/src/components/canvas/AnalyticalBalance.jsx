import { useState, useEffect, useRef } from 'react';
import { Stage, Layer, Group, Rect, Line, Circle, Text } from 'react-konva';

/**
 * Interactive analytical balance with drag-and-drop weighing paper and samples.
 *
 * Real weighing workflow: the student first drags the weighing paper (papel
 * de pesada) onto the pan — the display shows the paper's mass. Pressing TARE
 * zeroes the display (NET flag). Only then can a sample be dropped on the
 * paper; the display reads the sample's net mass. Dropping a sample on the
 * bare pan bounces back with a hint.
 *
 * Props:
 *   width, height        — canvas size
 *   samples              — [{id, label, color}]
 *   activeSampleId       — which sample is on the pan (null = empty)
 *   vesselOnPan          — weighing paper is on the pan
 *   displayMass          — value the display should read (parent computes gross − tare)
 *   tareActive           — a tare offset is in effect (NET flag, button styling)
 *   confirmed            — disable interactions after confirm
 *   onPlaceSample(id)    — called when a sample is dropped on the pan
 *   onRemoveSample()     — called when the sample is dragged off
 *   onPlaceVessel()      — called when the weighing paper is dropped on the pan
 *   onRemoveVessel()     — called when the weighing paper is dragged off
 *   onTare()             — called when the TARE button is pressed
 *
 * react-konva rules:
 *   - No conditional rendering inside Layer — always render, toggle opacity
 *   - setState deferred from Konva handlers via setTimeout
 *   - getStage() wrapped in try-catch
 *   - Hit areas use rgba(0,0,0,0.001), not "transparent"
 */

const SNAP_DISTANCE = 70;

function easeOutElastic(t) {
  if (t === 0 || t === 1) return t;
  return Math.pow(2, -10 * t) * Math.sin((t - 0.075) * (2 * Math.PI) / 0.3) + 1;
}

function setCursor(e, cursor) {
  try {
    const stage = e.target?.getStage?.();
    if (stage) stage.container().style.cursor = cursor;
  } catch { /* ignore */ }
}

export default function AnalyticalBalance({
  width = 500,
  height = 370,
  samples = [],
  activeSampleId = null,
  vesselOnPan = false,
  displayMass = 0,
  tareActive = false,
  confirmed = false,
  onPlaceSample,
  onRemoveSample,
  onPlaceVessel,
  onRemoveVessel,
  onTare,
}) {
  // How many things sit on the pan — drives the dip animation and the
  // display stabilization flutter.
  const loadCount = (vesselOnPan ? 1 : 0) + (activeSampleId ? 1 : 0);

  // ── Pan spring animation ──────────────────────────────────────────────────
  const [panOffset, setPanOffset] = useState(0);
  const panRaf = useRef(null);
  const prevLoad = useRef(loadCount);

  useEffect(() => {
    const prev = prevLoad.current;
    prevLoad.current = loadCount;
    if (prev === loadCount) return;

    const dir = loadCount > prev ? 1 : -1;
    const maxDisp = 12;
    const restOffset = loadCount > 0 ? 2 : 0;
    const duration = 900;
    let start = null;
    let running = true;

    const frame = (ts) => {
      if (!running) return;
      if (!start) start = ts;
      const t = Math.min(1, (ts - start) / duration);
      const elastic = easeOutElastic(t);
      setPanOffset(dir * maxDisp * (1 - elastic) + restOffset * elastic);
      if (t < 1) panRaf.current = requestAnimationFrame(frame);
    };

    if (panRaf.current) cancelAnimationFrame(panRaf.current);
    panRaf.current = requestAnimationFrame(frame);
    return () => { running = false; if (panRaf.current) cancelAnimationFrame(panRaf.current); };
  }, [loadCount]);

  // ── Display stabilization ─────────────────────────────────────────────────
  // The display converges to displayMass with a brief flutter when a load is
  // added/removed or the target changes (tare press, slider), like a real
  // balance settling.
  const [displayText, setDisplayText] = useState('0.0000');
  const [isStabilizing, setIsStabilizing] = useState(false);
  const stabRaf = useRef(null);
  const stabTimeout = useRef(null);
  const prevLoadForDisplay = useRef(loadCount);
  const prevTarget = useRef(0);

  useEffect(() => {
    const target = loadCount > 0 ? displayMass : 0;
    const justPlaced = loadCount > prevLoadForDisplay.current;
    const justRemoved = loadCount < prevLoadForDisplay.current;
    const targetChanged = prevTarget.current !== target;
    prevLoadForDisplay.current = loadCount;
    prevTarget.current = target;

    if (stabRaf.current) cancelAnimationFrame(stabRaf.current);
    if (stabTimeout.current) clearTimeout(stabTimeout.current);

    if (loadCount === 0) {
      setDisplayText('0.0000');
      setIsStabilizing(justRemoved);
      if (justRemoved) {
        stabTimeout.current = setTimeout(() => setIsStabilizing(false), 300);
      }
      return;
    }

    const duration = justPlaced ? 1400 : (justRemoved || targetChanged) ? 400 : 0;

    if (duration === 0) {
      setDisplayText(target.toFixed(4));
      return;
    }

    setIsStabilizing(true);
    let start = null;
    let running = true;

    const frame = (ts) => {
      if (!running) return;
      if (!start) start = ts;
      const t = Math.min(1, (ts - start) / duration);

      if (justPlaced) {
        // Full stabilization: flutter then converge
        if (t < 0.5) {
          const noise = (Math.random() - 0.5) * 0.08 * (1 - t / 0.5);
          setDisplayText((target + noise).toFixed(4));
        } else {
          const ct = (t - 0.5) / 0.5;
          const noise = (Math.random() - 0.5) * 0.003 * (1 - ct);
          setDisplayText((target + noise).toFixed(4));
        }
      } else {
        // Brief adjust: small flutter
        const noise = (Math.random() - 0.5) * 0.004 * (1 - t);
        setDisplayText((target + noise).toFixed(4));
      }

      if (t < 1) {
        stabRaf.current = requestAnimationFrame(frame);
      } else {
        setDisplayText(target.toFixed(4));
        stabTimeout.current = setTimeout(() => setIsStabilizing(false), 100);
      }
    };

    stabRaf.current = requestAnimationFrame(frame);
    return () => {
      running = false;
      if (stabRaf.current) cancelAnimationFrame(stabRaf.current);
      if (stabTimeout.current) clearTimeout(stabTimeout.current);
    };
  }, [loadCount, displayMass]);

  // ── Drag proximity + "place the paper first" hint ─────────────────────────
  const [nearPan, setNearPan] = useState(false);
  const [needVesselHint, setNeedVesselHint] = useState(false);
  const hintTimeout = useRef(null);
  useEffect(() => () => { if (hintTimeout.current) clearTimeout(hintTimeout.current); }, []);

  // ── Layout constants (responsive to canvas size) ─────────────────────────
  const benchY = height - 16;

  // Shelf
  const shelfX = 55;
  const shelfStartY = 70;
  const shelfGap = 72;
  const vesselHomeY = shelfStartY + samples.length * shelfGap;

  // Balance — centered in right portion of canvas
  const balCX = Math.min(width * 0.62, width - 110);
  const bodyW = 200;
  const bodyH = 75;
  const bodyX = balCX - bodyW / 2;
  const bodyY = height - 34 - bodyH;

  const chamberW = 155;
  const chamberH = 110;
  const chamberX = balCX - chamberW / 2;
  const chamberY = bodyY - chamberH + 10;

  const panCX = balCX;
  const panBaseY = bodyY - 8;
  const panY = panBaseY + panOffset;
  const panRadius = 35;

  const displayW = 105;
  const displayH = 30;
  const displayX = balCX - displayW / 2;
  const displayY = bodyY + 14;

  // ── Home positions ────────────────────────────────────────────────────────
  const getHomePos = (sampleId) => {
    if (sampleId === activeSampleId) {
      return { x: panCX, y: panY - 8 };
    }
    const idx = samples.findIndex(s => s.id === sampleId);
    return { x: shelfX, y: shelfStartY + idx * shelfGap };
  };

  const flashNeedVesselHint = () => {
    setTimeout(() => {
      setNeedVesselHint(true);
      if (hintTimeout.current) clearTimeout(hintTimeout.current);
      hintTimeout.current = setTimeout(() => setNeedVesselHint(false), 2600);
    }, 0);
  };

  // ── Sample drag handlers ──────────────────────────────────────────────────
  const handleDragMove = (e) => {
    const pos = e.target.position();
    const dist = Math.hypot(pos.x - panCX, pos.y - panBaseY);
    setNearPan(dist < SNAP_DISTANCE);
  };

  const handleDragEnd = (e, sampleId) => {
    const pos = e.target.position();
    const dist = Math.hypot(pos.x - panCX, pos.y - panBaseY);

    setNearPan(false);

    if (sampleId === activeSampleId) {
      // Currently on pan — remove if dragged far enough
      if (dist > SNAP_DISTANCE) {
        const idx = samples.findIndex(s => s.id === sampleId);
        const shelfPos = { x: shelfX, y: shelfStartY + idx * shelfGap };
        e.target.position(shelfPos);
        e.target.getLayer()?.batchDraw();
        if (onRemoveSample) setTimeout(onRemoveSample, 0);
      } else {
        // Snap back to pan
        e.target.position({ x: panCX, y: panY - 8 });
        e.target.getLayer()?.batchDraw();
      }
    } else if (!activeSampleId && dist < SNAP_DISTANCE) {
      if (vesselOnPan) {
        // Place on the weighing paper
        e.target.position({ x: panCX, y: panY - 8 });
        e.target.getLayer()?.batchDraw();
        if (onPlaceSample) setTimeout(() => onPlaceSample(sampleId), 0);
      } else {
        // No paper on the pan — bounce back and hint
        const home = getHomePos(sampleId);
        e.target.position(home);
        e.target.getLayer()?.batchDraw();
        flashNeedVesselHint();
      }
    } else {
      // Snap back to shelf
      const home = getHomePos(sampleId);
      e.target.position(home);
      e.target.getLayer()?.batchDraw();
    }
  };

  // ── Weighing paper drag handlers ──────────────────────────────────────────
  // The paper is locked under the sample: not draggable while a sample is on it.
  const vesselDraggable = !confirmed && !activeSampleId;

  const handleVesselDragEnd = (e) => {
    const pos = e.target.position();
    const dist = Math.hypot(pos.x - panCX, pos.y - panBaseY);

    setNearPan(false);

    if (vesselOnPan) {
      if (dist > SNAP_DISTANCE) {
        e.target.position({ x: shelfX, y: vesselHomeY });
        e.target.getLayer()?.batchDraw();
        if (onRemoveVessel) setTimeout(onRemoveVessel, 0);
      } else {
        e.target.position({ x: panCX, y: panY - 2 });
        e.target.getLayer()?.batchDraw();
      }
    } else if (dist < SNAP_DISTANCE) {
      e.target.position({ x: panCX, y: panY - 2 });
      e.target.getLayer()?.batchDraw();
      if (onPlaceVessel) setTimeout(onPlaceVessel, 0);
    } else {
      e.target.position({ x: shelfX, y: vesselHomeY });
      e.target.getLayer()?.batchDraw();
    }
  };

  // ── Leveling bubble ───────────────────────────────────────────────────────
  const bubbleX = bodyX + 22;
  const bubbleY = bodyY + bodyH - 14;

  // ── Instruction hint (guided TARE workflow) ───────────────────────────────
  const hintText = confirmed ? 'Pesada registrada'
    : needVesselHint ? 'Coloca primero el papel de pesada'
    : !vesselOnPan ? 'Arrastra el papel de pesada al plato'
    : !tareActive && !activeSampleId ? 'Presiona TARE para tarar el papel'
    : !activeSampleId ? 'Arrastra una muestra al plato'
    : 'Arrastra la muestra fuera para retirarla';
  const hintColor = confirmed ? '#16A34A'
    : needVesselHint ? '#DC2626'
    : vesselOnPan && !tareActive && !activeSampleId ? '#B45309'
    : '#3B82F6';

  return (
    <Stage width={width} height={height}>
      <Layer>

        {/* ── Bench surface ──────────────────────────────────────────── */}
        <Rect x={0} y={benchY} width={width} height={16}
          fill="#E2E8F0" cornerRadius={[4, 4, 0, 0]} />

        {/* ══════════════════════════════════════════════════════════════
            SHELF AREA (left side) — samples + weighing paper slot
        ══════════════════════════════════════════════════════════════ */}

        {/* Shelf background */}
        <Rect x={8} y={40} width={100} height={samples.length * shelfGap + 60}
          fill="#F1F5F9" stroke="#CBD5E1" strokeWidth={1}
          cornerRadius={6} />

        {/* Shelf title */}
        <Text x={8} y={20} text="Muestras"
          fontSize={10} fill="#475569" fontFamily="IBM Plex Sans"
          fontStyle="bold" width={100} align="center" />

        {/* Shelf dividers */}
        {samples.map((_s, i) => (
          <Line
            key={`shelf-div-${i}`}
            points={[16, shelfStartY + i * shelfGap - 12, 100, shelfStartY + i * shelfGap - 12]}
            stroke="#E2E8F0" strokeWidth={1}
            opacity={i > 0 ? 1 : 0}
          />
        ))}
        {/* Divider above the weighing-paper slot */}
        <Line
          points={[16, vesselHomeY - 12, 100, vesselHomeY - 12]}
          stroke="#E2E8F0" strokeWidth={1}
        />

        {/* ══════════════════════════════════════════════════════════════
            BALANCE (right side)
        ══════════════════════════════════════════════════════════════ */}

        {/* ── Balance body (main housing) ────────────────────────────── */}
        <Rect x={bodyX} y={bodyY} width={bodyW} height={bodyH}
          fill="#F0F0F0" stroke="#C0C0C0" strokeWidth={1.5}
          cornerRadius={[6, 6, 4, 4]} />
        {/* Top bevel */}
        <Rect x={bodyX + 2} y={bodyY} width={bodyW - 4} height={4}
          fill="#FAFAFA" cornerRadius={[6, 6, 0, 0]} />
        {/* Bottom trim */}
        <Rect x={bodyX + 4} y={bodyY + bodyH - 5} width={bodyW - 8} height={4}
          fill="#D0D0D0" cornerRadius={2} />

        {/* ── Feet ───────────────────────────────────────────────────── */}
        <Circle x={bodyX + 16} y={bodyY + bodyH + 2} radius={5} fill="#888" />
        <Circle x={bodyX + bodyW - 16} y={bodyY + bodyH + 2} radius={5} fill="#888" />
        <Circle x={bodyX + 16} y={bodyY + bodyH + 2} radius={3} fill="#666" />
        <Circle x={bodyX + bodyW - 16} y={bodyY + bodyH + 2} radius={3} fill="#666" />

        {/* ── Glass draft shield ─────────────────────────────────────── */}
        {/* Back panel */}
        <Rect x={chamberX + 4} y={chamberY} width={chamberW - 8} height={chamberH}
          fill="#E8F0F4" opacity={0.25} stroke="#B0C4D0" strokeWidth={1}
          cornerRadius={[4, 4, 0, 0]} />
        {/* Left panel */}
        <Rect x={chamberX} y={chamberY} width={6} height={chamberH}
          fill="#D0E0E8" opacity={0.5} stroke="#A0B8C4" strokeWidth={0.8}
          cornerRadius={[3, 0, 0, 0]} />
        {/* Right panel */}
        <Rect x={chamberX + chamberW - 6} y={chamberY} width={6} height={chamberH}
          fill="#D0E0E8" opacity={0.5} stroke="#A0B8C4" strokeWidth={0.8}
          cornerRadius={[0, 3, 0, 0]} />
        {/* Top rail */}
        <Rect x={chamberX} y={chamberY} width={chamberW} height={5}
          fill="#C0D0D8" stroke="#A0B8C4" strokeWidth={0.8}
          cornerRadius={[4, 4, 0, 0]} />
        {/* Glass reflections */}
        <Rect x={chamberX + 12} y={chamberY + 10} width={2} height={chamberH - 25}
          fill="white" opacity={0.35} cornerRadius={1} />
        <Rect x={chamberX + chamberW - 14} y={chamberY + 10} width={2} height={chamberH - 25}
          fill="white" opacity={0.25} cornerRadius={1} />

        {/* ── Chamber floor ──────────────────────────────────────────── */}
        <Rect x={chamberX + 8} y={panBaseY + 3} width={chamberW - 16} height={3}
          fill="#E8E8E8" cornerRadius={1} />

        {/* ── Pan support pillar ─────────────────────────────────────── */}
        <Rect x={panCX - 4} y={panY + 3} width={8}
          height={Math.max(1, panBaseY - panY + 4)}
          fill="#C8C8C8" stroke="#B0B0B0" strokeWidth={0.8}
          cornerRadius={2} />

        {/* ── Weighing pan ───────────────────────────────────────────── */}
        {/* Shadow */}
        <Circle x={panCX + 2} y={panY + 4} radius={panRadius}
          fill="#000000" opacity={0.06} />
        {/* Pan base */}
        <Circle x={panCX} y={panY} radius={panRadius}
          fill="#E0E0E0" stroke="#B8B8B8" strokeWidth={1.5} />
        {/* Pan surface */}
        <Circle x={panCX} y={panY} radius={panRadius - 4}
          fill="#ECECEC" />
        {/* Pan rim detail */}
        <Circle x={panCX} y={panY} radius={panRadius - 1}
          stroke="#D0D0D0" strokeWidth={0.5} fill="rgba(0,0,0,0)" />
        {/* Pan metallic highlight (crescent) */}
        <Line
          points={[
            panCX - 24, panY - 26,
            panCX - 14, panY - 30,
            panCX - 4, panY - 28,
            panCX - 12, panY - 22,
          ]}
          closed fill="white" opacity={0.35}
        />

        {/* ── Blue glow ring (proximity feedback) ────────────────────── */}
        <Circle x={panCX} y={panBaseY} radius={panRadius + 18}
          fill="#3B82F6" opacity={nearPan ? 0.14 : 0} listening={false} />

        {/* ══════════════════════════════════════════════════════════════
            WEIGHING PAPER (draggable; rendered under the samples)
        ══════════════════════════════════════════════════════════════ */}
        <Group
          x={vesselOnPan ? panCX : shelfX}
          y={vesselOnPan ? panY - 2 : vesselHomeY}
          draggable={vesselDraggable}
          onDragMove={handleDragMove}
          onDragEnd={handleVesselDragEnd}
          onMouseEnter={(e) => vesselDraggable && setCursor(e, 'grab')}
          onMouseLeave={(e) => setCursor(e, 'default')}
          onDragStart={(e) => setCursor(e, 'grabbing')}
        >
          {/* Hit area */}
          <Rect x={-30} y={-16} width={60} height={44}
            fill="rgba(0,0,0,0.001)" />

          {/* Paper boat */}
          <Line
            points={[-22, 6, -16, -6, 16, -6, 22, 6]}
            closed fill="#FCFCF4" stroke="#C8C8B8" strokeWidth={1}
          />
          {/* Inner fold highlight */}
          <Line
            points={[-16, -6, -11, 3, 11, 3, 16, -6]}
            closed fill="#FFFFFF" opacity={0.55}
          />
          {/* Base shadow line */}
          <Line
            points={[-19, 6, 19, 6]}
            stroke="#E0E0D4" strokeWidth={0.8}
          />

          {/* Label */}
          <Text x={-32} y={12} text="Papel de pesada"
            fontSize={8.5} fill={vesselOnPan ? '#1D4ED8' : '#64748B'}
            fontFamily="IBM Plex Sans" fontStyle={vesselOnPan ? 'bold' : 'normal'}
            width={64} align="center"
            opacity={vesselOnPan ? 0 : 1} />
        </Group>

        {/* ══════════════════════════════════════════════════════════════
            DRAGGABLE SAMPLES (always rendered, opacity-toggled)
        ══════════════════════════════════════════════════════════════ */}
        {samples.map((sample, i) => {
          const isOnPan = sample.id === activeSampleId;
          const homeX = isOnPan ? panCX : shelfX;
          const homeY = isOnPan ? panY - 8 : shelfStartY + i * shelfGap;
          const canDrag = !confirmed && (
            (isOnPan) ||
            (!activeSampleId)
          );
          // If another sample is on pan, this one is not draggable, show dimmed
          const isDimmed = !!activeSampleId && !isOnPan;

          return (
            <Group
              key={sample.id}
              x={homeX}
              y={homeY}
              draggable={canDrag}
              onDragMove={handleDragMove}
              onDragEnd={(e) => handleDragEnd(e, sample.id)}
              onMouseEnter={(e) => canDrag && setCursor(e, 'grab')}
              onMouseLeave={(e) => setCursor(e, 'default')}
              onDragStart={(e) => setCursor(e, 'grabbing')}
              opacity={isDimmed ? 0.4 : 1}
            >
              {/* Hit area */}
              <Rect x={-30} y={-24} width={60} height={55}
                fill="rgba(0,0,0,0.001)" />

              {/* Sample blob (fat / crystalline solid) */}
              <Line
                points={[
                  -12, 2,
                  -8, -6,
                  -2, -9,
                  6, -8,
                  11, -4,
                  13, 2,
                  8, 6,
                  -2, 7,
                  -10, 5,
                ]}
                closed
                fill={sample.color || '#F5E6C8'}
                stroke="#C8B090"
                strokeWidth={0.8}
              />
              {/* Highlight */}
              <Line
                points={[-4, -6, 2, -8, 6, -5, 2, -3]}
                closed fill="white" opacity={0.3}
              />

              {/* Label */}
              <Text x={-28} y={14} text={sample.label}
                fontSize={10} fill={isOnPan ? '#1D4ED8' : '#64748B'}
                fontFamily="IBM Plex Sans" fontStyle={isOnPan ? 'bold' : 'normal'}
                width={56} align="center" />

              {/* "On balance" badge — shown when sample is on pan */}
              <Rect x={-20} y={26} width={40} height={13}
                fill="#DBEAFE" cornerRadius={3} stroke="#93C5FD" strokeWidth={0.5}
                opacity={isOnPan ? 1 : 0} />
              <Text x={-20} y={28} text="En plato"
                fontSize={7.5} fill="#2563EB" fontFamily="IBM Plex Sans"
                width={40} align="center"
                opacity={isOnPan ? 1 : 0} />
            </Group>
          );
        })}

        {/* ── Digital display ────────────────────────────────────────── */}
        {/* Display housing */}
        <Rect x={displayX - 4} y={displayY - 4} width={displayW + 8} height={displayH + 8}
          fill="#D8D8D8" cornerRadius={4} stroke="#B0B0B0" strokeWidth={1} />
        {/* Display screen */}
        <Rect x={displayX} y={displayY} width={displayW} height={displayH}
          fill="#1A1A2E" cornerRadius={2} />
        {/* Backlight */}
        <Rect x={displayX + 1} y={displayY + 1} width={displayW - 2} height={displayH - 2}
          fill={isStabilizing ? '#0A2A1A' : '#0A2818'} cornerRadius={2} />
        {/* Value */}
        <Text
          x={displayX + 4} y={displayY + 4}
          text={displayText}
          fontSize={16} fontFamily="IBM Plex Mono"
          fill={isStabilizing ? '#40E870' : '#30D860'}
          width={displayW - 22} align="right"
        />
        {/* Unit */}
        <Text
          x={displayX + displayW - 18} y={displayY + displayH - 12}
          text="g" fontSize={9} fontFamily="IBM Plex Mono"
          fill="#30D860" opacity={0.7}
        />
        {/* Stability dot */}
        <Circle
          x={displayX + 9} y={displayY + displayH / 2}
          radius={3}
          fill={isStabilizing ? '#40E870' : '#30D860'}
          opacity={isStabilizing ? 0.5 : 0.9}
        />
        {/* NET flag — visible while a tare is active */}
        <Text
          x={displayX + 4} y={displayY + displayH - 11}
          text="NET" fontSize={6.5} fontFamily="IBM Plex Mono"
          fill="#F0C040"
          opacity={tareActive ? 0.95 : 0}
        />

        {/* ── Control buttons ────────────────────────────────────────── */}
        {/* TARE — functional: zeroes the display with the current load */}
        <Group
          onClick={() => { if (!confirmed && onTare) setTimeout(onTare, 0); }}
          onTap={() => { if (!confirmed && onTare) setTimeout(onTare, 0); }}
          onMouseEnter={(e) => !confirmed && setCursor(e, 'pointer')}
          onMouseLeave={(e) => setCursor(e, 'default')}
        >
          {/* Generous invisible hit area around the small button */}
          <Rect x={bodyX + bodyW - 68} y={bodyY + bodyH - 28} width={36} height={24}
            fill="rgba(0,0,0,0.001)" />
          <Rect x={bodyX + bodyW - 62} y={bodyY + bodyH - 22} width={24} height={12}
            fill={tareActive ? '#5A5A70' : '#4A4A5A'}
            cornerRadius={3}
            stroke={tareActive ? '#F0C040' : '#3A3A4A'}
            strokeWidth={1} />
          <Text x={bodyX + bodyW - 62} y={bodyY + bodyH - 20} text="TARE"
            fontSize={6} fill={tareActive ? '#F0D080' : '#C0C0D0'}
            fontFamily="IBM Plex Mono"
            width={24} align="center" />
        </Group>
        <Rect x={bodyX + bodyW - 34} y={bodyY + bodyH - 22} width={24} height={12}
          fill="#4A4A5A" cornerRadius={3} stroke="#3A3A4A" strokeWidth={1} />
        <Text x={bodyX + bodyW - 34} y={bodyY + bodyH - 20} text="ON"
          fontSize={6} fill="#80D080" fontFamily="IBM Plex Mono"
          width={24} align="center" />

        {/* ── Leveling bubble ────────────────────────────────────────── */}
        <Circle x={bubbleX} y={bubbleY} radius={8}
          fill="#F8F8F0" stroke="#B0B0A0" strokeWidth={1} />
        <Line points={[bubbleX - 4, bubbleY, bubbleX + 4, bubbleY]}
          stroke="#D0D0C8" strokeWidth={0.5} />
        <Line points={[bubbleX, bubbleY - 4, bubbleX, bubbleY + 4]}
          stroke="#D0D0C8" strokeWidth={0.5} />
        <Circle x={bubbleX + 0.3} y={bubbleY - 0.2} radius={3}
          fill="#A8D8A0" opacity={0.7} stroke="#80B878" strokeWidth={0.5} />

        {/* ── Brand text ─────────────────────────────────────────────── */}
        <Text x={bodyX + 14} y={bodyY + 8} text="ANALYTICAL"
          fontSize={6.5} fill="#A0A0A0" fontFamily="IBM Plex Sans"
          fontStyle="bold" letterSpacing={1.5} />
        <Text x={bodyX + 14} y={bodyY + 17} text="BALANCE"
          fontSize={6} fill="#B0B0B0" fontFamily="IBM Plex Sans"
          letterSpacing={1} />
        <Text x={bodyX + 14} y={bodyY + 28} text="0.0001 g"
          fontSize={5.5} fill="#C0C0C0" fontFamily="IBM Plex Mono" />

        {/* ── Instruction hint ───────────────────────────────────────── */}
        <Text
          x={chamberX - 20} y={chamberY - 18}
          text={hintText}
          fontSize={9.5} fontFamily="IBM Plex Sans"
          fill={hintColor}
          width={chamberW + 40} align="center"
          opacity={0.9}
        />

      </Layer>
    </Stage>
  );
}
