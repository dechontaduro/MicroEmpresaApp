import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { contratos } from '../contratacion/schema'
import { TIPOS_NOVEDAD } from '../../core/nomina-engine/tipos'

export { TIPOS_NOVEDAD }
export type { TipoNovedad } from '../../core/nomina-engine/tipos'

/** Incapacidades, licencias y vacaciones de un contrato (fechas calendario, ambas incluidas). */
export const novedades = sqliteTable(
  'novedades',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    contratoId: integer('contrato_id')
      .notNull()
      .references(() => contratos.id, { onDelete: 'cascade' }),
    tipo: text('tipo', { enum: TIPOS_NOVEDAD }).notNull(),
    fechaInicio: text('fecha_inicio').notNull(),
    fechaFin: text('fecha_fin').notNull(),
    /** Incapacidades que prorrogan otra: días que ya llevaba antes de `fechaInicio`. */
    diasPrevios: integer('dias_previos'),
    nota: text('nota'),
    creadoEn: text('creado_en').notNull(),
    actualizadoEn: text('actualizado_en').notNull(),
  },
  (t) => [index('novedades_contrato_fecha').on(t.contratoId, t.fechaInicio)],
)

export type Novedad = typeof novedades.$inferSelect
export type DatosNovedad = Pick<Novedad, 'contratoId' | 'tipo' | 'fechaInicio' | 'fechaFin' | 'diasPrevios' | 'nota'>
