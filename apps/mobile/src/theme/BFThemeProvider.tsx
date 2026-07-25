import {
  getTheme,
  resolveThemeNameForArea,
  type ThemeName,
  type UiTheme,
} from '@barberos/ui-foundation';
import { createContext, useContext, useMemo, type PropsWithChildren } from 'react';
import { useAuth } from '../auth/AuthProvider';

type BFThemeContextValue = {
  name: ThemeName;
  theme: UiTheme;
};

const BFThemeContext = createContext<BFThemeContextValue>({
  name: 'turnogestor',
  theme: getTheme('turnogestor'),
});

export function BFThemeProvider({ children }: PropsWithChildren) {
  const { session } = useAuth();
  const areaSlug = session?.account?.productProfile?.specialty?.area.slug ?? null;
  const name = resolveThemeNameForArea(areaSlug);
  const value = useMemo(() => ({ name, theme: getTheme(name) }), [name]);

  return <BFThemeContext.Provider value={value}>{children}</BFThemeContext.Provider>;
}

export function useBFTheme() {
  return useContext(BFThemeContext);
}
