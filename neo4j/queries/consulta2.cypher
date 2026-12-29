//Identificar los productos más vendidos y las categorías con mayor movimiento.
MATCH (pe:Pedido)-[r:CONTIENE]->(p:Producto)
RETURN
  'Producto mas vendido' AS tipo_de_Consulta,
  p.nombre AS nombre,
  sum(r.cantidad) AS unidades,
  round(sum(r.cantidad * r.precio_unitario), 2) AS ingresos,
  count(DISTINCT pe) AS pedidos
ORDER BY unidades DESC
LIMIT 1

  UNION
MATCH (pe:Pedido)-[r:CONTIENE]->(p:Producto)-[:PERTENECE_A]->(cat:Categoria)
RETURN
  "Categoria con mayor movimiento" AS tipo_de_Consulta,
  cat.nombre AS nombre,
  sum(r.cantidad) AS unidades,
  round(sum(r.cantidad * r.precio_unitario), 2) AS ingresos,
  count(DISTINCT pe) AS pedidos
ORDER BY ingresos DESC
LIMIT 1;
