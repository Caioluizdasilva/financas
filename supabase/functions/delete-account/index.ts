// Exclusão da própria conta. A conta apagada é sempre a do token da sessão: o
// pedido não aceita identificador de usuário, então ninguém exclui outra pessoa.
import { adminClient, authenticate, deleteAccount, HttpError, masterCount, publicClient, serve } from "../_shared/common.ts";

serve(async (req, input) => {
  const admin = adminClient();
  const caller = await authenticate(req, admin);
  if (input.confirmation !== "EXCLUIR") throw new HttpError(400, "Confirme a exclusão digitando EXCLUIR.");
  const password = String(input.password || "");
  if (!password) throw new HttpError(400, "Digite sua senha para continuar.");

  // Uma sessão aberta não basta: a senha é conferida de novo no servidor.
  const { data, error } = await publicClient().auth.signInWithPassword({ email: caller.email, password });
  if (error || data.user?.id !== caller.id) {
    if (error?.status === 429) throw new HttpError(429, "Muitas tentativas. Aguarde alguns minutos.");
    if (error && error.code !== "invalid_credentials") throw new HttpError(503, "Não foi possível conferir sua senha agora. Nenhum dado foi apagado.");
    throw new HttpError(403, "Senha incorreta. Nenhum dado foi apagado.");
  }

  const { data: profile, error: profileError } = await admin.from("profiles").select("role").eq("user_id", caller.id).maybeSingle();
  if (profileError) throw profileError;
  if (profile?.role === "master" && await masterCount(admin) <= 1) {
    throw new HttpError(409, "Esta é a única conta administradora. Promova outra pessoa antes de excluí-la.");
  }
  await deleteAccount(admin, caller.id);
  return { success: true };
});
