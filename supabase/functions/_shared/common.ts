import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

// O Supabase vai aposentar as chaves anon/service_role em 2027. Usa as novas
// quando existem e cai para as antigas enquanto o projeto ainda as tiver.
function projectKey(newName: string, legacyName: string): string {
  try {
    const key = JSON.parse(Deno.env.get(newName) || "{}").default;
    if (key) return key;
  } catch { /* formato inesperado: usa a chave antiga */ }
  const legacy = Deno.env.get(legacyName);
  if (!legacy) throw new Error(`Chave ausente no servidor: ${newName}/${legacyName}`);
  return legacy;
}

const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
export const adminClient = (): SupabaseClient =>
  createClient(Deno.env.get("SUPABASE_URL")!, projectKey("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY"), options);
export const publicClient = (): SupabaseClient =>
  createClient(Deno.env.get("SUPABASE_URL")!, projectKey("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY"), options);

export interface Caller { id: string; email: string }

// Quem chama é sempre identificado pelo token da sessão, conferido no Auth.
export async function authenticate(req: Request, admin: SupabaseClient): Promise<Caller> {
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) throw new HttpError(401, "Sessão não informada. Entre novamente.");
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, "Sua sessão expirou. Entre novamente.");
  return { id: data.user.id, email: data.user.email || "" };
}

export async function masterCount(admin: SupabaseClient): Promise<number> {
  const { count, error } = await admin.from("profiles")
    .select("user_id", { count: "exact", head: true }).eq("role", "master");
  if (error) throw error;
  return count ?? 0;
}

// Apaga a conta do Auth. As chaves estrangeiras (on delete cascade) removem o
// perfil e os dados financeiros na mesma transação; depois conferimos que não sobrou nada.
export async function deleteAccount(admin: SupabaseClient, userId: string): Promise<void> {
  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) throw new HttpError(500, "Não foi possível excluir a conta. Nenhum dado foi apagado.");
  for (const table of ["user_data", "profiles"]) {
    const { count, error: checkError } = await admin.from(table)
      .select("user_id", { count: "exact", head: true }).eq("user_id", userId);
    if (!checkError && !count) continue;
    const { error: cleanError } = await admin.from(table).delete().eq("user_id", userId);
    if (cleanError) {
      console.error("Exclusão incompleta em", table, cleanError.code);
      throw new HttpError(500, "O acesso foi removido, mas parte dos registros não pôde ser apagada. Avise o administrador.");
    }
  }
}

// Traduz as recusas conhecidas do Auth. Nunca registra senha nem corpo da requisição.
export function authMessage(error: { code?: string; message?: string }): string {
  const text = `${error.code || ""} ${error.message || ""}`;
  if (/email_exists|user_already_exists|already.*registered/i.test(text)) return "Já existe uma conta com este e-mail.";
  if (/weak_password|pwned|password should/i.test(text)) return "Senha recusada: use uma senha mais longa e menos comum.";
  if (/same_password/i.test(text)) return "A nova senha precisa ser diferente da atual.";
  if (/user_not_found|not found/i.test(text)) return "Conta não encontrada.";
  if (/email_address_invalid|validate email|invalid.*email/i.test(text)) return "O e-mail informado não foi aceito.";
  return "O serviço de acesso recusou a operação. Tente novamente.";
}

export function serve(handler: (req: Request, input: Record<string, unknown>) => Promise<unknown>) {
  Deno.serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
    if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);
    try {
      let input: unknown;
      try { input = await req.json(); } catch { throw new HttpError(400, "Pedido inválido."); }
      if (!input || typeof input !== "object") throw new HttpError(400, "Pedido inválido.");
      return json(await handler(req, input as Record<string, unknown>));
    } catch (error) {
      if (error instanceof HttpError) return json({ error: error.message }, error.status);
      console.error("Erro inesperado:", (error as { code?: string })?.code || (error as Error)?.message);
      return json({ error: "Erro inesperado no servidor. Tente novamente." }, 500);
    }
  });
}
