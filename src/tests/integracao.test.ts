import request from "supertest";
import app from "../server";
import db from "../db";
import { PropostaStatus, ImovelStatus } from "../enums/status";

describe("Integração - Fluxo de Locação de Imóveis (Auxiliadora Predial)", () => {
  beforeEach(() => {
    db.prepare("DELETE FROM propostas").run();
    db.prepare("DELETE FROM imoveis").run();
    db.prepare("DELETE FROM clientes").run();
  });

  async function criarPropostaValida() {
    const resCliente = await request(app)
      .post("/clientes")
      .send({
        nome: "Cliente Teste",
        email: `cliente-${Date.now()}@exemplo.com`,
      });
    expect(resCliente.status).toBe(201);
    const clienteId = resCliente.body.id;

    const resImovel = await request(app)
      .post("/imoveis")
      .send({ nome: `Imóvel ${Date.now()}` });
    expect(resImovel.status).toBe(201);
    const imovelId = resImovel.body.id;

    const resProposta = await request(app)
      .post("/propostas")
      .send({ clienteId, imovelId });
    expect(resProposta.status).toBe(201);

    return { clienteId, imovelId, propostaId: resProposta.body.id };
  }

  async function avancarAteEstado(propostaId: string, estadoFinal: PropostaStatus) {
    const caminho: Partial<Record<PropostaStatus, PropostaStatus[]>> = {
      [PropostaStatus.ATIVO]: [
        PropostaStatus.ANALISE_CREDITO,
        PropostaStatus.CONTRATO_EMITIDO,
        PropostaStatus.ASSINADO,
        PropostaStatus.ATIVO,
      ],
      [PropostaStatus.REPROVADA]: [PropostaStatus.REPROVADA],
      [PropostaStatus.CANCELADA]: [PropostaStatus.CANCELADA],
    };

    const etapas = caminho[estadoFinal] || [];
    for (const status of etapas) {
      const res = await request(app)
        .patch(`/propostas/${propostaId}/status`)
        .send({ status });
      expect(res.status).toBe(200);
      expect(res.body.status).toBe(status);
    }
  }

  async function testarEstadoFinalImutavel(
    estadoFinal: PropostaStatus,
    estadosInvalidos: PropostaStatus[]
  ) {
    const { imovelId, propostaId } = await criarPropostaValida();
    await avancarAteEstado(propostaId, estadoFinal);

    for (const invalido of estadosInvalidos) {
      const res = await request(app)
        .patch(`/propostas/${propostaId}/status`)
        .send({ status: invalido });

      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/transição.*não permitida/i);
    }

    const propostaFinal = await request(app).get(`/propostas/${propostaId}`);
    expect(propostaFinal.body.status).toBe(estadoFinal);

    const imovelFinal = await request(app).get(`/imoveis/${imovelId}`);
    if (estadoFinal === PropostaStatus.ATIVO) {
      expect(imovelFinal.body.status).toBe(ImovelStatus.ALUGADO);
    } else {
      expect(imovelFinal.body.status).toBe(ImovelStatus.DISPONIVEL);
    }
  }

  describe("Criação de Proposta", () => {
    it("cria proposta e muda imóvel para Em Negociação", async () => {
      const { imovelId } = await criarPropostaValida();

      const imovel = await request(app).get(`/imoveis/${imovelId}`);
      expect(imovel.body.status).toBe(ImovelStatus.EM_NEGOCIACAO);
    });

    it("não permite proposta se imóvel já está Alugado", async () => {
      const { imovelId, propostaId } = await criarPropostaValida();

      await avancarAteEstado(propostaId, PropostaStatus.ATIVO);

      const resCliente = await request(app)
        .post("/clientes")
        .send({
          nome: "Outro Cliente",
          email: `outro-${Date.now()}@exemplo.com`,
        });
      expect(resCliente.status).toBe(201);
      const novoClienteId = resCliente.body.id;

      const res = await request(app)
        .post("/propostas")
        .send({ clienteId: novoClienteId, imovelId });

      expect(res.status).toBe(409);
      expect(res.body.error).toMatch(/disponível/i);
    });

    it("não altera status do imóvel se proposta falhar (ex: cliente inexistente)", async () => {
      const resImovel = await request(app)
        .post("/imoveis")
        .send({ nome: "Imóvel Teste Falha" });
      const imovelId = resImovel.body.id;

      const statusAntes = (await request(app).get(`/imoveis/${imovelId}`)).body.status;

      await request(app)
        .post("/propostas")
        .send({ clienteId: "inexistente", imovelId })
        .expect(404);

      const statusDepois = (await request(app).get(`/imoveis/${imovelId}`)).body.status;
      expect(statusDepois).toBe(statusAntes);
    });

    it("rejeita criação sem clienteId ou imovelId", async () => {
      const resSemCliente = await request(app)
        .post("/propostas")
        .send({ imovelId: "qualquer" });
      expect(resSemCliente.status).toBe(400);

      const resSemImovel = await request(app)
        .post("/propostas")
        .send({ clienteId: "qualquer" });
      expect(resSemImovel.status).toBe(400);
    });
  });

  describe("Atualização de Status", () => {
    it("avança fluxo completo até ATIVO", async () => {
      const { propostaId } = await criarPropostaValida();

      const etapas = [
        PropostaStatus.ANALISE_CREDITO,
        PropostaStatus.CONTRATO_EMITIDO,
        PropostaStatus.ASSINADO,
        PropostaStatus.ATIVO,
      ];

      for (const status of etapas) {
        const res = await request(app)
          .patch(`/propostas/${propostaId}/status`)
          .send({ status });
        expect(res.status).toBe(200);
        expect(res.body.status).toBe(status);
      }
    });

    it("reprovar ou cancelar devolve imóvel para Disponível", async () => {
      const { imovelId, propostaId } = await criarPropostaValida();

      await request(app)
        .patch(`/propostas/${propostaId}/status`)
        .send({ status: PropostaStatus.REPROVADA })
        .expect(200);

      let imovel = await request(app).get(`/imoveis/${imovelId}`);
      expect(imovel.body.status).toBe(ImovelStatus.DISPONIVEL);

      const resCliente = await request(app)
        .post("/clientes")
        .send({
          nome: "Novo Cliente",
          email: `cliente-${Date.now()}@exemplo.com`,
        });
      const novoClienteId = resCliente.body.id;

      const novaProposta = await request(app)
        .post("/propostas")
        .send({ clienteId: novoClienteId, imovelId });

      await request(app)
        .patch(`/propostas/${novaProposta.body.id}/status`)
        .send({ status: PropostaStatus.CANCELADA })
        .expect(200);

      imovel = await request(app).get(`/imoveis/${imovelId}`);
      expect(imovel.body.status).toBe(ImovelStatus.DISPONIVEL);
    });

    it("impede pular etapas (ex: NOVA → ASSINADO)", async () => {
      const { propostaId } = await criarPropostaValida();

      const res = await request(app)
        .patch(`/propostas/${propostaId}/status`)
        .send({ status: PropostaStatus.ASSINADO });

      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/transição.*não permitida/i);
    });

    it("rejeita status inválido no PATCH", async () => {
      const { propostaId } = await criarPropostaValida();

      const res = await request(app)
        .patch(`/propostas/${propostaId}/status`)
        .send({ status: "INVALIDO" });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain("Status inválido");
    });

    it("rejeita PATCH em proposta inexistente", async () => {
      const res = await request(app)
        .patch("/propostas/nao-existe-123/status")
        .send({ status: PropostaStatus.ANALISE_CREDITO });

      expect(res.status).toBe(404);
      expect(res.body.error).toBe("Proposta não encontrada");
    });
  });

  describe("Estados Finais Imutáveis", () => {
    it("ATIVO é imutável", async () => {
      await testarEstadoFinalImutavel(PropostaStatus.ATIVO, [
        PropostaStatus.REPROVADA,
        PropostaStatus.CANCELADA,
        PropostaStatus.ANALISE_CREDITO,
        PropostaStatus.CONTRATO_EMITIDO,
        PropostaStatus.ASSINADO,
        PropostaStatus.NOVA,
      ]);
    });

    it("REPROVADA é imutável", async () => {
      await testarEstadoFinalImutavel(PropostaStatus.REPROVADA, [
        PropostaStatus.ATIVO,
        PropostaStatus.CANCELADA,
        PropostaStatus.ANALISE_CREDITO,
        PropostaStatus.CONTRATO_EMITIDO,
        PropostaStatus.ASSINADO,
        PropostaStatus.NOVA,
      ]);
    });

    it("CANCELADA é imutável", async () => {
      await testarEstadoFinalImutavel(PropostaStatus.CANCELADA, [
        PropostaStatus.ATIVO,
        PropostaStatus.REPROVADA,
        PropostaStatus.ANALISE_CREDITO,
        PropostaStatus.CONTRATO_EMITIDO,
        PropostaStatus.ASSINADO,
        PropostaStatus.NOVA,
      ]);
    });
  });
});