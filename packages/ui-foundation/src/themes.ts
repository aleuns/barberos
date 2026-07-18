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
  surface: '#fffaf3',
  surfaceStrong: '#ffffff',
  text: '#16110c',
  textMuted: '#6b6256',
  border: '#e2d7c6',
  onPrimary: '#ffffff',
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
      background: '#eef6f5',
      primary: '#126b6f',
      primarySoft: '#d4ecea',
    },
  },
  turnosalon: {
    name: 'turnosalon',
    colors: {
      ...operationalColors,
      background: '#f3efe7',
      primary: '#c76f2b',
      primarySoft: '#f6d9bf',
    },
  },
  turnoconsulta: {
    name: 'turnoconsulta',
    colors: {
      ...operationalColors,
      background: '#eef3f8',
      primary: '#2762b6',
      primarySoft: '#d8e5fb',
    },
  },
};

export function getTheme(name: ThemeName): UiTheme {
  return themes[name];
}
