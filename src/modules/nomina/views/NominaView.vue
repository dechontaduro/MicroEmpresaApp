<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useNotificacion } from '@/core/composables/useNotificacion'
import { formatearPesos } from '@/core/utils/dinero'
import { mensajeError } from '@/core/utils/errores'
import { useAuthStore } from '@/modules/auth/store'
import { pagosDePrima } from '@/modules/liquidaciones/repository'
import type { PagoPrestacionRegistro } from '@/modules/liquidaciones/schema'
import { eliminarPago } from '@/modules/liquidaciones/servicio'
import { formatearFecha } from '@/core/utils/fechas'
import { nombreMes } from '../cierres'
import { SUBSISTEMAS_PILA } from '../etiquetas'
import { empleadosDeNomina, lineasDeEmpleados, obtenerNomina } from '../repository'
import type { Nomina, NominaEmpleado, NominaLinea } from '../schema'
import {
  cambiarFechaPago,
  cerrarNomina,
  eliminarNomina,
  fechaPago,
  incluirPrima,
  marcarPrimeraPagada,
  montoQuincena,
  reabrirNomina,
  recalcularNomina,
  type Quincena,
} from '../servicio'

const props = defineProps<{ id: number; pago?: Quincena }>()
const router = useRouter()
const auth = useAuthStore()
const { notificar } = useNotificacion()
const puedeEditar = auth.puede('nomina', 'editar')
const puedeBorrarPagos = auth.puede('liquidaciones', 'editar')

const nomina = ref<Nomina | null>(null)
const filas = ref<NominaEmpleado[]>([])
const lineas = ref<NominaLinea[]>([])
/** Prima del semestre que ya estaba pagada (a mano, por liquidación o con otra nómina). */
const primaPagada = ref<PagoPrestacionRegistro[]>([])
const pagoABorrar = ref<PagoPrestacionRegistro | null>(null)
const cargando = ref(true)
const trabajando = ref(false)
const error = ref('')
const diasEditados = ref<Record<number, number | null>>({})
const confirmar = ref<null | 'cerrar' | 'reabrir' | 'eliminar'>(null)
const pago = ref<Quincena>(props.pago ?? 'segunda')
const fecha = ref('')

async function cargar() {
  nomina.value = await obtenerNomina(props.id)
  filas.value = nomina.value ? await empleadosDeNomina(props.id) : []
  lineas.value = await lineasDeEmpleados(filas.value.map((f) => f.id))
  diasEditados.value = Object.fromEntries(filas.value.filter((f) => esPorDias(f)).map((f) => [f.contratoId, f.diasLaborados]))
  if (nomina.value) fecha.value = fechaPago(nomina.value, pagoVisible.value)
  const n = nomina.value
  primaPagada.value =
    n && (n.mes === 6 || n.mes === 12)
      ? (await pagosDePrima(filas.value.map((f) => f.contratoId), `${n.anio}-${n.mes === 6 ? '01-01' : '07-01'}`, `${n.anio}-${n.mes === 6 ? '06-30' : '12-31'}`)).filter((p) => p.nominaId !== n.id)
      : []
  cargando.value = false
}
onMounted(cargar)

const borrador = computed(() => nomina.value?.estado === 'borrador')
const nombreDe = (contratoId: number) => filas.value.find((f) => f.contratoId === contratoId)?.nombre ?? ''
const ORIGEN_PAGO: Record<PagoPrestacionRegistro['origen'], string> = { manual: 'registrado a mano', liquidacion: 'por liquidación oficial', nomina: 'con otra nómina' }

async function borrarPagoPrima() {
  const p = pagoABorrar.value
  if (!p) return
  // Se borra el pago y, si la nómina está en borrador, se recalcula para incluir la prima.
  await ejecutar(async () => {
    await eliminarPago(p.id)
    if (borrador.value) await recalcularNomina(props.id)
  }, 'Pago de prima borrado')
  pagoABorrar.value = null
}

/** Prima, totales y PILA son del mes completo: se ven en la segunda quincena (o el pago del mes), no en la primera. */
const esSegunda = computed(() => pagoVisible.value === 'segunda')
const mesDePrima = computed(() => nomina.value?.mes === 6 || nomina.value?.mes === 12)
const totalPrima = computed(() => lineas.value.filter((l) => l.tipo === 'devengo' && l.concepto === 'prima').reduce((s, l) => s + l.valor, 0))
const empleadosConPrima = computed(() => new Set(lineas.value.filter((l) => l.tipo === 'devengo' && l.concepto === 'prima').map((l) => l.nominaEmpleadoId)).size)

/** Sin empleados quincenales hay un solo pago: el del mes. */
const hayQuincenales = computed(() => filas.value.some((f) => f.periodicidadPago === 'quincenal'))
const pagoVisible = computed<Quincena>(() => (hayQuincenales.value ? pago.value : 'segunda'))
const totalPago = computed(() => filas.value.reduce((s, f) => s + montoQuincena(f, pagoVisible.value), 0))
const etiquetaPago = computed(() =>
  !hayQuincenales.value ? 'Pago del mes' : pagoVisible.value === 'primera' ? '1.ª quincena' : '2.ª quincena y pago mensual',
)

function cambiarPago(q: Quincena) {
  pago.value = q
  if (nomina.value) fecha.value = fechaPago(nomina.value, q)
  // Se actualiza la dirección sin navegar (navegar volvería a montar la pantalla), para que al volver del recibo se vea la misma quincena.
  history.replaceState(history.state, '', `#/nomina/${props.id}?pago=${q}`)
}

async function guardarFecha() {
  if (!nomina.value || !fecha.value || fecha.value === fechaPago(nomina.value, pagoVisible.value)) return
  try {
    await cambiarFechaPago(props.id, pagoVisible.value, fecha.value)
    nomina.value = await obtenerNomina(props.id)
    notificar('Fecha de pago actualizada')
  } catch (e) {
    error.value = mensajeError(e)
  }
}

function etiquetaMonto(f: NominaEmpleado) {
  if (f.periodicidadPago === 'mensual') return pagoVisible.value === 'primera' ? 'cobra por mes' : 'mes'
  return pagoVisible.value === 'primera' ? '1.ª quincena' : '2.ª quincena'
}
const conError = computed(() => filas.value.filter((f) => f.error))
const suma = (campo: 'devengado' | 'deducciones' | 'neto' | 'aportesEmpleador' | 'provisiones') => filas.value.reduce((s, f) => s + f[campo], 0)
const totales = computed(() => [
  { etiqueta: 'Devengado', valor: suma('devengado') },
  { etiqueta: 'Deducciones', valor: -suma('deducciones') },
  { etiqueta: 'Neto a pagar', valor: suma('neto'), destacado: true },
  { etiqueta: 'Aportes de la empresa', valor: suma('aportesEmpleador') },
  { etiqueta: 'Provisiones (informativo)', valor: suma('provisiones') },
  { etiqueta: 'Costo total', valor: suma('devengado') + suma('aportesEmpleador') + suma('provisiones'), destacado: true },
])
/** Valor sin el signo $, para que la tabla quepa en el celular. */
const miles = (v: number) => v.toLocaleString('es-CO')

/** PILA por subsistema: lo que se descuenta a los empleados (deducciones) y lo que pone la empresa (aportes). */
const pila = computed(() => {
  const sumar = (conceptos: string[], tipo: NominaLinea['tipo']) =>
    lineas.value.filter((l) => l.tipo === tipo && conceptos.includes(l.concepto)).reduce((t, l) => t + l.valor, 0)
  const filasPila = SUBSISTEMAS_PILA.map((s) => {
    const empleados = sumar(s.conceptos, 'deduccion')
    const empresa = sumar(s.conceptos, 'aporte_empleador')
    return { titulo: s.titulo, empleados, empresa, total: empleados + empresa }
  }).filter((s) => s.total)
  const total = (campo: 'empleados' | 'empresa' | 'total') => filasPila.reduce((t, s) => t + s[campo], 0)
  return { filas: filasPila, empleados: total('empleados'), empresa: total('empresa'), total: total('total') }
})
const recobros = computed(() => {
  const eps = lineas.value.filter((l) => l.pagador === 'eps').reduce((t, l) => t + l.valor, 0)
  const arl = lineas.value.filter((l) => l.pagador === 'arl').reduce((t, l) => t + l.valor, 0)
  return { eps, arl }
})

/** Las filas con días digitados son de jornada por días. */
function esPorDias(f: NominaEmpleado) {
  return f.diasLaborados !== null || /días trabajados/.test(f.error ?? '')
}
const hayDiasPendientes = computed(() =>
  filas.value.some((f) => esPorDias(f) && diasEditados.value[f.contratoId] !== f.diasLaborados),
)

async function ejecutar(accion: () => Promise<unknown>, mensaje: string) {
  error.value = ''
  trabajando.value = true
  try {
    await accion()
    notificar(mensaje)
  } catch (e) {
    error.value = mensajeError(e)
  } finally {
    trabajando.value = false
    confirmar.value = null
    await cargar()
  }
}

function recalcular() {
  const dias = Object.fromEntries(
    Object.entries(diasEditados.value).map(([k, v]) => [k, v === null || String(v) === '' ? null : Number(v)]),
  )
  return ejecutar(() => recalcularNomina(props.id, dias), 'Nómina recalculada')
}

async function confirmarAccion() {
  if (confirmar.value === 'cerrar') await ejecutar(() => cerrarNomina(props.id, auth.usuario?.id ?? null), 'Nómina cerrada')
  else if (confirmar.value === 'reabrir') await ejecutar(() => reabrirNomina(props.id), 'Nómina reabierta')
  else if (confirmar.value === 'eliminar') {
    try {
      await eliminarNomina(props.id)
      notificar('Borrador eliminado')
      router.replace('/nomina')
    } catch (e) {
      error.value = mensajeError(e)
      confirmar.value = null
    }
  }
}

const TEXTOS_CONFIRMAR = {
  cerrar: { titulo: '¿Cerrar la nómina?', texto: 'Se recalcula una última vez y queda guardada. Mientras esté cerrada no se podrán cambiar novedades, salarios ni contratos que afecten este mes.', boton: 'Cerrar nómina', color: 'primary' },
  reabrir: { titulo: '¿Reabrir la nómina?', texto: 'Volverá a borrador y se podrá recalcular. Queda registrado en la actividad.', boton: 'Reabrir', color: 'warning' },
  eliminar: { titulo: '¿Eliminar el borrador?', texto: 'Se borra el cálculo de este mes. Los empleados y novedades no cambian.', boton: 'Eliminar', color: 'error' },
} as const
</script>

<template>
  <v-skeleton-loader v-if="cargando" type="card, card" />
  <v-alert v-else-if="!nomina" type="warning" variant="tonal" text="La nómina no existe.">
    <template #append><v-btn to="/nomina">Volver</v-btn></template>
  </v-alert>

  <div v-else class="d-flex flex-column ga-4">
    <v-card>
      <v-card-item>
        <v-card-title class="text-wrap">Nómina de {{ nombreMes(nomina.anio, nomina.mes) }}</v-card-title>
        <v-card-subtitle>
          {{ borrador ? 'Borrador' : `Cerrada el ${new Date(nomina.fechaCierre!).toLocaleDateString('es-CO')}` }}{{ nomina.origen === 'historico' ? ' · histórica' : '' }}
          · calculada {{ new Date(nomina.calculadaEn).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' }) }}
        </v-card-subtitle>
        <template #append>
          <v-chip :color="borrador ? 'warning' : 'success'" variant="tonal" :prepend-icon="borrador ? 'mdi-pencil-outline' : 'mdi-lock-outline'">
            {{ borrador ? 'Borrador' : 'Cerrada' }}
          </v-chip>
        </template>
      </v-card-item>
      <v-card-actions v-if="puedeEditar" class="px-4 pb-4 flex-wrap ga-2 no-imprimir">
        <template v-if="borrador">
          <v-btn variant="tonal" prepend-icon="mdi-refresh" :loading="trabajando" @click="recalcular">Recalcular</v-btn>
          <v-btn color="primary" variant="flat" prepend-icon="mdi-lock-outline" :disabled="trabajando || !!conError.length" @click="confirmar = 'cerrar'">Cerrar</v-btn>
          <v-spacer />
          <v-btn color="error" variant="text" @click="confirmar = 'eliminar'">Eliminar</v-btn>
        </template>
        <v-btn v-else variant="tonal" color="warning" prepend-icon="mdi-lock-open-outline" @click="confirmar = 'reabrir'">Reabrir</v-btn>
      </v-card-actions>
    </v-card>

    <v-alert v-if="error" type="error" variant="tonal" :text="error" />
    <v-alert v-if="borrador && conError.length" type="warning" variant="tonal">
      Hay {{ conError.length === 1 ? 'un empleado' : `${conError.length} empleados` }} con datos por completar. Corrígelos y recalcula antes de cerrar.
    </v-alert>

    <v-card>
      <v-card-item prepend-icon="mdi-cash-fast" title="Pago">
        <template v-if="nomina.primeraPagada && hayQuincenales" #append>
          <v-chip size="small" color="success" variant="tonal" prepend-icon="mdi-check">1.ª quincena pagada</v-chip>
        </template>
      </v-card-item>
      <v-card-text class="pt-0 d-flex flex-column ga-3">
        <v-btn-toggle
          v-if="hayQuincenales"
          :model-value="pagoVisible"
          mandatory
          color="primary"
          variant="outlined"
          density="comfortable"
          divided
          class="w-100"
          @update:model-value="cambiarPago"
        >
          <v-btn value="primera" class="text-none flex-grow-1">1.ª quincena</v-btn>
          <v-btn value="segunda" class="text-none flex-grow-1">2.ª quincena o mes</v-btn>
        </v-btn-toggle>
        <div class="d-flex flex-wrap align-center ga-3">
          <v-text-field
            v-model="fecha"
            label="Fecha de pago"
            type="date"
            density="compact"
            hide-details
            style="max-width: 190px"
            :readonly="!puedeEditar"
            @blur="guardarFecha"
            @keyup.enter="guardarFecha"
          />
          <div class="flex-grow-1 text-right">
            <div class="text-body-small text-medium-emphasis">Total a pagar · {{ etiquetaPago }}</div>
            <div class="text-title-large font-weight-bold">{{ formatearPesos(totalPago) }}</div>
          </div>
        </div>
        <div v-if="hayQuincenales && pagoVisible === 'primera'" class="text-body-small text-medium-emphasis">
          Mitad del salario (y del auxilio, si la empresa lo reparte) de cada empleado quincenal. Las novedades y deducciones se liquidan en la segunda.
        </div>
        <div v-if="hayQuincenales && pagoVisible === 'primera' && puedeEditar && borrador">
          <v-btn
            v-if="!nomina.primeraPagada"
            variant="tonal"
            color="primary"
            prepend-icon="mdi-check"
            :loading="trabajando"
            :disabled="!!conError.length"
            @click="ejecutar(() => marcarPrimeraPagada(id, true), 'Primera quincena marcada como pagada')"
          >
            Marcar como pagada
          </v-btn>
          <v-btn v-else variant="text" :loading="trabajando" @click="ejecutar(() => marcarPrimeraPagada(id, false), 'Primera quincena desmarcada')">Desmarcar pagada</v-btn>
          <div class="text-body-small text-medium-emphasis mt-1">
            {{ nomina.primeraPagada ? 'Lo pagado no cambia al recalcular: las diferencias se ajustan en la segunda quincena.' : 'Al marcarla, su valor queda fijo aunque luego registres novedades.' }}
          </div>
        </div>
      </v-card-text>
    </v-card>

    <v-card v-if="mesDePrima && esSegunda">
      <v-card-item prepend-icon="mdi-gift-outline" title="Prima de servicios" :subtitle="`${nomina.mes === 6 ? 'Primer' : 'Segundo'} semestre de ${nomina.anio}`">
        <template v-if="nomina.incluyePrima" #append>
          <span class="text-title-medium font-weight-bold">{{ formatearPesos(totalPrima) }}</span>
        </template>
      </v-card-item>
      <v-card-text class="pt-0">
        <v-switch
          :model-value="nomina.incluyePrima"
          color="primary"
          inset
          hide-details
          density="compact"
          label="Pagar la prima con esta nómina"
          :disabled="!puedeEditar || !borrador || trabajando"
          @update:model-value="(v) => ejecutar(() => incluirPrima(id, !!v), v ? 'Prima incluida en la nómina' : 'Prima quitada de la nómina')"
        />
        <div class="text-body-small text-medium-emphasis mt-1">
          <template v-if="nomina.incluyePrima && !empleadosConPrima">
            Nadie recibe prima en esta nómina: {{ primaPagada.length ? 'ya estaba pagada (ver abajo).' : 'no se causó. Revisa los avisos de cada empleado.' }}
          </template>
          <template v-else-if="nomina.incluyePrima">
            {{ empleadosConPrima }} {{ empleadosConPrima === 1 ? 'empleado la recibe' : 'empleados la reciben' }} en el pago {{ hayQuincenales ? 'de la segunda quincena' : 'del mes' }}, y aparece en su comprobante.
            Se descuenta lo que ya se haya pagado del semestre. No es salario: no cambia los aportes.
            {{ nomina.estado === 'cerrada' ? 'Quedó registrada como pagada.' : 'Al cerrar la nómina queda registrada como pagada.' }}
          </template>
          <template v-else>La prima del semestre se debe pagar a más tardar el {{ nomina.mes === 6 ? '30 de junio' : '20 de diciembre' }}.</template>
        </div>
        <template v-if="primaPagada.length">
          <div class="text-title-small mt-4">Ya pagada del semestre</div>
          <div class="text-body-small text-medium-emphasis mb-1">Se descuenta de la prima de esta nómina.</div>
          <v-list density="compact" lines="two" class="py-0 bg-transparent">
            <v-list-item v-for="p in primaPagada" :key="p.id" class="px-0">
              <v-list-item-title>{{ nombreDe(p.contratoId) }} · {{ formatearPesos(p.valor) }}</v-list-item-title>
              <v-list-item-subtitle class="text-wrap">
                {{ ORIGEN_PAGO[p.origen] }}{{ p.fechaPago ? ` · pagada el ${formatearFecha(p.fechaPago)}` : '' }} · {{ formatearFecha(p.desde) }} a {{ formatearFecha(p.hasta) }}{{ p.nota ? ` · ${p.nota}` : '' }}
              </v-list-item-subtitle>
              <template v-if="p.origen === 'manual' && puedeBorrarPagos" #append>
                <v-btn icon="mdi-delete-outline" size="small" variant="text" title="Borrar este pago" @click="pagoABorrar = p" />
              </template>
            </v-list-item>
          </v-list>
        </template>
      </v-card-text>
    </v-card>

    <v-dialog :model-value="!!pagoABorrar" max-width="420" @update:model-value="pagoABorrar = null">
      <v-card v-if="pagoABorrar" title="¿Borrar el pago de prima?">
        <v-card-text>
          Se borra el pago de {{ formatearPesos(pagoABorrar.valor) }} a {{ nombreDe(pagoABorrar.contratoId) }} registrado a mano.
          {{ borrador ? 'La nómina se recalcula y, si está activada, incluye la prima.' : '' }} Hazlo solo si esa prima no se pagó.
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn @click="pagoABorrar = null">Cancelar</v-btn>
          <v-btn color="error" variant="flat" :loading="trabajando" @click="borrarPagoPrima">Borrar</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-card>
      <v-card-item prepend-icon="mdi-account-cash-outline" title="Empleados" />
      <v-list lines="two" class="pt-0">
        <template v-for="(f, i) in filas" :key="f.id">
          <v-divider v-if="i > 0" />
          <v-list-item :to="f.error ? undefined : `/nomina/${id}/empleado/${f.contratoId}?pago=${pagoVisible}`">
            <v-list-item-title class="font-weight-medium">{{ f.nombre }}</v-list-item-title>
            <v-list-item-subtitle>
              {{ f.cargo }}{{ f.periodicidadPago === 'quincenal' ? ' · quincenal' : '' }}{{ f.dias ? ` · ${f.dias.periodo} días` : '' }}
            </v-list-item-subtitle>
            <div v-if="f.error" class="text-body-small text-error mt-1">{{ f.error }}</div>
            <div v-else-if="f.avisos.length" class="text-body-small text-warning mt-1">{{ f.avisos.join(' ') }}</div>
            <div v-if="borrador && puedeEditar && esPorDias(f)" class="d-flex align-center ga-2 mt-2" @click.prevent.stop>
              <v-text-field
                v-model.number="diasEditados[f.contratoId]"
                label="Días trabajados"
                type="number"
                min="0"
                max="30"
                density="compact"
                hide-details
                style="max-width: 160px"
              />
            </div>
            <template #append>
              <div v-if="!f.error" class="text-right">
                <div class="text-body-medium font-weight-medium" :class="{ 'text-medium-emphasis': !montoQuincena(f, pagoVisible), 'text-error': montoQuincena(f, pagoVisible) < 0 }">
                  {{ formatearPesos(montoQuincena(f, pagoVisible)) }}
                </div>
                <div class="text-body-small text-medium-emphasis">{{ etiquetaMonto(f) }}</div>
              </div>
            </template>
          </v-list-item>
        </template>
      </v-list>
      <v-card-actions v-if="hayDiasPendientes" class="px-4 pb-4">
        <v-btn color="primary" variant="flat" prepend-icon="mdi-refresh" :loading="trabajando" @click="recalcular">Guardar días y recalcular</v-btn>
      </v-card-actions>
    </v-card>

    <v-card v-if="esSegunda">
      <v-card-item prepend-icon="mdi-sigma" title="Totales del mes" :subtitle="`${filas.length} empleados`" />
      <v-card-text class="pt-0">
        <div v-for="t in totales" :key="t.etiqueta" class="d-flex justify-space-between py-1" :class="{ 'font-weight-bold': t.destacado }">
          <span>{{ t.etiqueta }}</span>
          <span>{{ formatearPesos(t.valor) }}</span>
        </div>
        <div v-if="recobros.eps || recobros.arl" class="text-body-small text-medium-emphasis mt-2">
          Incluye incapacidades o licencias por recobrar: {{ recobros.eps ? `EPS ${formatearPesos(recobros.eps)}` : '' }}{{ recobros.eps && recobros.arl ? ' · ' : '' }}{{ recobros.arl ? `ARL ${formatearPesos(recobros.arl)}` : '' }}.
        </div>
      </v-card-text>
    </v-card>

    <v-card v-if="esSegunda && pila.filas.length">
      <v-card-item prepend-icon="mdi-bank-transfer" title="Planilla de aportes (PILA)" subtitle="Por subsistema, en pesos" />
      <v-table density="compact" class="tabla-pila">
        <thead>
          <tr>
            <th>Subsistema</th>
            <th class="text-right">Empleados</th>
            <th class="text-right">Empresa</th>
            <th class="text-right">Total</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="s in pila.filas" :key="s.titulo">
            <td>{{ s.titulo }}</td>
            <td class="text-right">{{ s.empleados ? miles(s.empleados) : '—' }}</td>
            <td class="text-right">{{ s.empresa ? miles(s.empresa) : '—' }}</td>
            <td class="text-right">{{ miles(s.total) }}</td>
          </tr>
        </tbody>
        <tfoot>
          <tr class="font-weight-bold">
            <td>Total planilla</td>
            <td class="text-right">{{ miles(pila.empleados) }}</td>
            <td class="text-right">{{ miles(pila.empresa) }}</td>
            <td class="text-right">{{ miles(pila.total) }}</td>
          </tr>
        </tfoot>
      </v-table>
      <v-card-text class="text-body-small text-medium-emphasis pt-2">La parte de los empleados se les descuenta en la nómina; la de la empresa es un costo adicional.</v-card-text>
    </v-card>

    <v-dialog :model-value="!!confirmar" max-width="440" @update:model-value="confirmar = null">
      <v-card v-if="confirmar" :title="TEXTOS_CONFIRMAR[confirmar].titulo" :text="TEXTOS_CONFIRMAR[confirmar].texto">
        <v-card-actions>
          <v-spacer />
          <v-btn @click="confirmar = null">Cancelar</v-btn>
          <v-btn :color="TEXTOS_CONFIRMAR[confirmar].color" variant="flat" :loading="trabajando" @click="confirmarAccion">{{ TEXTOS_CONFIRMAR[confirmar].boton }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.tabla-pila :deep(th),
.tabla-pila :deep(td) {
  padding-inline: 6px !important;
  font-size: 0.8125rem;
  white-space: nowrap;
}
.tabla-pila :deep(th:first-child),
.tabla-pila :deep(td:first-child) {
  padding-inline-start: 16px !important;
  white-space: normal;
}
</style>
