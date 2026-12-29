const neo4j = require('neo4j-driver');

//  conexion al servidor neo4j 
const driver = neo4j.driver(
  process.env.NEO4J_URI,
  neo4j.auth.basic(process.env.NEO4J_USER, process.env.NEO4J_PASSWORD),
  { disableLosslessIntegers: true }
);


// Recibe la  query y opcionalmente los parametros 
const executeQuery = async (query, params = {}) => {
  const session = driver.session();
  try {
    // Ejecuta la consulta con los parametros y espera el resultado
    // session.run devuelve un objeto con records (filas) y summary
    return await session.run(query, params);
  } finally {
    await session.close();
  }
};

module.exports = { executeQuery, driver };