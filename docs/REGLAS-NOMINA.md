# Reglas del motor de nómina

El motor (`src/core/nomina-engine`) calcula la nómina de **un contrato en un mes**. Es TypeScript puro y se prueba en `tests/nomina-engine` con casos calculados a mano (parámetros de 2025).

Este documento resume cómo calcula, para que el contador lo revise. Las decisiones marcadas con ⚖️ admiten más de una interpretación. Se pueden cambiar en `src/core/nomina-engine/reglas.ts` sin tocar el resto del motor.

## Días

- **Mes comercial de 30 días.** Del 1 al 30 cada día vale 1. El 31 vale 0, salvo que el contrato empiece ese día. El último día de febrero completa hasta 30: el 28 vale 3 y el 29 vale 2.
- **Ingreso o retiro a mitad de mes:** se paga desde el ingreso hasta el retiro. Por ejemplo, del 10 al 28 de febrero son 21 días.
- **Jornada por días:** el usuario informa los días trabajados del mes y se paga valor día × días.

## Devengos

| Concepto | Cálculo | Quién lo asume |
|---|---|---|
| Salario | Salario mensual / 30 × días trabajados. Si el salario cambia en el mes, se calcula por tramos. | Empleador |
| Vacaciones disfrutadas | Salario básico por día × días de la novedad | Empleador |
| Licencia remunerada | Salario por día × días | Empleador |
| Incapacidad general, días 1 y 2 | 66,67 % del salario diario | Empleador |
| Incapacidad general, días 3 a 90 | 66,67 % del salario diario | EPS |
| Incapacidad general, días 91 a 180 | 50 % del salario diario | EPS |
| Incapacidad laboral | 100 % | ARL |
| Licencia de maternidad o paternidad | 100 % | EPS |
| Auxilio de transporte | Auxilio / 30 × días **realmente trabajados**, si el salario es de hasta 2 mínimos. No se paga en vacaciones, incapacidades ni licencias. | Empleador |

- En incapacidad general, el valor diario no baja del salario mínimo diario (ni supera el salario).
- Las prórrogas se indican con los días que ya llevaba la incapacidad. Más de 180 días genera un aviso, porque desde ahí paga el fondo de pensiones.

## IBC y aportes

- **IBC de salud y pensión:** se suman salario, vacaciones, licencias remuneradas, incapacidades y licencias de maternidad o paternidad.
  - El IBC no baja del salario mínimo proporcional a los días cotizados ni sube de 25 mínimos.
- **IBC de la ARL:** solo el salario de los días trabajados (mínimo proporcional). No se cotiza ARL en vacaciones, incapacidades ni licencias.
- **Base de parafiscales** (caja, ICBF, SENA): salario, vacaciones y licencias remuneradas. No incluye incapacidades.
- **Régimen subsidiado:** no se liquida salud (ni la del empleado ni la del empleador).
- **Exoneración (art. 114-1 E.T.):** si el año la tiene activada y el empleado devenga menos de 10 mínimos, no se paga salud del empleador, ICBF ni SENA. La caja sí se paga.
- **Fondo de solidaridad:** con IBC desde 4 mínimos, según los tramos del año. Lo paga todo el empleado.

### Redondeos

- Devengos y deducciones del empleado: al peso más cercano.
- IBC: al peso superior.
- Aportes de la planilla: el total de cada subsistema (salud, pensión), la ARL y los parafiscales se redondean al **múltiplo de 100 superior**.
- La parte del empleador es el total redondeado menos lo descontado al empleado. Por eso, con exoneración, la salud del empleador puede mostrar unos pocos pesos de ajuste.

## Provisiones (informativas)

Las provisiones son informativas. La liquidación oficial se hace en la Fase 5.

- **Base:** el salario de los días pagados, sin licencias no remuneradas, más el auxilio pagado.
- **Cesantías** y **prima:** base / 12.
- **Intereses:** 12 % de las cesantías del mes.
- **Vacaciones:** salario / 24, sin auxilio.

## ⚖️ Para validar con el contador

1. **Licencia no remunerada.** Por defecto, el empleador cotiza solo su 12 % de pensión sobre el salario de esos días; el empleado no cotiza, y no se paga salud, ARL ni parafiscales.
   - Las otras opciones son cotizar el 16 % (el empleado asume su 4 %) o no cotizar.
2. **Cotización por semanas (Decreto 2616 de 2013).** Se aplica a tiempo parcial con ingreso menor a 1 mínimo: de 1 a 7 días trabajados es 1 semana, de 8 a 14 son 2, de 15 a 21 son 3, y más de 21 es el mes completo.
   - El IBC es lo mayor entre lo devengado y 1/4 de mínimo por semana.
   - Por defecto la ARL también usa la base por semanas.
   - La salud sigue la marca de régimen subsidiado del contrato.
3. **Piso de incapacidad en tiempo parcial.** El piso de un salario mínimo diario se aplica solo a la jornada completa. En tiempo parcial se reconoce el 66,67 % de lo pactado.
4. **Medio tiempo con cotización mensual.** El IBC sube a 1 mínimo completo, aunque el salario sea medio mínimo. Es la regla general; para cotizar menos se debe elegir "por semanas".
5. **Jornada por días con cambio de salario en el mes.** Los días se pagan con el valor vigente al final del mes, y se muestra un aviso.
6. **Auxilio de transporte en tiempo parcial.** Se paga proporcional a los días trabajados, no a las horas.
