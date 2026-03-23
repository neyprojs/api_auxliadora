import { Router } from "express";
import db from "../db";
import { gerarId } from "../utils";
import { PropostaStatus, ImovelStatus } from "../enums/status";

const router = Router();

function podeTransicionar(atual: string, proximo: string): boolean {
  const fluxo: Record<string, string[]> = {
    [PropostaStatus.NOVA]: [
      PropostaStatus.ANALISE_CREDITO,
      PropostaStatus.REPROVADA,
      PropostaStatus.CANCELADA,
    ],
    [PropostaStatus.ANALISE_CREDITO]: [
      PropostaStatus.CONTRATO_EMITIDO,
      PropostaStatus.REPROVADA,
      PropostaStatus.CANCELADA,
    ],
    [PropostaStatus.CONTRATO_EMITIDO]: [
      PropostaStatus.ASSINADO,
      PropostaStatus.REPROVADA,
      PropostaStatus.CANCELADA,
    ],
    [PropostaStatus.ASSINADO]: [
      PropostaStatus.ATIVO,
      PropostaStatus.REPROVADA,
      PropostaStatus.CANCELADA,
    ],
    [PropostaStatus.ATIVO]: [],
    [PropostaStatus.REPROVADA]: [],
    [PropostaStatus.CANCELADA]: [],
  };

  return fluxo[atual]?.includes(proximo) ?? false;
}

router.post("/", (req, res) => {
  const { clienteId, imovelId } = req.body;

  if (!clienteId || !imovelId) {
    return res.status(400).json({ error: "clienteId e imovelId são obrigatórios" });
  }

  try {
    const result = db.transaction(() => {
      const cliente = db
        .prepare("SELECT 1 FROM clientes WHERE id = ?")
        .get(clienteId);
      if (!cliente) throw new Error("Cliente não encontrado");

      const imovel = db
        .prepare("SELECT status FROM imoveis WHERE id = ?")
        .get(imovelId) as { status: string } | undefined;

      if (!imovel) throw new Error("Imóvel não encontrado");
      if (imovel.status !== ImovelStatus.DISPONIVEL) {
        throw new Error("Imóvel não está disponível");
      }

      db.prepare("UPDATE imoveis SET status = ? WHERE id = ?").run(
        ImovelStatus.EM_NEGOCIACAO,
        imovelId
      );

      const propostaId = gerarId();
      db.prepare(
        "INSERT INTO propostas (id, clienteId, imovelId, status) VALUES (?, ?, ?, ?)"
      ).run(propostaId, clienteId, imovelId, PropostaStatus.NOVA);

      return { propostaId, clienteId, imovelId };
    })();

    res.status(201).json({
      id: result.propostaId,
      clienteId: result.clienteId,
      imovelId: result.imovelId,
      status: PropostaStatus.NOVA,
    });
  } catch (err: any) {
    if (err.message.includes("Cliente não encontrado") || err.message.includes("Imóvel não encontrado")) {
      return res.status(404).json({ error: err.message });
    }
    if (err.message.includes("disponível")) {
      return res.status(409).json({ error: "Imóvel não está disponível" });
    }
    return res.status(500).json({ error: "Erro interno ao criar proposta" });
  }
});

router.patch("/:id/status", (req, res) => {
  const { id } = req.params;
  const { status: novoStatus } = req.body;

  if (!novoStatus || !Object.values(PropostaStatus).includes(novoStatus)) {
    return res.status(400).json({ error: "Status inválido" });
  }

  try {
    const proposta = db
      .prepare("SELECT * FROM propostas WHERE id = ?")
      .get(id) as any;

    if (!proposta) {
      return res.status(404).json({ error: "Proposta não encontrada" });
    }

    if (!podeTransicionar(proposta.status, novoStatus)) {
      return res.status(400).json({
        error: `Transição de ${proposta.status} → ${novoStatus} não permitida`,
      });
    }

    db.transaction(() => {
      db.prepare("UPDATE propostas SET status = ? WHERE id = ?").run(
        novoStatus,
        id
      );

      if (novoStatus === PropostaStatus.ATIVO) {
        db.prepare("UPDATE imoveis SET status = ? WHERE id = ?").run(
          ImovelStatus.ALUGADO,
          proposta.imovelId
        );
      } else if (
        novoStatus === PropostaStatus.REPROVADA ||
        novoStatus === PropostaStatus.CANCELADA
      ) {
        db.prepare("UPDATE imoveis SET status = ? WHERE id = ?").run(
          ImovelStatus.DISPONIVEL,
          proposta.imovelId
        );
      }
    })();

    const atualizada = db
      .prepare("SELECT * FROM propostas WHERE id = ?")
      .get(id);

    res.status(200).json(atualizada);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Erro ao atualizar status" });
  }
});

router.get("/:id", (req, res) => {
  const proposta = db
    .prepare("SELECT * FROM propostas WHERE id = ?")
    .get(req.params.id);

  if (!proposta) return res.status(404).json({ error: "Proposta não encontrada" });

  res.json(proposta);
});

export default router;