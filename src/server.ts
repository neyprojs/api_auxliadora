import express from "express";
import clientesRouter from "./routes/clientes";
import imoveisRouter from "./routes/imoveis";
import propostasRouter from "./routes/propostas";

const app = express();
app.use(express.json());

app.use("/clientes", clientesRouter);
app.use("/imoveis", imoveisRouter);
app.use("/propostas", propostasRouter);

app.get("/health", (_, res) => res.json({ status: "ok", uptime: process.uptime() }));

const PORT = process.env.PORT || 3000;

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Servidor rodando em http://localhost:${PORT}`);
  });
}

export default app;