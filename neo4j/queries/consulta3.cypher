//Encontrar clietes similares
MATCH
  (cliente:Cliente {cliente_id: $cliente_id})-[:REALIZA]->(:Pedido)-[:CONTIENE]->(producto_en_comun:Producto)<-[:CONTIENE]-(:Pedido)<-[:REALIZA]-(clienteSimilar:Cliente)
// para que cliente no se recomiende cosas el mismo
WHERE cliente <> clienteSimilar
//agrupar
WITH
  cliente,
  clienteSimilar,
  collect(DISTINCT producto_en_comun) AS productos_compartidos
// busca el productos a recomentar
// Productos comprados por clientes similares que el cliente no ha comprado
MATCH
  (clienteSimilar)-[:REALIZA]->
  (:Pedido)-[:CONTIENE]->
  (producto_recomendado:Producto)
// productos que no tiene el cliente
WHERE
  NOT EXISTS {
    MATCH (cliente)-[:REALIZA]->(:Pedido)-[:CONTIENE]->(producto_recomendado)
  }
WITH DISTINCT
  producto_recomendado,
  clienteSimilar,
  size(productos_compartidos) AS coincidencias
// Agrupa por producto recomendado y acumula respaldo y puntuación total
WITH
  producto_recomendado,
  collect(DISTINCT clienteSimilar.cliente_id) AS clientes_similares,
  sum(coincidencias) AS puntuacion
//Top 5 ordenado de productos recomendados(por puntuacion )
RETURN
  producto_recomendado.producto_id AS recomendacion,
  producto_recomendado.nombre AS producto,
  size(clientes_similares) AS cantidad_clientes_similares,
  puntuacion
ORDER BY puntuacion DESC, cantidad_clientes_similares DESC
LIMIT 5;