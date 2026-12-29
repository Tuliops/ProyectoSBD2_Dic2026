
// Consultar los pedidos realizados por un cliente y los productos incluidos en cada
//pedido
MATCH
  (c:Cliente {cliente_id: $cliente_id})-[:REALIZA]->(pe:Pedido)-[r:CONTIENE]->(p:Producto)
WITH
  c,
  pe,
  collect({
    producto_id: p.producto_id,
    nombre: p.nombre,
    cantidad: r.cantidad,
    precio_unitario: r.precio_unitario
  }) AS productos,
  sum(r.cantidad * r.precio_unitario) AS total_pedido
RETURN
  c.nombre AS cliente,
  pe.pedido_id AS pedido_id,
  round(total_pedido, 2) AS total_pedido,
  productos;