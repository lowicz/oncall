import type { Messages } from '../pl'

export const theme: Messages['theme'] = {
  theme: 'Theme',
  modes: {
    dark: 'Dark',
    light: 'Light',
    system: 'System',
  },
  density: 'Density',
  matrixDensity: 'Matrix density',
  densities: {
    default: 'Regular',
    compact: 'Compact',
  },
  language: 'Language',
  decorations: 'Decorations',
  decorationModes: {
    on: 'On',
    off: 'Off',
  },
}
