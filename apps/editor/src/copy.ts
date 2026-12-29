import { useState } from "react";

/** Copies a text, and says whether that worked until the text changes. Browsers can refuse. */
export function useCopy(text: string): [isCopied: boolean | undefined, copy: () => Promise<void>] {
  const [last, setLast] = useState<{ text: string; isCopied: boolean }>();
  const copy = async () => {
    let isCopied = true;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      isCopied = false;
    }
    setLast({ text, isCopied });
  };
  return [last?.text === text ? last.isCopied : undefined, copy];
}
