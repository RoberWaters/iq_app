import { useCallback, useEffect, useRef } from 'react';
import useTitrationStore from '../store/useTitrationStore';

/**
 * Hook that provides titration control methods
 */
export default function useTitration() {
  const streamInterval = useRef(null);

  const {
    volumeAdded, expectedVolume, currentColor, visibleColor, maxBuretteVolume,
    fineVolume, dropVolume, streamVolume,
    addDrop, addStream, addVolume, isDropping, setIsDropping, bumpDrop,
    isNearEndpoint, isPastEndpoint, getProgress,
  } = useTitrationStore();

  const buretteLevel = volumeAdded;
  const progress = getProgress();

  const handleDrop = useCallback(() => {
    addDrop();
    bumpDrop();
  }, [addDrop, bumpDrop]);

  // Fine control: add the small fine increment (e.g. 0.01 mL) to hit exact readings.
  const handleFine = useCallback(() => {
    addVolume(fineVolume);
    bumpDrop();
  }, [addVolume, fineVolume, bumpDrop]);

  const stopStream = useCallback(() => {
    if (streamInterval.current) {
      clearInterval(streamInterval.current);
      streamInterval.current = null;
    }
    setIsDropping(false);
  }, [setIsDropping]);

  const startStream = useCallback(() => {
    // Guard: a second press (e.g. pointerdown + mousedown, or a double press
    // without release) must not leave an orphan interval running forever.
    if (streamInterval.current) return;
    setIsDropping(true);
    addStream();
    streamInterval.current = setInterval(() => {
      addStream();
    }, 200);
  }, [addStream, setIsDropping]);

  // Never keep pouring after the controls unmount (leaving the stage mid-press).
  useEffect(() => () => {
    if (streamInterval.current) {
      clearInterval(streamInterval.current);
      streamInterval.current = null;
      useTitrationStore.getState().setIsDropping(false);
    }
  }, []);

  return {
    volumeAdded,
    expectedVolume,
    currentColor,
    visibleColor: visibleColor || currentColor,
    maxBuretteVolume,
    buretteLevel,
    progress,
    isDropping,
    handleDrop,
    handleFine,
    startStream,
    stopStream,
    isNearEndpoint: isNearEndpoint(),
    isPastEndpoint: isPastEndpoint(),
    fineVolume,
    dropVolume,
    streamVolume,
  };
}
