// ERP Precisamec · Cadastro de acessos pela Direção
// Cria ou altera o login (Supabase Auth) e o perfil do ERP (tabela perfis).
// Só quem tem perfil "diretoria" ativo pode chamar. A chave secreta fica só aqui no servidor.
import { createClient } from "npm:@supabase/supabase-js@2";

const PERFIS = ["diretoria", "comercial", "administrativo", "financeiro", "almoxarife", "encarregado", "supervisor", "rh"];
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const resp = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return resp({ erro: "Método não permitido" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

  // Quem está chamando?
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: quem, error: errQuem } = await admin.auth.getUser(token);
  if (errQuem || !quem?.user) return resp({ erro: "Faça login novamente." }, 401);
  const { data: perfilQuem } = await admin.from("perfis").select("perfil,ativo").eq("user_id", quem.user.id).maybeSingle();
  if (!perfilQuem || !perfilQuem.ativo || perfilQuem.perfil !== "diretoria") {
    return resp({ erro: "Só a Direção pode cadastrar acessos." }, 403);
  }

  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return resp({ erro: "Dados inválidos." }, 400); }
  const email = String(b.email || "").trim().toLowerCase();
  const usuario = String(b.usuario || email).trim().toLowerCase();
  const nome = String(b.nome || "").trim();
  const perfil = String(b.perfil || "");
  const ativo = b.ativo !== false;
  const senha = b.senha ? String(b.senha) : "";
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return resp({ erro: "E-mail inválido." }, 400);
  if (!nome) return resp({ erro: "Informe o nome." }, 400);
  if (!PERFIS.includes(perfil)) return resp({ erro: "Perfil inválido." }, 400);
  if (senha && senha.length < 6) return resp({ erro: "A senha precisa de ao menos 6 caracteres." }, 400);

  // Já existe perfil com esse login?
  const { data: existente } = await admin.from("perfis").select("user_id").eq("usuario", usuario).maybeSingle();
  let userId = existente?.user_id as string | undefined;
  if (userId === quem.user.id && !ativo) return resp({ erro: "Você não pode desativar o próprio acesso." }, 400);

  if (!userId) {
    if (!senha) return resp({ erro: "Informe a senha do novo acesso." }, 400);
    const { data: novo, error } = await admin.auth.admin.createUser({ email, password: senha, email_confirm: true, user_metadata: { nome } });
    if (error || !novo?.user) {
      const msg = /already/i.test(error?.message || "") ? "Já existe um login com esse e-mail." : (error?.message || "Falha ao criar login.");
      return resp({ erro: msg }, 400);
    }
    userId = novo.user.id;
  } else {
    const upd: Record<string, unknown> = { ban_duration: ativo ? "none" : "876000h", user_metadata: { nome } };
    if (senha) upd.password = senha;
    const { error } = await admin.auth.admin.updateUserById(userId, upd);
    if (error) return resp({ erro: error.message }, 400);
  }

  const { error: errPerfil } = await admin.from("perfis").upsert({ user_id: userId, usuario, nome, perfil, ativo });
  if (errPerfil) return resp({ erro: errPerfil.message }, 400);
  return resp({ ok: true, user_id: userId });
});
