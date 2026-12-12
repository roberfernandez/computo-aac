# Continuidad al cambiar de año y almacenamiento lleno

## Diagnóstico — 12/12/2026

Base: `5b9a6328209f6f6b708a1217cdd69d39f4e940c6`. Róber comunica que,
al pasar con la flecha de diciembre de 2027 a enero de 2028, las fiestas no
continúan su ciclo M y la distribución vuelve a cambiar tras recargar.

La inspección de la aplicación muestra el encabezado 2028 acompañado de los
días y un mensaje de 2027. La consola registra `QuotaExceededError` al escribir
`metro-year-2028`. No se modifica la fase ni el patrón para absorber este síntoma.

`loadYear` cambiaba año, mes y períodos antes de guardar/generar el calendario.
La rama de generación no capturaba el fallo de cuota. El encabezado quedaba en
el año solicitado y el calendario seguía siendo el que hubiera en memoria.
Según la navegación previa podía verse otro año diferente bajo el mismo rótulo;
por eso la recarga no reproducía la misma distribución.

La comprobación independiente contra 28 días de julio del PDF oficial de 2027
(sin fiestas de acompañamiento) confirma la continuidad K/L/M/N hasta 2035,
incluyendo años bisiestos. Para M, enero de 2028 tiene DCOM el 7, 8, 17, 22 y 26,
y FEST el 9, 18, 23 y 27. Son previsiones del ciclo; las fiestas de acompañamiento
de años no publicados siguen pendientes y no se extrapolan las de 2027.

## Corrección

- Año, mes, plan, días, períodos, saldo previo y versión se presentan juntos
  sólo después de preparar y guardar la carga correspondiente. Un fallo conserva
  la vista anterior y comunica qué año no se ha podido abrir.
- `storeCalendarYearSnapshot` guarda metadatos/colas primero y el calendario
  al final. Si falla, restaura los metadatos; no sustituye un calendario por otro
  año. La cola de borrados se cancela sólo para las claves restauradas.
- Con cuota llena, consulta las copias de hechos retributivos del mismo usuario
  autenticado. Sólo libera una caché derivada local si coincide estructuralmente
  con su copia actual del servidor, no tiene cambios pendientes y conserva su
  calendario de origen en el dispositivo. Empieza por la mayor y reintenta.
- No se borran calendarios, períodos, perfiles, SAP, copias de recuperación ni
  datos remotos. Las cachés diferentes, pendientes, sin fuente local o sin
  respaldo verificable se conservan. Si no se puede recuperar espacio, la carga
  falla de forma controlada y la vista anterior permanece coherente.
- La recuperación descarta resultados tardíos y no sobreescribe una modificación
  del calendario que llegue mientras esperaba la respuesta del servidor.

Se mantienen las claves existentes, la sincronización con RLS por propietario,
las reglas laborales, los calendarios importados y las asignaciones personales.
La comprobación de la cuenta afectada se limita a lectura durante el diagnóstico;
la corrección se aplica por el flujo normal de la app, sin regeneración manual.

## Pruebas y estado

Regresiones en `letter-calendar.test.mjs`: PDF independiente para K/L/M/N,
continuidad de todos los meses hasta 2035, carga/recarga de enero de 2028,
períodos propios del nuevo año, fallo de cuota síncrono/asíncrono que conserva
la vista completa y descarte de una respuesta tardía.

Regresiones en `payroll-sync.test.mjs`: liberación de caché equivalente con
JSON en distinto orden, conservación de calendarios y respaldos, rechazo de
cachés divergentes/pendientes/sin fuente, servidor inaccesible, restauración de
metadatos y protección de una modificación concurrente.

Verificación local: 85 pruebas superadas y una prueba opcional de imagen privada
omitida. Incluye períodos, importaciones, hechos laborales, vísperas, SAP y
correcciones privadas. ESLint no presenta errores; conserva advertencias previas
de la página. TypeScript sigue mostrando ocho diagnósticos en código previo de
la página y del panel SAP; ninguno pertenece al nuevo almacenamiento ni a la
carga de año. No se declara esa comprobación como superada.
CI, compilación y publicación pendientes. Candidato hasta la confirmación
funcional expresa del usuario; no se da por validado por las pruebas técnicas.
