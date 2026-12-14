import '@mdi/font/css/materialdesignicons.css'
import 'vuetify/styles'
import { createVuetify } from 'vuetify'
import { es } from 'vuetify/locale'

export const TEMA_GUARDADO = 'microempresa.tema'

export const vuetify = createVuetify({
  locale: { locale: 'es', messages: { es } },
  theme: {
    defaultTheme: localStorage.getItem(TEMA_GUARDADO) === 'oscuro' ? 'oscuro' : 'claro',
    themes: {
      claro: {
        dark: false,
        colors: {
          primary: '#1E5AA8',
          secondary: '#F2A900',
          background: '#F4F6FA',
          surface: '#FFFFFF',
          success: '#2E7D32',
          warning: '#ED6C02',
          error: '#C62828',
          info: '#0277BD',
        },
      },
      oscuro: {
        dark: true,
        colors: {
          primary: '#6EA8FE',
          secondary: '#FFC94D',
          background: '#121417',
          surface: '#1C1F24',
        },
      },
    },
  },
  defaults: {
    VTextField: { variant: 'outlined', density: 'comfortable', color: 'primary' },
    VSelect: { variant: 'outlined', density: 'comfortable', color: 'primary' },
    VTextarea: { variant: 'outlined', density: 'comfortable', color: 'primary' },
    VCard: { rounded: 'lg' },
    VBtn: { rounded: 'lg' },
  },
})
