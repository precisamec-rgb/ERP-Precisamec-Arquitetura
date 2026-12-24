// ERP Precisamec · Leitura do comprovante por IA: desativada em 2026-12-24 (dependia de crédito pago da API).
// Não chama a IA nem o banco. O código completo está no histórico do git (PR 115).
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
Deno.serve((req) => req.method === "OPTIONS"
  ? new Response("ok", { headers: cors })
  : new Response(JSON.stringify({ erro: "A leitura por IA foi desativada." }), { status: 410, headers: { ...cors, "Content-Type": "application/json" } }));
