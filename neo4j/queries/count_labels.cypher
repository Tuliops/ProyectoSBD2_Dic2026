MATCH ()-[r]->()
RETURN type(r) AS tipoRelacion, count(*) AS total
ORDER BY total DESC