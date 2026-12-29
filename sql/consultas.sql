\echo '===== Q1. Pedidos del cliente 1273 con sus productos ====='
SELECT p.CodigoPedido,
       p.FechaPedido,
       ep.Nombre                     AS estado,
       c.Nombre || ' ' || c.Apellido AS cliente,
       pr.Nombre                     AS producto,
       cat.Nombre                    AS categoria,
       d.Cantidad,
       d.PrecioUnitario,
       d.Subtotal
FROM Pedido p
JOIN Cliente c        ON c.CodigoCliente        = p.CodigoCliente
JOIN EstadoPedido ep  ON ep.CodigoEstadoPedido  = p.CodigoEstadoPedido
JOIN DetallePedido d  ON d.CodigoPedido         = p.CodigoPedido
JOIN Producto pr      ON pr.CodigoProducto      = d.CodigoProducto
JOIN Categoria cat    ON cat.CodigoCategoria    = pr.CodigoCategoria
WHERE p.CodigoCliente = 1273
ORDER BY p.FechaPedido DESC, pr.Nombre;

\echo '===== Q2. Ventas por categoria ====='
SELECT cat.Nombre                       AS categoria,
       COUNT(DISTINCT p.CodigoPedido)   AS pedidos,
       SUM(d.Cantidad)                  AS unidades,
       SUM(d.Subtotal)                  AS ingresos
FROM DetallePedido d
JOIN Pedido p        ON p.CodigoPedido       = d.CodigoPedido
JOIN EstadoPedido ep ON ep.CodigoEstadoPedido = p.CodigoEstadoPedido
JOIN Producto pr     ON pr.CodigoProducto    = d.CodigoProducto
JOIN Categoria cat   ON cat.CodigoCategoria  = pr.CodigoCategoria
WHERE ep.Nombre <> 'CANCELADO'
GROUP BY cat.Nombre
ORDER BY ingresos DESC;

\echo '===== Q3. Top 10 productos mas vendidos ====='
SELECT pr.CodigoProducto,
       pr.Nombre,
       SUM(d.Cantidad)  AS unidades_vendidas,
       SUM(d.Subtotal)  AS ingresos
FROM DetallePedido d
JOIN Pedido p        ON p.CodigoPedido       = d.CodigoPedido
JOIN EstadoPedido ep ON ep.CodigoEstadoPedido = p.CodigoEstadoPedido
JOIN Producto pr     ON pr.CodigoProducto    = d.CodigoProducto
WHERE ep.Nombre <> 'CANCELADO'
GROUP BY pr.CodigoProducto, pr.Nombre
ORDER BY unidades_vendidas DESC, ingresos DESC
LIMIT 10;

\echo '===== Q4. Pedidos con saldo pendiente (top 10) ====='
WITH pagado AS (
    SELECT pa.CodigoPedido, SUM(pa.Monto) AS total_pagado
    FROM Pago pa
    JOIN EstadoPago es ON es.CodigoEstadoPago = pa.CodigoEstadoPago
    WHERE es.Nombre = 'APROBADO'
    GROUP BY pa.CodigoPedido
)
SELECT p.CodigoPedido,
       ep.Nombre                                AS estado,
       p.Total,
       COALESCE(pg.total_pagado, 0)             AS total_pagado,
       p.Total - COALESCE(pg.total_pagado, 0)   AS saldo_pendiente
FROM Pedido p
JOIN EstadoPedido ep ON ep.CodigoEstadoPedido = p.CodigoEstadoPedido
LEFT JOIN pagado pg  ON pg.CodigoPedido       = p.CodigoPedido
WHERE ep.Nombre <> 'CANCELADO'
  AND p.Total - COALESCE(pg.total_pagado, 0) > 0
ORDER BY saldo_pendiente DESC
LIMIT 10;

\echo '----- Conteo de pedidos con saldo pendiente -----'
SELECT COUNT(*) AS pedidos_con_saldo
FROM Pedido p
JOIN EstadoPedido ep ON ep.CodigoEstadoPedido = p.CodigoEstadoPedido
WHERE ep.Nombre <> 'CANCELADO'
  AND p.Total > COALESCE((SELECT SUM(pa.Monto)
                            FROM Pago pa
                            JOIN EstadoPago es ON es.CodigoEstadoPago = pa.CodigoEstadoPago
                           WHERE pa.CodigoPedido = p.CodigoPedido
                             AND es.Nombre = 'APROBADO'), 0);

\echo '===== Q5. Top 10 clientes por gasto (minimo 5 pedidos) ====='
SELECT c.CodigoCliente,
       c.Nombre || ' ' || c.Apellido AS cliente,
       COUNT(p.CodigoPedido)         AS pedidos,
       SUM(p.Total)                  AS total_gastado,
       ROUND(AVG(p.Total), 2)        AS ticket_promedio
FROM Cliente c
JOIN Pedido p        ON p.CodigoCliente      = c.CodigoCliente
JOIN EstadoPedido ep ON ep.CodigoEstadoPedido = p.CodigoEstadoPedido
WHERE ep.Nombre <> 'CANCELADO'
GROUP BY c.CodigoCliente, c.Nombre, c.Apellido
HAVING COUNT(p.CodigoPedido) >= 5
ORDER BY total_gastado DESC
LIMIT 10;

\echo '===== Q6. Ingresos por metodo de pago ====='
SELECT mp.Nombre         AS metodo_pago,
       COUNT(*)          AS cantidad_pagos,
       SUM(pa.Monto)     AS total_recaudado
FROM Pago pa
JOIN MetodoPago mp ON mp.CodigoMetodoPago = pa.CodigoMetodoPago
JOIN EstadoPago es ON es.CodigoEstadoPago = pa.CodigoEstadoPago
WHERE es.Nombre = 'APROBADO'
GROUP BY mp.Nombre
ORDER BY total_recaudado DESC;

\echo '===== Q7. Productos con existencia baja ====='
SELECT pr.CodigoProducto,
       pr.Nombre,
       cat.Nombre AS categoria,
       pr.Existencia,
       pr.Precio
FROM Producto pr
JOIN Categoria cat ON cat.CodigoCategoria = pr.CodigoCategoria
WHERE pr.Activo = TRUE
  AND pr.Existencia < 10
ORDER BY pr.Existencia, pr.Nombre;

\echo '===== Q8. Pedidos con total inconsistente (esperado: 0) ====='
SELECT p.CodigoPedido, p.Total, SUM(d.Subtotal) AS suma_detalles
FROM Pedido p
JOIN DetallePedido d ON d.CodigoPedido = p.CodigoPedido
GROUP BY p.CodigoPedido, p.Total
HAVING p.Total <> SUM(d.Subtotal);
