import { useState, useEffect, useRef } from 'react';
import { Stage, Layer, Group, Rect, Line, Circle, Ellipse, Shape, Text } from 'react-konva';
import LabEnvironment from './LabEnvironment';
import {
  PALETTE, MONO, SANS, shade, housingFillV, panelFillV, steelFillH, steelFillV,
  glassBodyFill, glassStroke, sphereFill, contactShadow, hGradient, vGradient,
} from './labTheme';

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

// ── Decorative helpers (deterministic, no state) ────────────────────────────
function seeded(seed) {
  let a = seed * 2654435761;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Crystalline solids (salts) are drawn as a heap of crystals, fats as a waxy mound. */
function isCrystalSample(sample) {
  return /MGCL|SAL|CRIST|NACL|KCL/i.test(sample?.id || '');
}

/** Fibre texture of the weighing paper (inside the sheet quad). */
function drawPaperTexture(ctx) {
  const rnd = seeded(91);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-25, 3.5); ctx.lineTo(-19, -3.5); ctx.lineTo(19, -3.5); ctx.lineTo(25, 3.5);
  ctx.closePath();
  ctx.clip();
  ctx.lineWidth = 0.35;
  for (let k = 0; k < 46; k++) {
    const x = -25 + rnd() * 50;
    const y = -3.5 + rnd() * 7;
    const len = 1.5 + rnd() * 4;
    const ang = (rnd() - 0.5) * 0.9;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len * 0.4);
    ctx.strokeStyle = rnd() > 0.5 ? 'rgba(120,120,100,0.16)' : 'rgba(255,255,255,0.7)';
    ctx.stroke();
  }
  ctx.restore();
}

/** Heap of white, slightly translucent crystals (MgCl₂·6H₂O) resting at y≈6. */
function drawCrystalHeap(ctx, seed) {
  const rnd = seeded(seed * 17 + 3);
  // Soft base shadow
  ctx.beginPath();
  ctx.ellipse(0, 6.2, 15, 2, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(20, 28, 36, 0.3)';
  ctx.fill();
  const crystals = [];
  for (let k = 0; k < 64; k++) {
    const u = rnd() * 2 - 1;
    const h = 12 * Math.pow(Math.max(0, 1 - u * u), 0.8);
    crystals.push({
      x: u * 14,
      y: 5.5 - rnd() * h,
      s: 1.3 + rnd() * 1.9,
      a: rnd() * Math.PI,
      tone: Math.floor(rnd() * 4),
      glint: rnd() > 0.72,
    });
  }
  crystals.sort((p, q) => p.y - q.y);
  const tones = ['#FFFFFF', '#F1F5F8', '#DFE6EC', '#F8FAFB'];
  for (const c of crystals) {
    const dx = Math.cos(c.a) * c.s;
    const dy = Math.sin(c.a) * c.s * 0.7;
    ctx.beginPath();
    ctx.moveTo(c.x + dx, c.y + dy);
    ctx.lineTo(c.x - dy * 0.8, c.y + dx * 0.6);
    ctx.lineTo(c.x - dx, c.y - dy);
    ctx.lineTo(c.x + dy * 0.8, c.y - dx * 0.6);
    ctx.closePath();
    ctx.fillStyle = tones[c.tone];
    ctx.fill();
    ctx.lineWidth = 0.4;
    ctx.strokeStyle = 'rgba(78, 94, 110, 0.78)';
    ctx.stroke();
    if (c.glint) {
      ctx.beginPath();
      ctx.arc(c.x - c.s * 0.25, c.y - c.s * 0.25, 0.45, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.fill();
    }
  }
}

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
  // Uniform zoom of the whole scene (drag/drop maths stays in scene units).
  scale = 1,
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

  // Drop zone = the draft-shield chamber around the pan. Drops on the housing
  // front (display, keys) below the chamber floor no longer count as "on pan".
  const panZoneBottom = bodyY + 14;
  const isOverPan = (pos) =>
    Math.hypot(pos.x - panCX, pos.y - panBaseY) < SNAP_DISTANCE && pos.y <= panZoneBottom;

  // ── Sample drag handlers ──────────────────────────────────────────────────
  const handleDragMove = (e) => {
    const pos = e.target.position();
    setNearPan(isOverPan(pos));
  };

  const handleDragEnd = (e, sampleId) => {
    const pos = e.target.position();
    const overPan = isOverPan(pos);

    setNearPan(false);

    if (sampleId === activeSampleId) {
      // Currently on pan — remove if dragged far enough
      if (!overPan) {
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
    } else if (!activeSampleId && overPan) {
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
    const overPan = isOverPan(pos);

    setNearPan(false);

    if (vesselOnPan) {
      if (!overPan) {
        e.target.position({ x: shelfX, y: vesselHomeY });
        e.target.getLayer()?.batchDraw();
        if (onRemoveVessel) setTimeout(onRemoveVessel, 0);
      } else {
        e.target.position({ x: panCX, y: panY - 2 });
        e.target.getLayer()?.batchDraw();
      }
    } else if (overPan) {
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
  const hintColor = confirmed ? '#15803D'
    : needVesselHint ? '#B91C1C'
    : vesselOnPan && !tareActive && !activeSampleId ? '#A15C07'
    : '#1F5FAD';


  // ── Derived visual geometry (decorative only) ─────────────────────────────
  const standY = bodyY + bodyH + 6;                    // where the balance feet rest
  const rackTop = 34;
  const rackBottom = 40 + samples.length * shelfGap + 60;
  const rackLegH = Math.max(0, standY - rackBottom);
  const chamberBottom = bodyY + 10;
  const shieldTone = isStabilizing ? 0.10 : 0.07;

  return (
    <Stage width={Math.round(width * scale)} height={Math.round(height * scale)} scaleX={scale} scaleY={scale}>
      <Layer>

        {/* ── Room: wall + epoxy bench ──────────────────────────────── */}
        <LabEnvironment width={width} height={height} benchY={standY}
          backDepth={58} frontDepth={12} edgeH={10} />

        {/* ══════════════════════════════════════════════════════════════
            SAMPLE RACK (left side) — anodised aluminium rack on legs
        ══════════════════════════════════════════════════════════════ */}

        {/* Legs down to the bench + contact shadow */}
        <Ellipse x={58} y={standY + 1} {...contactShadow(58)} />
        <Rect x={14} y={rackBottom - 2} width={5} height={rackLegH + 2}
          {...steelFillH(14, 19)} listening={false} />
        <Rect x={97} y={rackBottom - 2} width={5} height={rackLegH + 2}
          {...steelFillH(97, 102)} listening={false} />
        <Rect x={10} y={standY - 3} width={96} height={4} cornerRadius={1.5}
          {...steelFillV(standY - 3, standY + 1)} listening={false} />

        {/* Rack back panel */}
        <Rect x={8} y={rackTop} width={100} height={rackBottom - rackTop}
          {...vGradient(rackTop, rackBottom, [0, '#E3E8EC', 0.5, '#D5DCE1', 1, '#C3CBD2'])}
          stroke="rgba(92, 106, 118, 0.55)" strokeWidth={1}
          cornerRadius={4}
          shadowColor="#1C2228" shadowBlur={10} shadowOffsetY={4} shadowOpacity={0.22} />
        {/* Side rails */}
        <Rect x={8} y={rackTop} width={5} height={rackBottom - rackTop}
          {...steelFillH(8, 13)} cornerRadius={[4, 0, 0, 4]} listening={false} />
        <Rect x={103} y={rackTop} width={5} height={rackBottom - rackTop}
          {...steelFillH(103, 108)} cornerRadius={[0, 4, 4, 0]} listening={false} />

        {/* Rack title plate */}
        <Rect x={22} y={16} width={72} height={15} cornerRadius={2}
          {...panelFillV(16, 31)} listening={false} />
        <Text x={8} y={19.5} text="Muestras"
          fontSize={9.5} fill="#E6EBEF" fontFamily={SANS}
          fontStyle="bold" letterSpacing={0.6} width={100} align="center" />

        {/* Shelf dividers (faint panel seams) */}
        {samples.map((_s, i) => (
          <Line
            key={`shelf-div-${i}`}
            points={[16, shelfStartY + i * shelfGap - 12, 100, shelfStartY + i * shelfGap - 12]}
            stroke="rgba(70, 84, 96, 0.18)" strokeWidth={1}
            opacity={i > 0 ? 1 : 0}
          />
        ))}
        {/* Divider above the weighing-paper slot */}
        <Line
          points={[16, vesselHomeY - 12, 100, vesselHomeY - 12]}
          stroke="rgba(70, 84, 96, 0.18)" strokeWidth={1}
        />

        {/* Shelf plates + label holders, one per sample slot */}
        {samples.map((s, i) => {
          const y = shelfStartY + i * shelfGap;
          return (
            <Group key={`shelf-${s.id}`} listening={false}>
              <Rect x={14} y={y + 11} width={88} height={5}
                fill="rgba(20, 28, 36, 0.16)" cornerRadius={2} />
              <Rect x={13} y={y + 8} width={90} height={3.5} cornerRadius={1}
                {...steelFillV(y + 8, y + 11.5)} />
              <Rect x={22} y={y + 12.5} width={66} height={14} cornerRadius={1.5}
                fill="#F7F8F9" stroke="rgba(92, 106, 118, 0.45)" strokeWidth={0.6} />
            </Group>
          );
        })}
        {/* Weighing-paper slot */}
        <Group listening={false}>
          <Rect x={14} y={vesselHomeY + 8} width={88} height={5}
            fill="rgba(20, 28, 36, 0.16)" cornerRadius={2} />
          <Rect x={13} y={vesselHomeY + 5} width={90} height={3.5} cornerRadius={1}
            {...steelFillV(vesselHomeY + 5, vesselHomeY + 8.5)} />
          <Rect x={20} y={vesselHomeY + 10} width={70} height={13} cornerRadius={1.5}
            fill="#F7F8F9" stroke="rgba(92, 106, 118, 0.45)" strokeWidth={0.6} />
        </Group>

        {/* ══════════════════════════════════════════════════════════════
            BALANCE (right side)
        ══════════════════════════════════════════════════════════════ */}

        {/* Contact shadow of the whole instrument */}
        <Ellipse x={balCX} y={standY + 1} {...contactShadow(bodyW * 0.62)} />

        {/* ── Balance body (main housing) ────────────────────────────── */}
        <Rect x={bodyX} y={bodyY} width={bodyW} height={bodyH}
          {...housingFillV(bodyY, bodyY + bodyH, '#E3E7EA')}
          stroke="rgba(96, 110, 122, 0.6)" strokeWidth={1}
          cornerRadius={[6, 6, 5, 5]} />
        {/* Top bevel (light catch on the rounded upper edge) */}
        <Rect x={bodyX + 3} y={bodyY + 1} width={bodyW - 6} height={4}
          {...vGradient(bodyY + 1, bodyY + 5, [0, 'rgba(255,255,255,0.95)', 1, 'rgba(255,255,255,0)'])}
          cornerRadius={[5, 5, 0, 0]} />
        {/* Bottom plinth */}
        <Rect x={bodyX + 3} y={bodyY + bodyH - 5} width={bodyW - 6} height={4}
          {...vGradient(bodyY + bodyH - 5, bodyY + bodyH - 1, [0, '#A9B2BA', 1, '#7D8790'])}
          cornerRadius={2} />

        {/* ── Levelling feet (rubber) ─────────────────────────────────── */}
        <Circle x={bodyX + 16} y={bodyY + bodyH + 2} radius={5} fill="#2B3036" />
        <Circle x={bodyX + bodyW - 16} y={bodyY + bodyH + 2} radius={5} fill="#2B3036" />
        <Circle x={bodyX + 16} y={bodyY + bodyH + 1} radius={3} fill="#4A525A" />
        <Circle x={bodyX + bodyW - 16} y={bodyY + bodyH + 1} radius={3} fill="#4A525A" />

        {/* ── Glass draft shield ─────────────────────────────────────── */}
        {/* Back panel (rear glass, seen through the chamber) */}
        <Rect x={chamberX + 4} y={chamberY} width={chamberW - 8} height={chamberH}
          {...vGradient(chamberY, chamberBottom, [
            0, 'rgba(214, 226, 234, 0.62)',
            0.6, 'rgba(198, 212, 222, 0.5)',
            1, 'rgba(176, 190, 200, 0.62)',
          ])}
          stroke={PALETTE.glassEdgeSoft} strokeWidth={0.8}
          cornerRadius={[3, 3, 0, 0]} />
        {/* Left sliding door (glass seen edge-on, aluminium frame) */}
        <Rect x={chamberX} y={chamberY} width={6} height={chamberH}
          {...steelFillH(chamberX, chamberX + 6)}
          stroke="rgba(70, 84, 96, 0.6)" strokeWidth={0.6}
          cornerRadius={[2, 0, 0, 0]} />
        {/* Right sliding door */}
        <Rect x={chamberX + chamberW - 6} y={chamberY} width={6} height={chamberH}
          {...steelFillH(chamberX + chamberW - 6, chamberX + chamberW)}
          stroke="rgba(70, 84, 96, 0.6)" strokeWidth={0.6}
          cornerRadius={[0, 2, 0, 0]} />
        {/* Top rail + lid */}
        <Rect x={chamberX - 2} y={chamberY - 5} width={chamberW + 4} height={7}
          {...steelFillV(chamberY - 5, chamberY + 2)}
          stroke="rgba(70, 84, 96, 0.55)" strokeWidth={0.6}
          cornerRadius={[3, 3, 1, 1]} />
        <Rect x={chamberX} y={chamberY} width={chamberW} height={5}
          {...vGradient(chamberY, chamberY + 5, [0, 'rgba(40, 50, 60, 0.35)', 1, 'rgba(40, 50, 60, 0)'])} />
        {/* Door handles on the lid */}
        <Rect x={chamberX + 14} y={chamberY - 9} width={22} height={4} cornerRadius={2}
          {...panelFillV(chamberY - 9, chamberY - 5)} />
        <Rect x={chamberX + chamberW - 36} y={chamberY - 9} width={22} height={4} cornerRadius={2}
          {...panelFillV(chamberY - 9, chamberY - 5)} />
        {/* Glass reflections (rear panel) */}
        <Rect x={chamberX + 12} y={chamberY + 10} width={2} height={chamberH - 25}
          {...vGradient(chamberY + 10, chamberY + chamberH - 15, [0, 'rgba(255,255,255,0.7)', 1, 'rgba(255,255,255,0)'])}
          cornerRadius={1} />
        <Rect x={chamberX + chamberW - 14} y={chamberY + 10} width={2} height={chamberH - 25}
          {...vGradient(chamberY + 10, chamberY + chamberH - 15, [0, 'rgba(255,255,255,0.5)', 1, 'rgba(255,255,255,0)'])}
          cornerRadius={1} />

        {/* ── Chamber floor (stainless plate) ─────────────────────────── */}
        <Rect x={chamberX + 8} y={panBaseY + 3} width={chamberW - 16} height={3}
          {...steelFillV(panBaseY + 3, panBaseY + 6)} cornerRadius={1} />
        <Ellipse x={panCX} y={panBaseY + 4} radiusX={panRadius + 4} radiusY={4}
          fill="rgba(20, 26, 32, 0.22)" listening={false} />

        {/* ── Pan support pillar ─────────────────────────────────────── */}
        <Rect x={panCX - 4} y={panY + 3} width={8}
          height={Math.max(1, panBaseY - panY + 4)}
          {...steelFillH(panCX - 4, panCX + 4)}
          stroke="rgba(70, 84, 96, 0.5)" strokeWidth={0.6}
          cornerRadius={2} />

        {/* ── Weighing pan (Ø 70 stainless, seen from slightly above) ── */}
        {/* Shadow on the chamber floor */}
        <Circle x={panCX + 1} y={panBaseY + 2} radius={panRadius}
          scaleY={0.12} fill="#0E1418" opacity={0.18} listening={false} />
        {/* Pan rim (side wall) */}
        <Circle x={panCX} y={panY + 2.2} radius={panRadius}
          scaleY={0.19}
          {...steelFillH(-panRadius, panRadius)}
          stroke="rgba(60, 72, 84, 0.75)" strokeWidth={1.2} />
        {/* Pan top face — brushed */}
        <Circle x={panCX} y={panY} radius={panRadius - 0.5}
          scaleY={0.17}
          {...hGradient(-panRadius, panRadius, [
            0, '#9AA3AB', 0.22, '#DCE1E5', 0.45, '#F6F8F9', 0.62, '#C3CAD0', 1, '#8B949C',
          ])} />
        {/* Brushed concentric lines */}
        <Shape
          listening={false}
          sceneFunc={(ctx) => {
            ctx.save();
            ctx.translate(panCX, panY);
            ctx.scale(1, 0.17);
            for (let r = 5; r < panRadius - 1; r += 3) {
              ctx.beginPath();
              ctx.arc(0, 0, r, 0, Math.PI * 2);
              ctx.strokeStyle = r % 2 ? 'rgba(255,255,255,0.22)' : 'rgba(60,72,84,0.10)';
              ctx.lineWidth = 0.8;
              ctx.stroke();
            }
            ctx.restore();
          }}
        />
        {/* Rim highlight */}
        <Circle x={panCX} y={panY} radius={panRadius - 1}
          scaleY={0.17}
          stroke="rgba(255,255,255,0.75)" strokeWidth={0.8} fill="rgba(0,0,0,0)" />
        {/* Specular glint */}
        <Line
          points={[
            panCX - 24, panY - 1.2,
            panCX - 10, panY - 3.6,
            panCX + 4, panY - 3.8,
            panCX - 10, panY - 2.2,
          ]}
          closed fill="white" opacity={0.55} tension={0.3}
        />

        {/* ── Proximity feedback (soft halo over the pan) ─────────────── */}
        <Circle x={panCX} y={panBaseY} radius={panRadius + 18}
          scaleY={0.55}
          fillRadialGradientStartPoint={{ x: 0, y: 0 }}
          fillRadialGradientStartRadius={0}
          fillRadialGradientEndPoint={{ x: 0, y: 0 }}
          fillRadialGradientEndRadius={panRadius + 18}
          fillRadialGradientColorStops={[0, 'rgba(31,95,173,0.32)', 0.7, 'rgba(31,95,173,0.14)', 1, 'rgba(31,95,173,0)']}
          opacity={nearPan ? 1 : 0} listening={false} />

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

          {/* Soft shadow under the sheet */}
          <Ellipse x={0} y={4.5} radiusX={24} radiusY={2.2}
            fill="rgba(10, 16, 22, 0.22)" listening={false} />
          {/* Sheet (square paper in perspective, corners slightly raised) */}
          <Line
            points={[-25, 3.5, -19, -3.5, 19, -3.5, 25, 3.5]}
            closed
            {...vGradient(-3.5, 3.5, [0, '#FFFFFD', 0.6, '#F3F3EC', 1, '#E2E2D8'])}
            stroke="rgba(140, 140, 124, 0.75)" strokeWidth={0.6}
            lineJoin="round"
          />
          {/* Paper fibre texture */}
          <Shape listening={false} sceneFunc={drawPaperTexture} />
          {/* Diagonal creases (folded to form a shallow dish) */}
          <Line
            points={[-25, 3.5, 0, 0, 19, -3.5]}
            stroke="rgba(150, 150, 135, 0.45)" strokeWidth={0.5}
          />
          {/* Front edge thickness */}
          <Line
            points={[-25, 3.5, 25, 3.5]}
            stroke="rgba(170, 170, 156, 0.9)" strokeWidth={1}
          />

          {/* Label */}
          <Text x={-32} y={12} text="Papel de pesada"
            fontSize={8.5} fill={vesselOnPan ? '#1F5FAD' : PALETTE.labelOnWall}
            fontFamily={SANS} fontStyle={vesselOnPan ? 'bold' : 'normal'}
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
          const crystal = isCrystalSample(sample);
          const base = sample.color || '#F5E6C8';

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

              {/* Watch glass (only while stored on the rack) */}
              <Line
                points={[-18, 2.5, -9, 6.8, 0, 7.8, 9, 6.8, 18, 2.5, 9, 4.6, 0, 5.2, -9, 4.6]}
                closed tension={0.25}
                {...glassBodyFill(-18, 18)}
                {...glassStroke}
                strokeWidth={0.8}
                opacity={isOnPan ? 0 : 1}
                listening={false}
              />
              <Line
                points={[-14, 3.6, -4, 6.4, 8, 6.2]}
                stroke="rgba(255,255,255,0.8)" strokeWidth={0.8} tension={0.4}
                opacity={isOnPan ? 0 : 1}
                listening={false}
              />

              {/* Sample mound — solid fat (waxy, soft sheen) */}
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
                closed tension={0.35}
                fillRadialGradientStartPoint={{ x: -3, y: -6 }}
                fillRadialGradientStartRadius={0}
                fillRadialGradientEndPoint={{ x: 0, y: -1 }}
                fillRadialGradientEndRadius={15}
                fillRadialGradientColorStops={[
                  0, shade(base, 0.7),
                  0.45, base,
                  1, shade(base, -0.28),
                ]}
                stroke={shade(base, -0.38, 0.75)}
                strokeWidth={0.6}
                opacity={crystal ? 0 : 1}
              />
              {/* Fat: specular sheen */}
              <Line
                points={[-5, -6, 1, -8, 6, -6, 1, -4.5]}
                closed tension={0.4} fill="white" opacity={crystal ? 0 : 0.45}
                listening={false}
              />
              {/* Sample mound — crystalline salt heap */}
              <Shape
                listening={false}
                opacity={crystal ? 1 : 0}
                scaleX={1.25} scaleY={1.2}
                sceneFunc={(ctx) => drawCrystalHeap(ctx, i + 1)}
              />

              {/* Label */}
              <Text x={-28} y={isOnPan ? -27 : 14.5} text={sample.label}
                fontSize={10} fill={isOnPan ? '#1F5FAD' : PALETTE.labelOnWall}
                fontFamily={SANS} fontStyle={isOnPan ? 'bold' : 'normal'}
                width={56} align="center" />

              {/* "On balance" badge — shown when sample is on pan */}
              <Rect x={-20} y={isOnPan ? -43 : 26} width={40} height={13}
                fill="#E8F0FA" cornerRadius={2} stroke="rgba(31,95,173,0.55)" strokeWidth={0.6}
                opacity={isOnPan ? 1 : 0} />
              <Text x={-20} y={isOnPan ? -40.5 : 28.5} text="En plato"
                fontSize={7.5} fill="#1F5FAD" fontFamily={SANS}
                width={40} align="center"
                opacity={isOnPan ? 1 : 0} />
            </Group>
          );
        })}

        {/* ── Front glass of the draft shield (in front of the pan) ───── */}
        <Rect
          x={chamberX + 6} y={chamberY + 2} width={chamberW - 12} height={chamberBottom - chamberY - 2}
          fillLinearGradientStartPoint={{ x: 0, y: 0 }}
          fillLinearGradientEndPoint={{ x: chamberW - 12, y: chamberBottom - chamberY - 2 }}
          fillLinearGradientColorStops={[
            0, `rgba(255,255,255,${shieldTone + 0.06})`,
            0.26, 'rgba(255,255,255,0.02)',
            0.34, 'rgba(255,255,255,0.16)',
            0.38, 'rgba(255,255,255,0.03)',
            0.44, 'rgba(255,255,255,0.09)',
            0.48, 'rgba(255,255,255,0)',
            1, 'rgba(190,208,220,0.10)',
          ]}
          stroke="rgba(120, 146, 162, 0.35)" strokeWidth={0.6}
          listening={false}
        />

        {/* ── Digital display ────────────────────────────────────────── */}
        {/* Display bezel (dark anodised, inset in the housing) */}
        <Rect x={displayX - 4} y={displayY - 4} width={displayW + 8} height={displayH + 8}
          {...panelFillV(displayY - 4, displayY + displayH + 4)} cornerRadius={4}
          stroke="rgba(255,255,255,0.55)" strokeWidth={0.8} />
        {/* Display screen */}
        <Rect x={displayX} y={displayY} width={displayW} height={displayH}
          fill="#04070A" cornerRadius={2} />
        {/* Backlight */}
        <Rect x={displayX + 1} y={displayY + 1} width={displayW - 2} height={displayH - 2}
          {...vGradient(displayY, displayY + displayH, isStabilizing
            ? [0, '#0B1C2A', 1, '#06101A']
            : [0, '#0A1926', 1, '#050D15'])}
          cornerRadius={2} />
        {/* Value */}
        <Text
          x={displayX + 4} y={displayY + 4}
          text={displayText}
          fontSize={16} fontFamily={MONO} fontStyle="bold"
          fill={isStabilizing ? '#A9DCFF' : '#E6F5FF'}
          shadowColor="#58B8FF" shadowBlur={6} shadowOpacity={0.75}
          width={displayW - 22} align="right"
        />
        {/* Unit */}
        <Text
          x={displayX + displayW - 18} y={displayY + displayH - 12}
          text="g" fontSize={9} fontFamily={MONO}
          fill="#CDEBFF" opacity={0.85}
        />
        {/* Stability indicator */}
        <Circle
          x={displayX + 9} y={displayY + displayH / 2}
          radius={3}
          fill={isStabilizing ? '#58B8FF' : '#9FE3B8'}
          shadowColor={isStabilizing ? '#58B8FF' : '#6FE39A'} shadowBlur={5}
          opacity={isStabilizing ? 0.45 : 0.95}
        />
        {/* NET flag — visible while a tare is active */}
        <Text
          x={displayX + 4} y={displayY + displayH - 11}
          text="NET" fontSize={6.5} fontFamily={MONO} fontStyle="bold"
          fill="#FFC24A"
          opacity={tareActive ? 0.95 : 0}
        />
        {/* Screen glass glare */}
        <Rect x={displayX + 1} y={displayY + 1} width={displayW - 2} height={displayH * 0.45}
          {...vGradient(displayY, displayY + displayH * 0.45, [0, 'rgba(255,255,255,0.10)', 1, 'rgba(255,255,255,0)'])}
          cornerRadius={[2, 2, 0, 0]} listening={false} />

        {/* ── Control keys ───────────────────────────────────────────── */}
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
          {/* Key well */}
          <Rect x={bodyX + bodyW - 63} y={bodyY + bodyH - 23} width={26} height={15}
            fill="rgba(30, 38, 46, 0.28)" cornerRadius={3.5} listening={false} />
          <Rect x={bodyX + bodyW - 62} y={bodyY + bodyH - 22} width={24} height={12}
            {...vGradient(bodyY + bodyH - 22, bodyY + bodyH - 10, tareActive
              ? [0, '#6A7480', 1, '#424A54']
              : [0, '#5C6570', 1, '#323940'])}
            cornerRadius={3}
            stroke={tareActive ? '#FFC24A' : 'rgba(20, 26, 32, 0.8)'}
            strokeWidth={tareActive ? 1 : 0.6}
            shadowColor="#000" shadowBlur={2} shadowOffsetY={1} shadowOpacity={0.35} />
          <Text x={bodyX + bodyW - 62} y={bodyY + bodyH - 19.5} text="TARE"
            fontSize={6} fill={tareActive ? '#FFD98A' : '#E3E8EC'}
            fontFamily={MONO} fontStyle="bold"
            width={24} align="center" />
        </Group>
        <Rect x={bodyX + bodyW - 35} y={bodyY + bodyH - 23} width={26} height={15}
          fill="rgba(30, 38, 46, 0.28)" cornerRadius={3.5} listening={false} />
        <Rect x={bodyX + bodyW - 34} y={bodyY + bodyH - 22} width={24} height={12}
          {...vGradient(bodyY + bodyH - 22, bodyY + bodyH - 10, [0, '#5C6570', 1, '#323940'])}
          cornerRadius={3} stroke="rgba(20, 26, 32, 0.8)" strokeWidth={0.6}
          shadowColor="#000" shadowBlur={2} shadowOffsetY={1} shadowOpacity={0.35} />
        <Text x={bodyX + bodyW - 34} y={bodyY + bodyH - 19.5} text="ON"
          fontSize={6} fill="#9FE3B8" fontFamily={MONO} fontStyle="bold"
          width={24} align="center" />
        {/* Power LED */}
        <Circle x={bodyX + bodyW - 12} y={bodyY + bodyH - 26} radius={1.6}
          fill="#5CF29A" shadowColor="#5CF29A" shadowBlur={4} listening={false} />

        {/* ── Levelling bubble ───────────────────────────────────────── */}
        <Circle x={bubbleX} y={bubbleY} radius={8}
          {...vGradient(-8, 8, [0, '#9AA4AD', 1, '#E9EDF0'])}
          stroke="rgba(70, 84, 96, 0.7)" strokeWidth={0.8} />
        <Circle x={bubbleX} y={bubbleY} radius={6.2}
          fillRadialGradientStartPoint={{ x: 0, y: 0 }}
          fillRadialGradientStartRadius={0}
          fillRadialGradientEndPoint={{ x: 0, y: 0 }}
          fillRadialGradientEndRadius={6.2}
          fillRadialGradientColorStops={[0, 'rgba(220, 240, 214, 0.95)', 1, 'rgba(150, 190, 150, 0.9)']}
          listening={false} />
        <Circle x={bubbleX} y={bubbleY} radius={3.6}
          stroke="rgba(40, 60, 40, 0.55)" strokeWidth={0.5} fill="rgba(0,0,0,0)"
          listening={false} />
        <Line points={[bubbleX - 4, bubbleY, bubbleX + 4, bubbleY]}
          stroke="rgba(40, 60, 40, 0)" strokeWidth={0.5} />
        <Line points={[bubbleX, bubbleY - 4, bubbleX, bubbleY + 4]}
          stroke="rgba(40, 60, 40, 0)" strokeWidth={0.5} />
        <Circle x={bubbleX + 0.3} y={bubbleY - 0.2} radius={2.6}
          {...sphereFill(2.6, '#F4FFF2')} opacity={0.95} />

        {/* ── Model plate ────────────────────────────────────────────── */}
        <Text x={bodyX + 34} y={bodyY + bodyH - 21} text="ANALYTICAL BALANCE"
          fontSize={5.8} fill="#5A6672" fontFamily={SANS}
          fontStyle="bold" letterSpacing={1.1} width={100} align="center" />
        <Text x={bodyX + 34} y={bodyY + bodyH - 13} text="Max 220 g   d = 0.1 mg"
          fontSize={5.4} fill="#7A858F" fontFamily={MONO}
          width={100} align="center" />
        <Text x={displayX + displayW + 8} y={displayY + 2} text="ext. cal"
          fontSize={5} fill="#8A949D" fontFamily={MONO} />

        {/* ── Instruction hint ───────────────────────────────────────── */}
        <Text
          x={chamberX - 20} y={chamberY - 24}
          text={hintText}
          fontSize={9.5} fontFamily={SANS} fontStyle="bold"
          fill={hintColor}
          width={chamberW + 40} align="center"
          opacity={0.95}
        />

      </Layer>
    </Stage>
  );
}
