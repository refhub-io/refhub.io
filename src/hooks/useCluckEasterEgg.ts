import { useEffect, useState } from "react";
import { useKeyboardContext } from "@/contexts/KeyboardContext";

const SEQUENCE = ["C", "L", "U", "C", "K"];
const TIMEOUT_MS = 2000;

export function useCluckEasterEgg() {
  const [isOpen, setIsOpen] = useState(false);
  const [progress, setProgress] = useState<string[]>([]);
  const { registerKeyObserver } = useKeyboardContext();

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;

    function handleKeyDown(e: KeyboardEvent) {
      if (!e.shiftKey) return;

      const key = e.key.toUpperCase();
      const expected = SEQUENCE[progress.length];

      if (key !== expected) {
        setProgress(key === SEQUENCE[0] ? [key] : []);
        return;
      }

      const next = [...progress, key];

      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setProgress([]), TIMEOUT_MS);

      if (next.length === SEQUENCE.length) {
        setIsOpen(true);
        setProgress([]);
        if (timer) clearTimeout(timer);
      } else {
        setProgress(next);
      }
    }

    const unregister = registerKeyObserver(handleKeyDown);
    return () => {
      unregister();
      if (timer) clearTimeout(timer);
    };
  }, [progress, registerKeyObserver]);

  return { isOpen, close: () => setIsOpen(false) };
}
