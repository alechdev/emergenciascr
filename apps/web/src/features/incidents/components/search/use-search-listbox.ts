import { useCallback, useEffect, useId, useState } from "react";

import type { KeyboardEvent } from "react";

function getOptionElementId(listboxId: string, index: number) {
  return `${listboxId}-opt-${index}`;
}

/**
 * Combobox-style keyboard navigation for an always-visible search listbox: the input keeps focus
 * and points at the active option with `aria-activedescendant`.
 */
export function useSearchListbox({
  itemCount,
  onActivate,
  onEscape
}: {
  itemCount: number;
  onActivate: (index: number) => void;
  onEscape?: () => void;
}) {
  const listboxId = useId();
  const [activeIndex, setActiveIndex] = useState(-1);
  const resolvedActiveIndex = activeIndex < itemCount ? activeIndex : -1;

  const resetActiveIndex = useCallback(() => setActiveIndex(-1), []);

  useEffect(() => {
    if (resolvedActiveIndex < 0) return;
    document
      .getElementById(getOptionElementId(listboxId, resolvedActiveIndex))
      ?.scrollIntoView({ block: "nearest" });
  }, [listboxId, resolvedActiveIndex]);

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (itemCount === 0) return;
      event.preventDefault();
      const direction = event.key === "ArrowDown" ? 1 : -1;
      setActiveIndex((previous) => {
        if (previous < 0 || previous >= itemCount) {
          return direction === 1 ? 0 : itemCount - 1;
        }
        return (previous + direction + itemCount) % itemCount;
      });
      return;
    }

    if (event.key === "Enter") {
      if (resolvedActiveIndex < 0) return;
      event.preventDefault();
      onActivate(resolvedActiveIndex);
      return;
    }

    if (event.key === "Escape") {
      if (resolvedActiveIndex >= 0) {
        event.preventDefault();
        resetActiveIndex();
        return;
      }
      onEscape?.();
    }
  };

  const getOptionId = (index: number) => getOptionElementId(listboxId, index);
  const activeDescendantId =
    resolvedActiveIndex >= 0 ? getOptionId(resolvedActiveIndex) : undefined;

  return {
    activeIndex: resolvedActiveIndex,
    activeDescendantId,
    getOptionId,
    handleKeyDown,
    listboxId,
    resetActiveIndex
  };
}
