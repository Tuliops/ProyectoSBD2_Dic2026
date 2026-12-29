#!/bin/bash

DB_USER="admin"
DB_NAME="Proyecto"
LOG_FILE="./bitacora_ejecucion.log"
CARPETA="./archivos_entrada"
RUTA_ARCHIVO_Categoria=$1
RUTA_ARCHIVO_Cliente=$2
RUTA_ARCHIVO_Producto=$3
RUTA_ARCHIVO_Pedido=$4
RUTA_ARCHIVO_DP=$5
RUTA_ARCHIVO_Pago=$6

if [ "$#" -ne 6 ];  then
    echo "$(date '+%Y-%m-%d %H:%M:%S') - Error: faltan rutas de los archivos" | tee -a "$LOG_FILE"
    exit 1
fi

for ARCHIVO in "$@"; do 
    echo "$CARPETA/$ARCHIVO"
    if [ ! -f "$CARPETA/$ARCHIVO" ]; then
        echo "$(date '+%Y-%m-%d %H:%M:%S') - Error: no existe el archivo: $ARCHIVO" | tee -a "$LOG_FILE"
        exit 1 
    fi 
done

cargar_archivo() { RUTA_ARCHIVO=$1 TABLA_TEMPORAL=$2 COLUMNAS=$3

    RESULTADO=$(psql -v ON_ERROR_STOP=1 -U "$DB_USER" -d "$DB_NAME" -c "\copy $TABLA_TEMPORAL ($COLUMNAS) FROM '$CARPETA/$RUTA_ARCHIVO' WITH CSV HEADER DELIMITER ',';" 2>&1)
    CODIGO_SALIDA=$?

    if [ $CODIGO_SALIDA -ne 0 ]; then
        echo "$(date '+%Y-%m-%d %H:%M:%S') - Error: falló la carga del archivo $RUTA_ARCHIVO. Detalle: $RESULTADO" | tee -a "$LOG_FILE"
        exit 1
    else
        echo "$(date '+%Y-%m-%d %H:%M:%S') - Archivo $RUTA_ARCHIVO cargado correctamente. $RESULTADO" | tee -a "$LOG_FILE"
    fi

}

echo "$(date '+%Y-%m-%d %H:%M:%S') - iniciando carga a tabla temporal" | tee -a "$LOG_FILE"

psql -U $DB_USER -d $DB_NAME -c "TRUNCATE TABLE Categoria_Temporal;" 2>&1

psql -U $DB_USER -d $DB_NAME -c "TRUNCATE TABLE Cliente_Temporal;" 2>&1

psql -U $DB_USER -d $DB_NAME -c "TRUNCATE TABLE Producto_Temporal;" 2>&1

psql -U $DB_USER -d $DB_NAME -c "TRUNCATE TABLE Pedido_Temporal;" 2>&1

psql -U $DB_USER -d $DB_NAME -c "TRUNCATE TABLE DetallePedido_Temporal;" 2>&1

psql -U $DB_USER -d $DB_NAME -c "TRUNCATE TABLE Pago_Temporal;" 2>&1

cargar_archivo "$RUTA_ARCHIVO_Categoria" "Categoria_Temporal" "categoria_id, nombre, descripcion, activa"

cargar_archivo "$RUTA_ARCHIVO_Cliente" "Cliente_Temporal" "cliente_id, nombres, apellidos, correo, telefono, fecha_registro, estado"

cargar_archivo "$RUTA_ARCHIVO_Producto" "Producto_Temporal" "producto_id, categoria_id, nombre, descripcion, precio, existencias, activo, fecha_creacion"

cargar_archivo "$RUTA_ARCHIVO_Pedido" "Pedido_Temporal" "pedido_id, cliente_id, fecha_pedido, estado, total"

cargar_archivo "$RUTA_ARCHIVO_DP" "DetallePedido_Temporal" "detalle_id, pedido_id, producto_id, cantidad, precio_unitario, subtotal"

cargar_archivo "$RUTA_ARCHIVO_Pago" "Pago_Temporal" "pago_id, pedido_id, fecha_pago, metodo_pago, monto, estado, referencia"

echo "$(date '+%Y-%m-%d %H:%M:%S') - Inicia ejecución de sp carga a tablas" | tee -a "$LOG_FILE"

RESULTADO_SP=$(psql -U $DB_USER -d $DB_NAME -c "CALL sp_carga_tablas();" 2>&1)

if [ $? -eq 0 ]; then
    echo "$(date '+%Y-%m-%d %H:%M:%S') - Carga completada exitosamente." | tee -a "$LOG_FILE"
else
    echo "$(date '+%Y-%m-%d %H:%M:%S') - Error:  No se ejecutó el sp ($RESULTADO_SP)" | tee -a "$LOG_FILE"
fi
