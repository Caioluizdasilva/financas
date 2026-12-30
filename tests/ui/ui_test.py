"""Testes de tela da reformulação, com a nuvem simulada. Uso: python3 tests/ui/ui_test.py [pasta-de-capturas]"""
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tests' / 'visual'))
from harness import browser, new_context, open_app, serve  # noqa: E402

OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None
UID = '00000000-0000-4000-8000-000000000001'
failures = []


def check(cond, msg):
    print(('  ok  ' if cond else '  FALHOU  ') + msg)
    if not cond:
        failures.append(msg)


def shot(page, name):
    if OUT:
        OUT.mkdir(parents=True, exist_ok=True)
        page.wait_for_timeout(150)
        page.screenshot(path=str(OUT / f'{name}.png'))


def start(b, base, **kw):
    ctx = new_context(b, base, **kw)
    page = open_app(ctx, base)
    page.wait_for_selector('.app-shell .nav-item', timeout=20000, state='attached')
    page.on('dialog', lambda d: d.accept())
    return ctx, page


def go(page, view):
    page.evaluate("a=>document.querySelector('[data-action=\"go-'+a+'\"]').click()", view)


def saved(page):
    page.wait_for_timeout(900)
    return page.evaluate("u=>JSON.parse(localStorage.getItem('__mock_cloud')).user_data[u].state", UID)


def main():
    with serve(ROOT, 8180) as base, browser() as b:
        print('1. Cabeçalho, menu e módulos removidos')
        ctx, p = start(b, base, access={})
        check(p.inner_text('.sidebar .brand').split() == ['f.', 'Finanças'], 'o cabeçalho mostra só "Finanças"')
        menu = p.inner_text('#tabs')
        check(not any(x in menu for x in ('Simulador', 'Inteligência', 'Educação', 'Minha moto')), 'módulos removidos e Minha moto fora do menu')
        check(not p.query_selector('#advisor-fab'), 'sem botão do assistente')
        # toda ação go-* visível em qualquer tela leva a um lugar que existe
        for a in p.eval_on_selector_all('#tabs [data-action]', 'e=>e.map(x=>x.dataset.action)'):
            p.evaluate("a=>document.querySelector('#tabs [data-action=\"'+a+'\"]').click()", a)
            html = p.inner_html('#app')
            check('Não foi possível' not in html and not any('go-' + x in html for x in ('simulador', 'inteligencia', 'educacao', 'moto')), f'{a} abre sem links para módulos removidos')
        print('2. Minha moto sem autorização')
        p.evaluate("()=>{const x=document.createElement('button');x.dataset.action='go-moto';document.querySelector('#app').append(x);x.click()}")
        check('MINHA MOTO' not in p.inner_text('#app'), 'forçar a navegação não abre a tela')
        go(p, 'panel'); p.click('#sidebar-profile button')
        check(not p.query_selector('[data-section="motorcycle"]'), 'sem a opção nas configurações')

        print('3. Fontes de renda')
        p.click('[data-section="financial"]')
        check('Salário' in p.inner_text('.income-source-panel'), 'o salário antigo aparece como fonte')
        p.click('[data-income-add]')
        p.fill('[name=nome]', 'Diárias de evento'); p.select_option('[name=modalidade]', 'Diária')
        check(p.is_visible('[name=diasMes]') and not p.is_visible('[name=data]') and not p.is_visible('[name=dia]'), 'só aparecem os campos da modalidade')
        p.select_option('[name=regra]', 'Dia fixo do mês'); check(p.is_visible('[name=dia]'), 'dia do mês aparece quando é dia fixo')
        p.fill('[name=valor]', '150'); p.fill('[name=diasMes]', '4'); p.fill('[name=dia]', '20'); shot(p, 'renda-formulario'); p.click('#finance-form-dialog [type=submit]')
        s = saved(p); check([s['months'][k]['salary'] for k in s['keys']] == [5200, 5200, 5800], 'mês atual soma as fontes; passados não mudam')
        shot(p, 'renda-lista')
        p.click('[data-income-edit]:nth-of-type(1) >> nth=1'); p.fill('[name=valor]', '200'); p.click('#finance-form-dialog [type=submit]')
        check(saved(p)['months']['2026-11']['salary'] == 6000, 'editar atualiza o mês')
        p.click('[data-income-delete] >> nth=1'); s = saved(p)
        check(s['months']['2026-11']['salary'] == 5200 and len(s['incomeSources']) == 1, 'excluir atualiza o mês')
        check(p.query_selector('#account-center[open]') is not None, 'a central continua aberta')
        p.click('.account-center-close-inline'); go(p, 'planejamento'); p.evaluate("()=>document.querySelector('[data-action=go-month][data-month=\"2026-11\"]').click()")
        p.fill('[data-field=salary]', '7000'); p.press('[data-field=salary]', 'Tab'); check(p.is_visible('[data-action=income-auto]'), 'valor digitado à mão pode voltar para as fontes')
        p.click('[data-action=income-auto]'); check(saved(p)['months']['2026-11']['salary'] == 5200, 'voltou para a soma das fontes')

        print('4. Plano com itens: Viagem para Madrid')
        go(p, 'metas'); p.click('.goal-create-options [data-goal-type="Plano"]')
        p.fill('[name=nome]', 'Viagem para Madrid'); p.fill('[name=alvo]', '5000'); p.select_option('[name=bancoId]', 'b1')
        for i, (n, v) in enumerate([('Passagens aéreas', '2000'), ('Hospedagem', '1200'), ('Alimentação', '800'), ('Apagar', '10')]):
            p.click('[data-item-add]'); p.fill(f'.goal-item-editor >> nth={i} >> [data-item=nome]', n); p.fill(f'.goal-item-editor >> nth={i} >> [data-item=valor]', v)
        p.click('.goal-item-editor >> nth=3 >> [data-item-remove]')
        t = p.inner_text('[data-items-summary]').replace('\xa0', ' ')
        check('R$ 4.000,00' in t and 'Faltam R$ 1.000,00' in t, 'soma e diferença aparecem ao digitar'); shot(p, 'plano-criacao')
        p.click('[data-item-add]'); p.fill('.goal-item-editor >> nth=3 >> [data-item=valor]', '5'); p.click('#finance-form-dialog [type=submit]'); p.wait_for_timeout(300)
        box = p.evaluate("()=>document.querySelector('#finance-toast-region').matches(':popover-open')")
        check(box and p.query_selector('#finance-form-dialog'), 'item sem nome é recusado e o aviso fica acima da janela'); shot(p, 'aviso-acima')
        p.click('.goal-item-editor >> nth=3 >> [data-item-remove]'); p.click('#finance-form-dialog [type=submit]')
        g = saved(p)['goals'][-1]
        check(g['alvo'] == 5000 and [x['valor'] for x in g['itens']] == [2000, 1200, 800] and g['bancoId'] == 'b1', 'plano salvo com itens, conta e valor total intacto')
        p.click(f'[data-action=goal-detail][data-id="{g["id"]}"]'); shot(p, 'plano-detalhe')
        p.click('[data-delete-item] >> nth=0'); g = saved(p)['goals'][-1]
        check([x['nome'] for x in g['itens']] == ['Hospedagem', 'Alimentação'] and g['alvo'] == 5000, 'exclui um item sem apagar o plano nem mudar o total')
        p.click('[data-edit-item] >> nth=0'); p.fill('[name=valor]', '1500'); p.click('#finance-form-dialog [type=submit]'); p.wait_for_timeout(300)
        check('1.500,00' in p.inner_text('.goal-detail-dialog') or '••' in p.inner_text('.goal-detail-dialog'), 'depois de editar, volta para o detalhe')
        p.click('[data-add-item]'); p.fill('[name=nome]', 'Passeios'); p.fill('[name=valor]', '300'); p.click('#finance-form-dialog [type=submit]'); p.wait_for_timeout(300)
        check([x['valor'] for x in saved(p)['goals'][-1]['itens']] == [1500, 800, 300], 'edita e adiciona depois de salvo')
        for _ in range(3):
            p.click('[data-delete-item] >> nth=0')
        g = saved(p)['goals'][-1]; check(g['itens'] == [] and g['alvo'] == 5000, 'excluir todos os itens mantém o valor planejado')
        p.click('[data-add-child]'); p.fill('[name=nome]', 'Meta interna'); p.fill('[name=alvo]', '100'); p.click('#finance-form-dialog [type=submit]')
        p.click(f'[data-action=goal-detail][data-id="{g["id"]}"]'); p.click('[data-delete-child]'); p.wait_for_timeout(300)
        s = saved(p); check([x['nome'] for x in s['goals']][-1] == 'Viagem para Madrid' and p.query_selector('.goal-detail-dialog[open]'), 'meta interna sai sem apagar o plano')
        p.click('.goal-detail-dialog [data-close]')

        print('5. Excluir minha conta')
        p.click('#sidebar-profile button'); p.click('[data-section="security"]'); shot(p, 'seguranca'); p.click('[data-account-delete]'); shot(p, 'excluir-1'); p.click('[data-next]')
        p.fill('#delete-account-phrase', 'sim'); p.fill('#delete-own-password', 'x'); p.click('#delete-account-dialog [type=submit]')
        check('EXCLUIR' in p.inner_text('.delete-password-error'), 'exige a palavra de confirmação')
        p.evaluate("()=>localStorage.setItem('__mock_fn_error',JSON.stringify({status:403,body:{error:'Senha incorreta. Nenhum dado foi apagado.'}}))")
        p.fill('#delete-account-phrase', 'excluir'); p.click('#delete-account-dialog [type=submit]'); p.wait_for_timeout(200)
        check('Senha incorreta' in p.inner_text('.delete-password-error') and p.query_selector('.app-shell .nav-item'), 'senha errada mostra o motivo e mantém a sessão'); shot(p, 'excluir-2')
        p.evaluate("()=>localStorage.removeItem('__mock_fn_error')"); p.click('#delete-account-dialog [type=submit]')
        p.wait_for_selector('.auth-logout-note'); check('Conta excluída' in p.inner_text('.auth-logout-note'), 'ao concluir, sai e confirma')
        check(not p.__errors, f'sem erros de JavaScript {p.__errors}'); ctx.close()

        print('6. Minha moto com autorização')
        ctx, p = start(b, base, access={'moto': True}); go(p, 'moto'); check('MINHA MOTO' in p.inner_text('#app'), 'abre normalmente'); ctx.close()

        print('7. Painel administrativo')
        ctx, p = start(b, base, role='master'); go(p, 'people'); p.wait_for_selector('[data-action=admin-delete-user]'); shot(p, 'adm-pessoas')
        check('Educação' not in p.inner_text('#tabs'), 'sem Educação no menu'); check(p.locator('[data-action=admin-delete-user]').count() == 1, 'não oferece excluir a própria conta')
        calls = lambda: [c['body'] for c in p.evaluate('()=>window.__mockSupabaseCalls') if c.get('fn')]
        p.click('[data-action=admin-create-user]'); check(not p.is_checked('[name=module_moto]') and p.is_checked('[name=module_metas]'), 'Minha moto começa desligada'); shot(p, 'adm-criar')
        p.fill('[name=display_name]', 'Novo'); p.fill('[name=email]', 'n@x.com'); p.fill('[name=password]', '12345678')
        p.evaluate("()=>localStorage.setItem('__mock_fn_error',JSON.stringify({status:404}))"); p.click('.admin-user-dialog [type=submit]'); p.wait_for_timeout(300)
        check('não foi publicada' in p.inner_text('#finance-toast-region') and p.query_selector('.admin-user-dialog'), 'função ausente gera erro claro, não sucesso')
        p.evaluate("()=>localStorage.removeItem('__mock_fn_error')"); p.click('.admin-user-dialog [type=submit]'); p.wait_for_selector('.admin-user-dialog', state='detached')
        check(calls()[-1]['action'] == 'create' and calls()[-1]['module_access']['moto'] is False, 'envia a criação')
        p.click('[data-action=admin-user-password] >> nth=1'); p.fill('[name=password]', 'abcdefgh'); p.fill('[name=confirm]', 'abcdefgh'); p.click('.admin-user-dialog [type=submit]'); p.wait_for_timeout(300)
        check(calls()[-1]['action'] == 'set_password' and calls()[-1]['user_id'].endswith('2'), 'envia a nova senha da pessoa certa')
        p.click('[data-action=admin-delete-user]'); shot(p, 'adm-excluir'); n = len(calls()); p.fill('#admin-delete-email', 'outro@x.com'); p.click('.secure-delete-dialog [type=submit]')
        check(len(calls()) == n, 'e-mail errado não envia nada'); p.fill('#admin-delete-email', 'bruno@exemplo.com'); p.click('.secure-delete-dialog [type=submit]'); p.wait_for_timeout(300)
        check(calls()[-1] == {'action': 'delete', 'user_id': '00000000-0000-4000-8000-000000000002', 'confirm_email': 'bruno@exemplo.com'}, 'envia a exclusão confirmada')
        check(not p.__errors, f'sem erros de JavaScript {p.__errors}'); ctx.close()

        print('8. Celular')
        ctx, p = start(b, base, width=390, height=844, mobile=True); go(p, 'metas'); p.click('.goal-create-options [data-goal-type="Plano"]'); p.click('[data-item-add]'); shot(p, 'cel-plano')
        check(p.evaluate("()=>{const f=document.querySelector('#finance-form-dialog');return f.scrollWidth<=f.clientWidth+1}"), 'formulário cabe na largura'); p.click('#form-close')
        p.click('#mobile-profile'); p.click('[data-section="financial"]'); shot(p, 'cel-renda'); ctx.close()

        print('9. Página inicial')
        for name, w, h, mobile in (('computador', 1440, 900, False), ('notebook', 1100, 760, False), ('tablet', 820, 1100, False), ('celular', 390, 844, True), ('celular-pequeno', 320, 640, True)):
            ctx = new_context(b, base, width=w, height=h, mobile=mobile, logged_in=False)
            p = open_app(ctx, base); p.wait_for_selector('#auth-screen.ready')
            p.evaluate("()=>document.querySelectorAll('img[loading=lazy]').forEach(i=>i.loading='eager')")
            p.wait_for_function("()=>[...document.images].every(i=>i.complete&&(i.naturalWidth||!i.offsetParent))")
            if OUT:
                p.screenshot(path=str(OUT / f'inicio-{name}.png'), full_page=True)
            check(p.evaluate("()=>document.documentElement.scrollWidth<=innerWidth&&[...document.querySelectorAll('.lp button,.lp-nav button,.lp h1,.lp h2,.lp p')].every(e=>e.getBoundingClientRect().right<=innerWidth)"), f'{name}: sem rolagem lateral')
            small = p.eval_on_selector_all('.lp button,.lp-nav button,.lp a,.lp-nav a', 'e=>e.filter(x=>x.offsetParent&&x.getBoundingClientRect().height<40&&!x.closest(".lp-contact,.lp-security p")).map(x=>x.textContent)')
            check(not small, f'{name}: botões e links têm altura de toque {small}')
            for m, title in (('signup', 'Crie seu espaço.'), ('login', 'Que bom ter você de volta.')):
                n = p.locator(f'#auth-screen .lp-nav [data-auth-mode={m}], .lp [data-auth-mode={m}]').count()
                for i in range(n):
                    p.locator(f'#auth-screen .lp-nav [data-auth-mode={m}], .lp [data-auth-mode={m}]').nth(i).click()
                    if p.inner_text('#auth-title') != title or p.is_visible('.lp') or p.is_visible('.lp-nav'):
                        check(False, f'{name}: botão {m} {i} abre o formulário certo')
                    p.click('.auth-back-home')
                check(n > 1 and p.is_visible('.lp h1'), f'{name}: {n} botões de {m} abrem o formulário e o voltar funciona')
            ids = p.eval_on_selector_all('[data-auth-anchor]', 'e=>e.map(x=>x.dataset.authAnchor)')
            check(all(p.query_selector('#' + i) for i in ids), f'{name}: todos os links internos têm destino')
            check(p.locator('h1:visible').count() == 1 and not p.__errors, f'{name}: um título principal e sem erros {p.__errors}')
            ctx.close()
        print('10. Política de Privacidade')
        for w, mobile in ((1440, False), (390, True)):
            ctx = new_context(b, base, width=w, height=844, mobile=mobile, logged_in=False)
            p = open_app(ctx, base); p.wait_for_selector('#auth-screen.ready')
            p.locator('.lp-nav [data-auth-mode=login]').click(); check(not p.is_visible('#auth-privacy-note'), f'{w}: aviso não aparece no login')
            p.click('#auth-switch'); check(p.is_visible('#auth-privacy-note a'), f'{w}: aviso com link aparece no cadastro'); shot(p, f'cadastro-{w}')
            p.goto(base + '/privacidade.html'); check(p.locator('h1:visible').count() == 1 and p.evaluate('()=>document.documentElement.scrollWidth<=innerWidth'), f'{w}: página da política abre e cabe na tela')
            p.evaluate('()=>scrollTo(0,99999)'); check(p.evaluate('()=>scrollY>500'), f'{w}: a página rola'); p.evaluate('()=>scrollTo(0,0)'); shot(p, f'privacidade-{w}'); ctx.close()
        print('11. Primeiro acesso')
        novo = {'keys': [], 'months': {}, 'debts': [], 'goals': [], 'subscriptions': [], 'movements': [], 'banks': [], 'cats': ['Moradia', 'Transporte', 'Outros'], 'tipos': ['Débito'], 'profile': {}}
        ctx, p = start(b, base, access={})
        check(not p.query_selector('#setup-dialog'), 'quem já usa o app não vê a configuração'); ctx.close()
        ctx, p = start(b, base, role='master', state=novo); check(not p.query_selector('#setup-dialog'), 'o administrador não vê a configuração'); ctx.close()
        for name, kw in (('computador', dict(dark=True)), ('claro', dict(dark=False)), ('celular', dict(width=390, height=844, mobile=True))):
            ctx, p = start(b, base, access={}, state=novo, **kw); nxt = '#setup-dialog [type=submit]'; row = '.setup-row >> nth={} >> [data-f={}]'
            p.wait_for_selector('#setup-dialog[open]'); check(p.input_value('[data-f=chamado]') == 'Ana', f'{name}: abre sozinha e sugere o nome do cadastro'); shot(p, f'setup-{name}-1')
            p.click(nxt); p.fill(row.format(0, 'nome'), 'Salário'); p.click(nxt); check(p.is_visible('.setup-error'), f'{name}: renda sem valor é avisada')
            p.fill(row.format(0, 'valor'), '3000'); p.click('[data-add=income]'); p.fill(row.format(1, 'nome'), 'Diárias'); p.fill(row.format(1, 'valor'), '100'); p.select_option(row.format(1, 'modalidade'), 'Diária'); p.fill(row.format(1, 'diasMes'), '5'); shot(p, f'setup-{name}-2'); p.click(nxt)
            p.click('[data-bank=Nubank]'); p.fill('[data-f=outro]', 'Banco da Vila'); p.press('[data-f=outro]', 'Enter'); shot(p, f'setup-{name}-3'); p.click(nxt)
            p.click('[data-bill=Aluguel]'); p.fill(row.format(0, 'valor'), '900'); p.click('[data-bill=Internet]'); p.fill(row.format(1, 'valor'), '100'); p.fill(row.format(1, 'dia'), '15'); shot(p, f'setup-{name}-4'); p.click(nxt)
            p.click('[data-back]'); check(p.locator('.setup-row').count() == 2, f'{name}: voltar mantém o que foi preenchido'); p.click(nxt); shot(p, f'setup-{name}-5')
            p.select_option('[data-f=showValues]', '1'); p.click(nxt); t = p.inner_text('.setup-summary').replace('\xa0', ' '); check('3.500,00' in t and '1.000,00' in t and '2.500,00' in t, f'{name}: resumo soma renda e contas'); shot(p, f'setup-{name}-6')
            check(p.evaluate('()=>{const e=document.querySelector("#setup-dialog");return e.scrollWidth<=e.clientWidth+1}'), f'{name}: cabe na largura')
            p.click(nxt); st = saved(p); m = st['months']['2026-11']
            check([x['nome'] for x in st['incomeSources']] == ['Salário', 'Diárias'] and m['salary'] == 3500 and [(x['nome'], x['valor'], x['dia']) for x in m['fixos']] == [('Aluguel', 900, 10), ('Internet', 100, 15)] and sorted(x['nome'] for x in st['banks']) == ['Banco da Vila', 'Nubank'] and st['profile']['chamado'] == 'Ana', f'{name}: tudo salvo, sem duplicar')
            check('PLANEJAMENTO MENSAL' in p.inner_text('#app') and not p.query_selector('#setup-dialog'), f'{name}: termina no mês atual'); p.reload(); p.wait_for_selector('.app-shell .nav-item', state='attached'); p.wait_for_timeout(300); check(not p.query_selector('#setup-dialog') and not p.__errors, f'{name}: não aparece de novo {p.__errors}'); ctx.close()
        ctx, p = start(b, base, access={}, state=novo); p.click('#setup-dialog [type=submit]'); p.wait_for_timeout(900); p.reload(); p.wait_for_selector('#setup-dialog[open]')
        check('De onde vem' in p.inner_text('#setup-title'), 'fechar a página no meio retoma na mesma etapa'); p.keyboard.press('Escape'); p.wait_for_timeout(900); p.reload(); p.wait_for_selector('.setup-pending')
        check(not p.query_selector('#setup-dialog'), 'configurar depois não insiste no próximo acesso'); shot(p, 'setup-depois'); p.click('[data-action=setup-open]'); check('De onde vem' in p.inner_text('#setup-title'), 'dá para continuar pela Visão geral'); ctx.close()
    print('\n' + (f'{len(failures)} falha(s)' if failures else 'Todas as verificações passaram'))
    sys.exit(bool(failures))


if __name__ == '__main__':
    main()
