#!/bin/bash

# script para carga de especificaciones a mongo


# parametros para conexion con MongoDB
export MSYS_NO_PATHCONV=1

CONTENEDOR="MongoProyectoBD2"
CONEXION="-u admin -p grupo2 --authenticationDatabase admin"
BASE="proyecto"
ARCHIVO=$1
LOG_FILE="./logs/carga_especificaciones.log"

mkdir -p ./logs

# mensaje con fecha en pantalla y en el log
log() {
    echo "$(date '+%Y-%m-%d %H:%M:%S') - $1" | tee -a "$LOG_FILE"
}

log "===== Inicia carga de especificaciones ====="

# veficicacion de ruta de archivo
if [ "$#" -ne 1 ]; then
    log "Error: indique la ruta del archivo JSONL. Uso: bash $0 <archivo.jsonl>"
    exit 1
fi

# verificacion de exsitencia del archivo
if [ ! -f "$ARCHIVO" ]; then
    log "Error: no existe el archivo $ARCHIVO"
    exit 1
fi

# error de falla de conexion con mongo
if ! docker ps --format '{{.Names}}' | grep -q "^${CONTENEDOR}$"; then
    log "Error: el contenedor $CONTENEDOR no esta corriendo"
    exit 1
fi

# crear colecciones e indices si no existen
RESULTADO=$(docker exec $CONTENEDOR mongosh $CONEXION $BASE --quiet -f /mongo/01_crear_colecciones.js 2>&1)
if [ $? -ne 0 ]; then
    log "Error al crear colecciones: $RESULTADO"
    exit 1
fi
log "Estructuras listas: $RESULTADO"

# JSONL -> coleccion temporal (el archivo entra por la entrada estandar)
RESULTADO=$(docker exec -i $CONTENEDOR mongoimport $CONEXION --db $BASE \
    --collection especificaciones_staging --drop < "$ARCHIVO" 2>&1)
if [ $? -ne 0 ]; then
    log "Error en mongoimport: $RESULTADO"
    exit 1
fi
log "mongoimport: $RESULTADO"

# validar y pasar a la coleccion final (updateOne + upsert)
RESULTADO=$(docker exec $CONTENEDOR mongosh $CONEXION $BASE --quiet -f /mongo/02_cargar_especificaciones.js 2>&1)
if [ $? -ne 0 ]; then
    log "Error en la carga de especificaciones: $RESULTADO"
    exit 1
fi
log "Carga: $RESULTADO"

log "===== Carga finalizada con exito ====="
exit 0