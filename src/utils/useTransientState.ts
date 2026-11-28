import { useEffect, useState } from 'react';

export function useTransientState<T>() {
  const [entry, setEntry] = useState<{ value: T; transient: boolean }>();

  useEffect(() => {
    if (!entry?.transient) return;
    const timer = setTimeout(() => setEntry((current) => current === entry ? undefined : current), 2500);
    return () => clearTimeout(timer);
  }, [entry]);

  function setValue(value?: T, transient = false) {
    setEntry(value === undefined ? undefined : { value, transient });
  }

  return [entry?.value, setValue] as const;
}
