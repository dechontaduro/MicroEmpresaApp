import { reactive } from 'vue'

type TipoNotificacion = 'success' | 'error' | 'info' | 'warning'

const estado = reactive({ visible: false, texto: '', color: 'success' as TipoNotificacion })

/** Mensajes cortos (snackbar) que se muestran en la parte inferior de la app. */
export function useNotificacion() {
  function notificar(texto: string, color: TipoNotificacion = 'success') {
    estado.texto = texto
    estado.color = color
    estado.visible = true
  }
  return { estado, notificar }
}
