import Database from "better-sqlite3";

const db = new Database("database.sqlite", { verbose: console.log }); // verbose para debug

db.exec(`
  CREATE TABLE IF NOT EXISTS clientes (
    id TEXT PRIMARY KEY,
    nome TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE
  );

  CREATE TABLE IF NOT EXISTS imoveis (
    id TEXT PRIMARY KEY,
    nome TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('Disponível', 'Em Negociação', 'Alugado'))
  );

  CREATE TABLE IF NOT EXISTS propostas (
    id TEXT PRIMARY KEY,
    clienteId TEXT NOT NULL,
    imovelId TEXT NOT NULL,
    status TEXT NOT NULL,
    FOREIGN KEY(clienteId) REFERENCES clientes(id) ON DELETE CASCADE,
    FOREIGN KEY(imovelId) REFERENCES imoveis(id) ON DELETE CASCADE
  );
`);

export default db;