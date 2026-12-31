# Candidata local para Nòmina

Parche para una copia limpia de roberfernandez/nomina en 61abe85c007cec9240327835368392b4016406ad. No se ha modificado el repositorio de Nòmina. Desde la copia desechable, con las rutas absolutas correspondientes:

    git apply --check "$COMPUTO_REPO/experiments/nomina/parcial.patch"
    git apply "$COMPUTO_REPO/experiments/nomina/parcial.patch"
    COMPUTO_REPO="$COMPUTO_REPO" node --test tests/*.test.mjs

El consumidor conserva los minutos observados de huelga parcial. Las unidades quedan sin determinar, incluso cuando hay minutos registrados. Así se mantiene pendiente el total del mes mixto y de las pagas extra. El cálculo de jornada completa se conserva. La pantalla muestra la duración registrada y explica el motivo de la espera. Un mes incompleto sin huelgas registradas no acredita un descuento cero.

Reversión en esa misma copia sin ediciones posteriores:

    git apply -R "$COMPUTO_REPO/experiments/nomina/parcial.patch"
