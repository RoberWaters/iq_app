export const STAGES = [
  { number: 1, name: 'Selección', description: 'Selección de práctica' },
  { number: 2, name: 'Preparación', description: 'Preparación de materiales' },
  { number: 3, name: 'Medición', description: 'Medición de muestra' },
  { number: 4, name: 'Montaje', description: 'Montaje del experimento' },
  { number: 5, name: 'Ejecución', description: 'Titulación' },
  { number: 6, name: 'Registro', description: 'Registro del resultado' },
  { number: 7, name: 'Cálculo', description: 'Cálculo y análisis' },
  { number: 8, name: 'Análisis', description: 'Curva de titulación' },
  { number: 9, name: 'Evaluación', description: 'Evaluación y cierre' },
];

export const COLORS = {
  primary: '#1F5FAD',
  primaryDark: '#174A87',
  primaryLight: '#3A72B8',
  success: '#2E7D4F',
  warning: '#9C6B15',
  error: '#B3261E',
  bg: '#F6F7F9',
  surface: '#FFFFFF',
  text: '#1F262E',
  textSecondary: '#5B6672',
  border: '#D3D9DF',
};

export const CATEGORY_COLORS = {
  'Complejometría': '#5B4E9C',
  'Ácido-Base': '#1F5FAD',
  'Precipitación': '#2f7a6a',
  'Óxido-Reducción': '#B3261E',
};

export const DIFFICULTY_LABELS = {
  baja: { label: 'Baja', color: '#2E7D4F' },
  media: { label: 'Media', color: '#9C6B15' },
  alta: { label: 'Alta', color: '#B3261E' },
};
