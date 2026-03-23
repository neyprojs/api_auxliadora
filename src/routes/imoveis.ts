import { Router } from "express";
import db from "../db";
import { gerarId } from "../utils";
import { ImovelStatus } from "../enums/status";

const router = Router();

router.post("/", (req, res) => {
  const { nome } = req.body;

  if (!nome?.trim()) {
    return res.status(400).json({ error: "Nome do imóvel é obrigatório" });
  }

  const id = gerarId();
  db.prepare("INSERT INTO imoveis (id, nome, status) VALUES (?, ?, ?)").run(
    id,
    nome.trim(),
    ImovelStatus.DISPONIVEL
  );

  res.status(201).json({ id, nome: nome.trim(), status: ImovelStatus.DISPONIVEL });
});

router.get("/", (_, res) => {
  const imoveis = db.prepare("SELECT * FROM imoveis").all();
  res.json(imoveis);
});

router.get("/:id", (req, res) => {
  const imovel = db.prepare("SELECT * FROM imoveis WHERE id = ?").get(req.params.id);

  if (!imovel) {
    return res.status(404).json({ error: "Imóvel não encontrado" });
  }

  res.json(imovel);
});

export default router;