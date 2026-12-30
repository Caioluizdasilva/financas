// Operações administrativas sobre contas. Só responde a quem tem papel "master"
// no banco. Ações: create, update, set_password e delete.
import { adminClient, authenticate, authMessage, deleteAccount, HttpError, masterCount, serve } from "../_shared/common.ts";

const MODULES = ["painel", "calendario", "entradas", "metas", "assinaturas", "planejamento", "moto", "dividas",
  "quitacao", "lembretes", "cartoes", "bancos", "projecao", "investimentos", "patrimonio", "relatorios"];

// "moto" só é liberado quando marcado; os demais módulos só são bloqueados quando desmarcados.
function moduleAccess(value: unknown): Record<string, boolean> {
  const access = value && typeof value === "object" ? value as Record<string, unknown> : {};
  return Object.fromEntries(MODULES.map((key) => [key, key === "moto" ? access[key] === true : access[key] !== false]));
}

function account(input: Record<string, unknown>) {
  const email = String(input.email || "").trim().toLowerCase();
  const display_name = String(input.display_name || "").trim().slice(0, 100);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "Informe um e-mail válido.");
  if (!display_name) throw new HttpError(400, "Informe o nome do usuário.");
  return { email, display_name, role: input.role === "master" ? "master" : "common", module_access: moduleAccess(input.module_access) };
}

function validPassword(value: unknown): string {
  const password = String(value || "");
  if (password.length < 8) throw new HttpError(400, "A senha precisa ter pelo menos 8 caracteres.");
  return password;
}

serve(async (req, input) => {
  const admin = adminClient();
  const caller = await authenticate(req, admin);
  const { data: callerProfile, error: callerError } = await admin.from("profiles")
    .select("role").eq("user_id", caller.id).maybeSingle();
  if (callerError) throw callerError;
  if (callerProfile?.role !== "master") throw new HttpError(403, "Acesso restrito ao usuário master.");

  const action = String(input.action || "");

  if (action === "create") {
    const profile = account(input);
    const { data, error } = await admin.auth.admin.createUser({
      email: profile.email, password: validPassword(input.password), email_confirm: true,
      user_metadata: { display_name: profile.display_name, financas_new_account: true },
    });
    if (error || !data.user) throw new HttpError(400, authMessage(error || {}));
    // O gatilho do banco já cria o perfil básico; aqui entram papel e permissões.
    const { data: saved, error: profileError } = await admin.from("profiles")
      .upsert({ user_id: data.user.id, ...profile }, { onConflict: "user_id" }).select("user_id").maybeSingle();
    if (profileError || !saved) {
      await admin.auth.admin.deleteUser(data.user.id); // não deixa conta pela metade
      throw new HttpError(500, "Não foi possível criar o perfil. A conta não foi criada.");
    }
    return { success: true, user_id: data.user.id };
  }

  const userId = String(input.user_id || "");
  if (!/^[0-9a-f-]{36}$/i.test(userId)) throw new HttpError(400, "Usuário não informado.");
  const { data: target, error: targetError } = await admin.auth.admin.getUserById(userId);
  if (targetError || !target.user) throw new HttpError(404, "Conta não encontrada.");

  if (action === "set_password") {
    const { error } = await admin.auth.admin.updateUserById(userId, { password: validPassword(input.password) });
    if (error) throw new HttpError(400, authMessage(error));
    return { success: true, user_id: userId };
  }

  const { data: previous, error: previousError } = await admin.from("profiles").select("*").eq("user_id", userId).maybeSingle();
  if (previousError) throw previousError;

  if (action === "update") {
    const profile = account(input);
    if (previous?.role === "master" && profile.role !== "master") {
      if (userId === caller.id) throw new HttpError(400, "Você não pode remover seu próprio acesso master.");
      if (await masterCount(admin) <= 1) throw new HttpError(400, "Este é o único administrador. Promova outra pessoa antes.");
    }
    const { error: profileError } = await admin.from("profiles").upsert({ user_id: userId, ...profile }, { onConflict: "user_id" });
    if (profileError) throw new HttpError(500, "Não foi possível salvar o perfil. Nada foi alterado.");
    const { error } = await admin.auth.admin.updateUserById(userId, {
      ...(profile.email !== target.user.email ? { email: profile.email, email_confirm: true } : {}),
      user_metadata: { ...(target.user.user_metadata || {}), display_name: profile.display_name },
    });
    if (error) {
      if (previous) await admin.from("profiles").upsert(previous, { onConflict: "user_id" });
      throw new HttpError(400, authMessage(error));
    }
    return { success: true, user_id: userId };
  }

  if (action === "delete") {
    if (userId === caller.id) throw new HttpError(400, "Para excluir a sua própria conta, use as configurações do perfil.");
    if (String(input.confirm_email || "").trim().toLowerCase() !== String(target.user.email || "").toLowerCase()) {
      throw new HttpError(400, "O e-mail de confirmação não é o desta conta.");
    }
    if (previous?.role === "master" && await masterCount(admin) <= 1) throw new HttpError(400, "Não é possível excluir o único administrador.");
    await deleteAccount(admin, userId);
    return { success: true, user_id: userId };
  }

  throw new HttpError(400, "Operação desconhecida. Atualize o aplicativo.");
});
