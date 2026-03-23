
# API de Locação de Imóveis - Auxiliadora Predial

## Descrição

API REST para gerenciar o fluxo completo de locação de imóveis, desde a intenção do cliente até a ativação do contrato.  
Implementa uma **máquina de estados** para garantir ordem lógica e imutabilidade das transições.

---

## Como rodar o projeto

### Pré-requisitos
- Node.js ≥ 18
- npm

### Instalação e execução

```bash
# 1. Instalar dependências
npm install

# 2. Iniciar em modo desenvolvimento (com recarregamento automático)
npm run dev
```

API disponível em:  
**http://localhost:3000**

Health check:  
**GET http://localhost:3000/health**

---

## Como executar os testes

```bash
# Executa todos os testes de integração
npm test
```

Os testes cobrem:
- Fluxo completo feliz (NOVA → ATIVO)
- Bloqueio de pulo de etapas
- Estados finais imutáveis (ATIVO, REPROVADA, CANCELADA)
- Devolução automática do imóvel para DISPONÍVEL em caso de reprovação/cancelamento
- Impedimento de múltiplas propostas no mesmo imóvel
- Validações de existência de cliente e imóvel

---

## Endpoints Principais

| Método | Endpoint                        | Descrição                                      | Status Codes esperados          |
|--------|---------------------------------|------------------------------------------------|----------------------------------|
| POST   | `/clientes`                     | Cadastra um cliente                            | 201, 400, 409 (email duplicado) |
| POST   | `/imoveis`                      | Cadastra um imóvel (inicia como DISPONÍVEL)    | 201, 400                        |
| POST   | `/propostas`                    | Inicia uma proposta de locação                 | 201, 400, 404, 409              |
| PATCH  | `/propostas/:id/status`         | Avança ou encerra o status da proposta         | 200, 400, 404                   |
| GET    | `/propostas/:id`                | Consulta detalhes de uma proposta              | 200, 404                        |
| GET    | `/imoveis/:id`                  | Consulta detalhes de um imóvel                 | 200, 404                        |
| GET    | `/clientes`                     | Lista todos os clientes (útil para debug)      | 200                             |
| GET    | `/imoveis`                      | Lista todos os imóveis                        | 200                             |

---

## Fluxo da Proposta – Máquina de Estados

**Fluxo obrigatório (feliz):**

```
NOVA → ANALISE_CREDITO → CONTRATO_EMITIDO → ASSINADO → ATIVO
```

**Transições permitidas de encerramento (em qualquer estado anterior a ATIVO):**

```
- REPROVADA
- CANCELADA
```

**Estados finais imutáveis:**

```
- ATIVO
- REPROVADA
- CANCELADA
```

Qualquer tentativa de transição inválida retorna **400 Bad Request** com mensagem descritiva.

---

## Regras de Negócio Implementadas

- Imóvel só aceita nova proposta se status = **Disponível**
- Ao criar proposta → imóvel muda para **Em Negociação** (dentro de transação)
- Ao atingir **ATIVO** → imóvel muda para **Alugado** (permanente)
- Ao atingir **REPROVADA** ou **CANCELADA** → imóvel volta para **Disponível**
- Transações atômicas na criação de proposta (evita race conditions básicas)
- Validação rigorosa de transições via função centralizada `podeTransicionar()`

---

## Decisões de Design & Arquitetura

- **Persistência**: SQLite via better-sqlite3 (simples, zero configuração, transacional)
- **Transações**: Usadas na criação de proposta e atualização de status + imóvel
- **Máquina de estados**: Centralizada em `podeTransicionar()` → fácil de auditar e evoluir
- **Testes**: Foco em integração (supertest + banco limpo por teste)
- **Estrutura de pastas**:

  ```
  src/
  ├── db.ts                # conexão + schema
  ├── enums/status.ts      # enums de status (Proposta e Imóvel)
  ├── routes/              # endpoints Express
  │   ├── clientes.ts
  │   ├── imoveis.ts
  │   └── propostas.ts
  ├── tests/
  │   └── integracao.test.ts
  ├── utils.ts             # gerador de ID simples
  └── server.ts
  ```

---
Feito com Node.js • TypeScript • Express • better-sqlite3 • SQLite • Jest  