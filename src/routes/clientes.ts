import { Router } from "express";
import db from "../db";
import { gerarId } from "../utils";

const router = Router();

router.post("/", (req, res) => {
  const { nome, email } = req.body;

  if (!nome?.trim() || !email?.trim()) {
    return res.status(400).json({ error: "Nome e email são obrigatórios" });
  }

  try {
    const id = gerarId();
    db.prepare("INSERT INTO clientes (id, nome, email) VALUES (?, ?, ?)").run(
      id,
      nome.trim(),
      email.trim()
    );

    res.status(201).json({ id, nome: nome.trim(), email: email.trim() });
  } catch (err: any) {
    if (err.code === "SQLITE_CONSTRAINT") {
      return res.status(409).json({ error: "Email já cadastrado" });
    }
    res.status(500).json({ error: "Erro ao criar cliente" });
  }
});

router.get("/", (_, res) => {
  const clientes = db.prepare("SELECT * FROM clientes").all();
  res.json(clientes);
});

export default router;