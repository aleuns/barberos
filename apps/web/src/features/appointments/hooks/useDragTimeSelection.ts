import { useEffect, useState } from 'react';

type DragSelection = {
  barberoId: string;
  startSlot: number;
  endSlot: number;
  valid: boolean;
};

export function useDragTimeSelection(onComplete: (selection: { barberoId: string; startSlot: number; endSlot: number }) => void) {
  const [selection, setSelection] = useState<DragSelection | null>(null);

  useEffect(() => {
    function handleMouseUp() {
      setSelection((current) => {
        if (current && current.valid && current.startSlot !== current.endSlot) {
          onComplete({
            barberoId: current.barberoId,
            startSlot: Math.min(current.startSlot, current.endSlot),
            endSlot: Math.max(current.startSlot, current.endSlot),
          });
        }
        return null;
      });
    }

    function handleTouchEnd() {
      handleMouseUp();
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setSelection(null);
      }
    }

    window.addEventListener('mouseup', handleMouseUp);
    window.addEventListener('touchend', handleTouchEnd);
    window.addEventListener('keydown', handleEscape);

    return () => {
      window.removeEventListener('mouseup', handleMouseUp);
      window.removeEventListener('touchend', handleTouchEnd);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [onComplete]);

  function startSelection(barberoId: string, slotIndex: number, valid = true) {
    setSelection({ barberoId, startSlot: slotIndex, endSlot: slotIndex, valid });
  }

  function updateSelection(barberoId: string, slotIndex: number, valid = true) {
    setSelection((current) => {
      if (!current) return current;
      if (current.barberoId !== barberoId) {
        return { ...current, valid: false };
      }
      return { ...current, endSlot: slotIndex, valid };
    });
  }

  return {
    selection,
    startSelection,
    updateSelection,
    cancelSelection: () => setSelection(null),
  };
}