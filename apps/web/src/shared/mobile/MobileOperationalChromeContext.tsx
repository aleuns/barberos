import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from 'react';

export type MobileFiltersSheetConfig = {
  open: boolean;
  title: string;
  description?: string;
  content: ReactNode;
  activeCount?: number;
  onApply?: () => void;
  onClear?: () => void;
  onClose: () => void;
  applyLabel?: string;
  clearLabel?: string;
  cancelLabel?: string;
  clearDisabled?: boolean;
};

export type MobileOperationalChromeConfig = {
  title: string;
  actions?: ReactNode;
  filtersSheet?: MobileFiltersSheetConfig | null;
};

type MobileOperationalChromeContextValue = {
  config: MobileOperationalChromeConfig | null;
  setConfig: (config: MobileOperationalChromeConfig | null) => void;
};

const defaultValue: MobileOperationalChromeContextValue = {
  config: null,
  setConfig: () => undefined,
};

const MobileOperationalChromeContext = createContext<MobileOperationalChromeContextValue>(defaultValue);

export function MobileOperationalChromeProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<MobileOperationalChromeConfig | null>(null);
  const value = useMemo(() => ({ config, setConfig }), [config]);

  return <MobileOperationalChromeContext.Provider value={value}>{children}</MobileOperationalChromeContext.Provider>;
}

export function useMobileOperationalChrome(config: MobileOperationalChromeConfig | null) {
  const { setConfig } = useContext(MobileOperationalChromeContext);

  useEffect(() => {
    setConfig(config);
    return () => setConfig(null);
  }, [config, setConfig]);
}

export function useMobileOperationalChromeState() {
  return useContext(MobileOperationalChromeContext);
}