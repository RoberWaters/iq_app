import { useCallback, useState, useEffect, useRef } from 'react';
import { Stage, Layer } from 'react-konva';
import Burette from './Burette';
import LabEnvironment from './LabEnvironment';
import Erlenmeyer from './Erlenmeyer';
import DropAnimation from './DropAnimation';
import PourAnimation from './PourAnimation';
import PrecipitateEffect from './PrecipitateEffect';
import StirringEffect from './StirringEffect';
import IndicatorDiffusion from './IndicatorDiffusion';
import MagneticStirrer from './MagneticStirrer';
import StirBar from './StirBar';
import useTitration from '../../hooks/useTitration';
import useSimulatorStore from '../../store/useSimulatorStore';
import useTitrationStore from '../../store/useTitrationStore';
import { interpolateColorHSL } from '../../utils/colorInterpolation';
import { getFlaskCapacity } from '../../utils/flaskCapacity';

function isNearWhite(hex) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex || '');
  if (!m) return false;
  const [r, g, b] = [m[1], m[2], m[3]].map((h) => parseInt(h, 16));
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 > 0.9;
}

export default function LabBench({ width = 500, height = 650 }) {
  const { volumeAdded, maxBuretteVolume, currentColor, isDropping, progress } = useTitration();
  const { practiceConfig, measuredValue } = useSimulatorStore();
  const {
    stirrerOn, stirrerSpeed, stirBarInFlask, dropSeq,
    setStirBarInFlask, toggleStirrer, setStirrerSpeed, setVisibleColor,
  } = useTitrationStore();

  const titrationConfig = practiceConfig?.titration || {};

  // Configurable colors from practice config
  const buretteLiquidColor = titrationConfig.titrantColor || '#C8D8E8';
  const dropColor = titrationConfig.dropColor || '#F0F0F0';
  // Colorless titrants (HCl, AgNO₃, KSCN: #F0F0F0 / #F8F8FF) are invisible on the
  // white canvas; draw drops and the stream with the faint blue-grey of water
  // seen against a white background.
  const visibleDropColor = isNearWhite(dropColor) ? '#AFC4D6' : dropColor;
  // Flask capacity (mL) scales the Erlenmeyer graduations so the level reads
  // correctly (P6: 35 mL in the 100 mL flask → level on the "35" position).
  // Falls back to the sample container's catalog capacity (P3: 50 mL, P4: 100 mL).
  const flaskCapacity = getFlaskCapacity(practiceConfig);
  // Starting level: practices with a variable aliquot (P3: 10/20/25 mL pipette)
  // start at aliquot / capacity; others use the configured level.
  const fillByVolume = titrationConfig.flaskFillLevelByVolume;
  const baseFill = (fillByVolume && measuredValue)
    ? measuredValue / flaskCapacity
    : (titrationConfig.flaskFillLevel || 0.44);
  // The titrant really ends up in the flask: the level rises with every mL
  // delivered (capped just below the rim — P3's 25 mL variant would overflow a
  // real 50 mL flask, see practicas.md).
  const flaskFillLevel = Math.min(0.97, baseFill + volumeAdded / flaskCapacity);

  // ── Localized vs uniform color mechanic with progressive mixing ─────────
  const isStirring = stirrerOn && stirBarInFlask;
  const [lastMixedColor, setLastMixedColor] = useState(() => currentColor);

  // Keep lastMixedColor synced with store before titration starts
  useEffect(() => {
    if (volumeAdded === 0) setLastMixedColor(currentColor); // eslint-disable-line react-hooks/set-state-in-effect
  }, [currentColor, volumeAdded]);

  // Progressive mixing animation state
  const [mixingProgress, setMixingProgress] = useState(0); // 0 = unmixed, 1 = fully mixed
  const mixingRafRef = useRef(null);
  const mixingStartRef = useRef(null);
  const mixBaseColorRef = useRef(null);
  const mixTargetColorRef = useRef(null);
  const mixBaseSpotOpaRef = useRef(0);
  const prevIsStirringRef = useRef(isStirring);
  const MIXING_DURATION = 2200;

  useEffect(() => {
    const wasStirring = prevIsStirringRef.current;
    prevIsStirringRef.current = isStirring;

    if (isStirring && !wasStirring && volumeAdded > 0) {
      // Just turned ON — start progressive mixing
      mixBaseColorRef.current = lastMixedColor;
      mixTargetColorRef.current = currentColor;
      const baseSpot = currentColor !== lastMixedColor
        ? Math.min(0.7, 0.15 + progress * 0.5) : 0;
      mixBaseSpotOpaRef.current = baseSpot;
      mixingStartRef.current = performance.now();

      const tick = (now) => {
        const elapsed = now - mixingStartRef.current;
        const t = Math.min(1, elapsed / MIXING_DURATION);
        const eased = t * (2 - t); // easeOutQuad
        setMixingProgress(eased); // eslint-disable-line react-hooks/set-state-in-effect

        if (t < 1) {
          mixingRafRef.current = requestAnimationFrame(tick);
        } else {
          setMixingProgress(1); // eslint-disable-line react-hooks/set-state-in-effect
          setLastMixedColor(mixTargetColorRef.current); // eslint-disable-line react-hooks/set-state-in-effect
          mixingRafRef.current = null;
        }
      };
      if (mixingRafRef.current) cancelAnimationFrame(mixingRafRef.current);
      mixingRafRef.current = requestAnimationFrame(tick);
    } else if (isStirring && wasStirring) {
      // Already stirring — keep synced with new drops
      setLastMixedColor(currentColor); // eslint-disable-line react-hooks/set-state-in-effect
      setMixingProgress(1); // eslint-disable-line react-hooks/set-state-in-effect
    } else if (!isStirring && wasStirring) {
      // Turned OFF — stop animation, freeze current state
      if (mixingRafRef.current) cancelAnimationFrame(mixingRafRef.current);
      mixingRafRef.current = null;
      setMixingProgress(0); // eslint-disable-line react-hooks/set-state-in-effect
    }

    return () => {
      if (mixingRafRef.current) cancelAnimationFrame(mixingRafRef.current);
    };
  }, [isStirring, currentColor]); // eslint-disable-line react-hooks/exhaustive-deps

  // Compute displayed flask color: interpolate during mixing transition
  let flaskDisplayColor;
  if (isStirring && mixingProgress < 1 && mixBaseColorRef.current) {
    flaskDisplayColor = interpolateColorHSL(
      mixBaseColorRef.current, mixTargetColorRef.current, mixingProgress
    );
  } else if (isStirring) {
    flaskDisplayColor = currentColor;
  } else {
    flaskDisplayColor = lastMixedColor;
  }

  // Publish what the student actually sees, so the side swatch matches the
  // flask instead of revealing the true mixed color of an unstirred solution.
  useEffect(() => {
    setVisibleColor(flaskDisplayColor);
  }, [flaskDisplayColor, setVisibleColor]);

  // Spot opacity: fades out during mixing transition
  const rawSpotOpacity = !isStirring && volumeAdded > 0 && currentColor !== lastMixedColor
    ? Math.min(0.7, 0.15 + progress * 0.5) : 0;
  const spotOpacity = isStirring && mixingProgress < 1 && mixBaseSpotOpaRef.current > 0
    ? mixBaseSpotOpaRef.current * (1 - mixingProgress)
    : rawSpotOpacity;

  // ── Transient drop spot (P7 permanganate) ───────────────────────────────
  // Before the equivalence point each KMnO₄ drop looks blackish-violet where
  // it lands and then fades as MnO₄⁻ is reduced to colourless Mn²⁺. The spot
  // is re-armed on every drop and held while the stream runs; it fades faster
  // when the stirrer is mixing. Past the endpoint the excess persists, so the
  // regular unmixed-colour spot (above) takes over.
  const transientColor = titrationConfig.transientDropColor || null;
  const [transientOpacity, setTransientOpacity] = useState(0);
  const transientRafRef = useRef(null);
  const transientPulseRef = useRef(0);
  const TRANSIENT_PEAK = 0.75;

  useEffect(() => {
    if (!transientColor || dropSeq === 0 || progress >= 1) return;
    transientPulseRef.current = performance.now();
    setTransientOpacity(TRANSIENT_PEAK);
  }, [dropSeq]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!transientColor) return undefined;
    if (isDropping && progress < 1) {
      // Stream running: keep the dark plume at its peak
      transientPulseRef.current = performance.now();
      setTransientOpacity(TRANSIENT_PEAK);
    }
    return undefined;
  }, [transientColor, isDropping, volumeAdded, progress]);

  useEffect(() => {
    if (!transientColor || transientOpacity <= 0 || isDropping) return undefined;
    const fadeMs = isStirring ? 600 : 1800;
    const tick = (now) => {
      const t = Math.min(1, (now - transientPulseRef.current) / fadeMs);
      const next = TRANSIENT_PEAK * (1 - t);
      setTransientOpacity(next <= 0.01 ? 0 : next);
      if (t < 1) transientRafRef.current = requestAnimationFrame(tick);
    };
    transientRafRef.current = requestAnimationFrame(tick);
    return () => {
      if (transientRafRef.current) cancelAnimationFrame(transientRafRef.current);
    };
  }, [transientColor, transientOpacity > 0, isDropping, isStirring]); // eslint-disable-line react-hooks/exhaustive-deps

  // Precipitate layers — support static and dynamic (growing) layers
  const rawLayers = titrationConfig.precipitate?.layers || [];
  const precipitateLayers = rawLayers.map(layer => {
    if (layer.dynamic) {
      const scaledOpacity = layer.opacity * Math.min(1, progress);
      const scaledDensity = (layer.density || 0.5) * Math.min(1, progress);
      return { ...layer, opacity: scaledOpacity, density: scaledDensity };
    }
    return layer;
  });
  const hasPrecipitate = precipitateLayers.length > 0;

  const buretteX = width / 2;
  const buretteY = 30;
  const erlenmeyerX = width / 2;
  const erlenmeyerY = 360;

  // Erlenmeyer body dimensions (must match Erlenmeyer component)
  const bodyWidth = 140;
  const bodyHeight = 120;
  const neckHeight = 40;

  // Flask bottom = erlenmeyerY + neckHeight + bodyHeight
  const flaskBottomY = erlenmeyerY + neckHeight + bodyHeight;
  const stirrerY = flaskBottomY + 2;

  // Stir bar rest position (on the stirrer ceramic surface, to the left of the flask)
  const stirBarRestX = erlenmeyerX - 105;
  const stirBarRestY = stirrerY + 12;

  // Bench level = bottom of the stirrer (ceramic top 24 px + control panel 32 px).
  const benchY = stirrerY + 56;
  // Burette tip (stopcock + 16 px nozzle) and current liquid surface in the flask:
  // drops and the stream fall from the real tip all the way to the liquid.
  const buretteTipY = buretteY + 260 + 36;
  const liquidSurfaceY = erlenmeyerY + neckHeight + bodyHeight * (1 - flaskFillLevel);

  const handlePlaceBar = useCallback(() => setStirBarInFlask(true), [setStirBarInFlask]);
  const handleRemoveBar = useCallback(() => setStirBarInFlask(false), [setStirBarInFlask]);
  const handleSpeedUp = useCallback(() => setStirrerSpeed(Math.min(5, stirrerSpeed + 1)), [stirrerSpeed, setStirrerSpeed]);
  const handleSpeedDown = useCallback(() => setStirrerSpeed(Math.max(1, stirrerSpeed - 1)), [stirrerSpeed, setStirrerSpeed]);

  return (
    <div className="lab-bench-container">
      <Stage width={width} height={height}>
        <Layer>
          {/* Lab room: tiled wall + epoxy bench (purely decorative) */}
          <LabEnvironment width={width} height={height} benchY={benchY} />

          {/* Burette */}
          <Burette
            x={buretteX}
            y={buretteY}
            volumeAdded={volumeAdded}
            maxVolume={maxBuretteVolume}
            liquidColor={buretteLiquidColor}
            standBaseY={benchY}
            rodOffset={-125}
          />

          {/* Magnetic stirrer plate (behind flask, with built-in controls) */}
          <MagneticStirrer
            x={erlenmeyerX}
            y={stirrerY}
            isOn={stirrerOn}
            speed={stirrerSpeed}
            stirBarInFlask={stirBarInFlask}
            onToggle={toggleStirrer}
            onSpeedUp={handleSpeedUp}
            onSpeedDown={handleSpeedDown}
          />

          {/* Erlenmeyer flask */}
          <Erlenmeyer
            x={erlenmeyerX}
            y={erlenmeyerY}
            liquidColor={flaskDisplayColor}
            fillLevel={flaskFillLevel}
            isStirring={isStirring}
            stirSpeed={stirrerSpeed}
            capacity={flaskCapacity}
          />

          {/* One falling drop per "Gota" / "Gota fina" click (tip → liquid surface) */}
          <DropAnimation
            x={buretteX}
            startY={buretteTipY}
            endY={liquidSurfaceY}
            isDropping={false}
            trigger={dropSeq}
            color={visibleDropColor}
          />

          {/* Continuous thin stream while "Chorro" is held */}
          <PourAnimation
            fromX={buretteX}
            fromY={buretteTipY}
            toX={buretteX}
            toY={liquidSurfaceY}
            isPouring={isDropping}
            color={visibleDropColor}
          />

          {/* Indicator/titrant dye diffusing inside liquid when stirrer OFF */}
          <IndicatorDiffusion
            x={erlenmeyerX}
            y={erlenmeyerY}
            neckHeight={neckHeight}
            bodyHeight={bodyHeight}
            bodyWidth={bodyWidth}
            fillLevel={flaskFillLevel}
            color={currentColor}
            opacity={spotOpacity}
          />

          {/* Transient dark spot of each titrant drop that fades on reacting
              (permanganate) — always rendered, opacity 0 when unused */}
          <IndicatorDiffusion
            x={erlenmeyerX}
            y={erlenmeyerY}
            neckHeight={neckHeight}
            bodyHeight={bodyHeight}
            bodyWidth={bodyWidth}
            fillLevel={flaskFillLevel}
            color={transientColor || '#000000'}
            opacity={transientColor ? transientOpacity : 0}
          />

          {/* Liquid stirring effect (vortex + swirl lines when stirrer is on) */}
          <StirringEffect
            x={erlenmeyerX}
            y={erlenmeyerY}
            bodyWidth={bodyWidth}
            bodyHeight={bodyHeight}
            neckHeight={neckHeight}
            fillLevel={flaskFillLevel}
            isStirring={isStirring}
            speed={stirrerSpeed}
            liquidColor={flaskDisplayColor}
          />

          {/* Precipitate inside flask — always rendered, opacity-controlled */}
          <PrecipitateEffect
            x={erlenmeyerX}
            y={erlenmeyerY + neckHeight}
            width={bodyWidth * 0.7}
            height={bodyHeight}
            layers={precipitateLayers}
            visible={hasPrecipitate}
            isStirring={isStirring}
            stirSpeed={stirrerSpeed}
          />

          {/* Stir bar (draggable in/out of flask, spins when active) */}
          <StirBar
            flaskCenterX={erlenmeyerX}
            flaskMouthY={erlenmeyerY}
            flaskNeckHeight={neckHeight}
            flaskBodyHeight={bodyHeight}
            restX={stirBarRestX}
            restY={stirBarRestY}
            isInFlask={stirBarInFlask}
            stirrerOn={stirrerOn}
            speed={stirrerSpeed}
            onPlaceInFlask={handlePlaceBar}
            onRemoveFromFlask={handleRemoveBar}
          />
        </Layer>
      </Stage>
    </div>
  );
}
