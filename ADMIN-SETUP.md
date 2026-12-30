# Banco de dados e funções do servidor

As operações administrativas e a exclusão de conta rodam em duas funções do Supabase. Sem elas publicadas, o aplicativo mostra um erro claro e nada é alterado.

| Função | Quem pode chamar | O que faz |
|---|---|---|
| `admin-users` | Só contas `master` | Cria, edita, altera a senha e exclui usuários |
| `delete-account` | A própria pessoa, com a senha | Exclui a conta de quem está conectado |

## Ordem de publicação

1. **Banco:** execute `supabase/migrations/20261230120000_reformulacao.sql`. Ela copia os dados para o esquema `financas_backup`, que não é acessível pela API, antes de qualquer mudança.
2. **Funções:**
   ```bash
   supabase link --project-ref dndywuldnugkehqntcar
   supabase functions deploy admin-users
   supabase functions deploy delete-account
   ```
3. **Aplicativo:** só depois publique a versão nova na branch `main`.

Projeto novo, do zero: execute antes, nesta ordem, `supabase/schema.sql`, `supabase-migration-v1.sql` e `supabase-management-migration.sql`.

## Voltar atrás

`supabase/rollback/20261230120000_reformulacao.sql` desfaz as permissões e a trava da Minha moto sem tocar nos lançamentos. O mesmo arquivo explica como restaurar os dados de uma conta e quando apagar as cópias.

## Minha moto

O acesso é individual: **Gestão de pessoas → Editar usuário e acessos → Minha moto**. O banco recusa registros da moto de quem não tem autorização. Retirar o acesso não apaga o que já foi registrado.

Os outros módulos são preferências de exibição: controlam o menu e a navegação, não o banco.

## Segurança

- As funções conferem o token da sessão no Supabase Auth e o papel `master` no banco. Por isso `verify_jwt` fica desligado em `supabase/config.toml`: a verificação automática só entende as chaves antigas.
- A chave secreta fica só no servidor. Nunca a coloque em `auth.js`, `app.js` ou outro arquivo público.
- Senhas vão direto para o Supabase Auth: não são gravadas em tabelas nem registradas em logs.
- Não é possível excluir nem rebaixar o único administrador.
