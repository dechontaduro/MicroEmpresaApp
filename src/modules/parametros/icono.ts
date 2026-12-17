/**
 * Ícono de la empresa: se reduce a un PNG cuadrado pequeño antes de guardarlo
 * en la base (como data URL), para que la base siga siendo liviana al sincronizar.
 */

/** Lado del ícono guardado, en píxeles (suficiente para el menú, el ingreso y la pestaña). */
export const LADO_ICONO = 192
/** Tamaño máximo del archivo elegido, antes de reducirlo. */
export const MAX_BYTES_ORIGINAL = 10 * 1024 * 1024

export const TIPOS_ICONO = 'image/png,image/jpeg,image/webp,image/svg+xml,image/gif'

function cargarImagen(url: string): Promise<HTMLImageElement> {
  return new Promise((resolver, rechazar) => {
    const img = new Image()
    img.onload = () => resolver(img)
    img.onerror = () => rechazar(new Error('No se pudo leer la imagen. Usa un archivo PNG, JPG, WEBP o SVG.'))
    img.src = url
  })
}

/** Lado del cuadrado dentro del que cabe la imagen sin deformarse (centrada, fondo transparente). */
export function encajar(ancho: number, alto: number, lado: number) {
  const escala = lado / Math.max(ancho, alto)
  const w = Math.max(1, Math.round(ancho * escala))
  const h = Math.max(1, Math.round(alto * escala))
  return { x: Math.round((lado - w) / 2), y: Math.round((lado - h) / 2), w, h }
}

/** Convierte el archivo elegido en el ícono que se guarda. */
export async function prepararIcono(archivo: File): Promise<string> {
  if (!archivo.type.startsWith('image/')) throw new Error('El archivo no es una imagen.')
  if (archivo.size > MAX_BYTES_ORIGINAL) throw new Error('La imagen es muy grande (máximo 10 MB).')
  const url = URL.createObjectURL(archivo)
  try {
    const img = await cargarImagen(url)
    // Los SVG sin tamaño declarado reportan 0: se dibujan al tamaño del ícono.
    const ancho = img.naturalWidth || LADO_ICONO
    const alto = img.naturalHeight || LADO_ICONO
    const lienzo = document.createElement('canvas')
    lienzo.width = LADO_ICONO
    lienzo.height = LADO_ICONO
    const ctx = lienzo.getContext('2d')
    if (!ctx) throw new Error('El navegador no permite procesar imágenes.')
    ctx.imageSmoothingQuality = 'high'
    const { x, y, w, h } = encajar(ancho, alto, LADO_ICONO)
    ctx.drawImage(img, x, y, w, h)
    return lienzo.toDataURL('image/png')
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Ícono a mostrar: el de la empresa o el de la app. */
export function urlIcono(logo: string | null | undefined): string {
  return logo || `${import.meta.env.BASE_URL}logo.svg`
}

/**
 * Usa el ícono de la empresa en la pestaña del navegador (y al agregar a la
 * pantalla de inicio en iPhone). Sin ícono, vuelven los de la app.
 */
export function aplicarIconoPestana(logo: string | null | undefined) {
  for (const enlace of document.head.querySelectorAll<HTMLLinkElement>('link[rel="icon"], link[rel="apple-touch-icon"]')) {
    if (enlace.dataset.original === undefined) {
      enlace.dataset.original = enlace.getAttribute('href') ?? ''
      enlace.dataset.tipoOriginal = enlace.getAttribute('type') ?? ''
      enlace.dataset.tamanosOriginal = enlace.getAttribute('sizes') ?? ''
    }
    const restaurar = (atributo: string, valor: string) => (valor ? enlace.setAttribute(atributo, valor) : enlace.removeAttribute(atributo))
    if (logo) {
      enlace.href = logo
      if (enlace.rel === 'icon') enlace.type = 'image/png'
      enlace.removeAttribute('sizes')
    } else {
      restaurar('href', enlace.dataset.original)
      restaurar('type', enlace.dataset.tipoOriginal ?? '')
      restaurar('sizes', enlace.dataset.tamanosOriginal ?? '')
    }
  }
}
