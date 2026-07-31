export type ThemeName = 'turnogestor' | 'turnosalon' | 'turnoconsulta';

export type SemanticColors = Readonly<{
  background: string;
  surface: string;
  surfaceStrong: string;
  text: string;
  textMuted: string;
  border: string;
  primary: string;
  onPrimary: string;
  primarySoft: string;
  accent: string;
  secondaryAccent?: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
  info: string;
  infoSoft: string;
}>;

export type UiTheme = Readonly<{
  name: ThemeName;
  colors: SemanticColors;
}>;

const operationalColors = {
  surface: '#ffffff',
  surfaceStrong: '#ffffff',
  text: '#102a32',
  textMuted: '#66777c',
  success: '#1f8f63',
  successSoft: '#d9f2e7',
  warning: '#a35d15',
  warningSoft: '#f9e4c8',
  danger: '#b23939',
  dangerSoft: '#f8d7d7',
  info: '#2762b6',
  infoSoft: '#d8e5fb',
} as const;

export const themes: Record<ThemeName, UiTheme> = {
  turnogestor: {
    name: 'turnogestor',
    colors: {
      ...operationalColors,
      background: '#f7f4ec',
      border: '#e3ddd1',
      primary: '#073b46',
      onPrimary: '#ffffff',
      primarySoft: '#dcecee',
      accent: '#d8b57a',
    },
  },
  turnosalon: {
    name: 'turnosalon',
    colors: {
      ...operationalColors,
      background: '#faf3ea',
      border: '#e8ded1',
      primary: '#0a5963',
      onPrimary: '#ffffff',
      primarySoft: '#ddf0ef',
      accent: '#d4aa73',
      secondaryAccent: '#d98a72',
    },
  },
  turnoconsulta: {
    name: 'turnoconsulta',
    colors: {
      ...operationalColors,
      background: '#f1f8f6',
      border: '#d7e8e4',
      primary: '#5ca69d',
      onPrimary: '#102a32',
      primarySoft: '#e1f1ef',
      accent: '#0e4652',
    },
  },
};

export function getTheme(name: ThemeName): UiTheme {
  return themes[name];
}
