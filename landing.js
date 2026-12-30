/* Página inicial do Finanças (antes do login).
   Os planos ficam em PLANS. Plus e Max ainda não são vendidos: ao lançar, defina
   "price", troque "available" para true e ligue a cobrança e o controle de acesso.
   Não publique preço nem recurso que ainda não exista. */
(()=>{'use strict';
const CONTACT='bylcscaio@gmail.com';
const PLANS=[
 {name:'Gratuito',available:true,price:'R$ 0',status:'Disponível agora',audience:'Para quem quer começar pelo básico: organizar o mês.',
  features:['Planejamento mensal completo','Fontes de renda, contas e parcelas do mês','Exportação dos seus dados'],
  limits:'Metas, calendário, dívidas e assinaturas farão parte do Plus.'},
 {name:'Plus',available:false,price:'Em breve',status:'Em preparação',audience:'Para quem quer acompanhar compromissos e objetivos além do mês.',
  features:['Tudo do Gratuito','Planos e metas','Calendário financeiro','Dívidas e quitação','Assinaturas','Controles personalizados, como carro, moto e casa'],
  limits:'Os controles de carro e casa ainda serão desenvolvidos.'},
 {name:'Max',available:false,price:'Em breve',status:'Em preparação',audience:'Para quem quer o Finanças inteiro, sem escolher.',
  features:['Tudo do Plus','Todos os outros recursos do Finanças, como projeção anual, investimentos e patrimônio'],
  limits:''}
];
const QUESTIONS=[
 {id:'saldo',q:'Quanto vai sobrar este mês?',a:'Renda, contas, parcelas e reservas entram na mesma conta. O saldo projetado aparece antes de o mês acabar.',img:'saldo.webp',w:1200,h:708,alt:'Cartão de saldo projetado com entradas, despesas e reservas do mês'},
 {id:'vence',q:'O que vence esta semana?',a:'O calendário mostra contas, assinaturas e recebimentos no dia certo. O que já foi pago aparece riscado.',img:'calendario.webp',w:1100,h:697,alt:'Calendário financeiro com contas e recebimentos marcados nos dias'},
 {id:'divida',q:'Quanto falta para eu quitar?',a:'Cada dívida com saldo, histórico e parcelas. Você vê o que já pagou e escolhe o que atacar primeiro.',img:'dividas.webp',w:1100,h:719,alt:'Resumo das dívidas com saldo devedor, total pago e divisão por tipo'},
 {id:'plano',q:'Dá para fazer aquela viagem?',a:'Divida o plano em itens, compare com o valor que você definiu e acompanhe cada aporte até chegar lá.',img:'plano.webp',w:1000,h:499,alt:'Itens do plano de viagem com valores e quanto falta distribuir'}
];
const FEATURES=[
 ['Renda do seu jeito','Salário, diárias, comissões ou trabalhos avulsos: cadastre quantas fontes tiver.'],
 ['Contas e parcelas','Fixas, variáveis e parceladas, com vencimento e situação de pagamento.'],
 ['Cartões de crédito','Limite, compras e faturas em aberto entram no mês em que vencem.'],
 ['Assinaturas','Configure uma vez e elas aparecem em todos os meses.'],
 ['Quem me deve','Divida despesas e acompanhe o que cada pessoa já devolveu.'],
 ['Caixa','Saldos em conta, em dinheiro e em benefícios, com cada entrada e saída.'],
 ['Projeção anual','Veja como entradas, gastos e saldo caminham ao longo do ano.'],
 ['Investimentos','Compare cenários com as taxas de referência do Banco Central.'],
 ['Relatórios','Exporte em PDF, Excel ou CSV e importe extratos para conferir.']
];
const FAQ=[
 ['Preciso conectar minha conta do banco?','Não. O Finanças não acessa seu banco e nunca pede senha bancária. Você registra as informações ou importa um extrato em CSV ou OFX e confere tudo antes de salvar.'],
 ['Quanto custa?','Hoje, nada. Enquanto o Plus e o Max não são lançados, quem cria uma conta usa sem pagar os recursos que já estão prontos. O preço dos planos será anunciado nesta página antes de qualquer cobrança.'],
 ['Funciona no celular?','Sim. Abra pelo navegador do celular ou do computador. Você também pode adicionar o Finanças à tela de início e abrir como um aplicativo.'],
 ['Posso levar meus dados embora?','Pode. Exporte um backup completo ou relatórios em PDF, Excel e CSV quando quiser.'],
 ['Como excluo minha conta?','Em Segurança e acesso, dentro do seu perfil. Você confirma com a senha, e o acesso e os registros são apagados do aplicativo.']
];
const check='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
const signup=(label='Criar minha conta',cls='lp-button')=>'<button type="button" class="'+cls+'" data-auth-mode="signup">'+label+'</button>';
const link=(id,label,cls='')=>'<a href="#'+id+'" data-auth-anchor="'+id+'"'+(cls?' class="'+cls+'"':'')+'>'+label+'</a>';
const brand='<a class="lp-brand" href="./" data-auth-home aria-label="Finanças, início"><span class="brand-symbol" aria-hidden="true">f.</span><strong>Finanças</strong></a>';
const plan=p=>'<article class="lp-plan'+(p.available?' is-available':'')+'"><header><h3>'+p.name+'</h3><span class="lp-status">'+p.status+'</span></header><p class="lp-price">'+p.price+(p.available?'<small>sem cartão cadastrado</small>':'<small>preço a anunciar</small>')+'</p><p class="lp-audience">'+p.audience+'</p>'+
 '<ul>'+p.features.map(f=>'<li>'+check+f+'</li>').join('')+'</ul>'+(p.limits?'<p class="lp-limits">'+p.limits+'</p>':'')+(p.available?signup('Começar no Gratuito'):'')+'</article>';

window.FinancasLanding={html:
 '<header class="lp-nav"><div class="lp-wrap">'+brand+'<nav class="lp-links" aria-label="Seções da página">'+link('recursos','Recursos')+link('como-funciona','Como funciona')+link('planos','Planos')+link('seguranca','Segurança')+link('duvidas','Dúvidas')+'</nav><div class="lp-nav-actions"><button type="button" class="lp-text-button" data-auth-mode="login">Entrar</button>'+signup('Criar conta','lp-button is-small')+'</div></div></header>'+
 '<main class="auth-landing lp" id="auth-landing">'+
 '<section class="lp-hero"><div class="lp-wrap"><div class="lp-hero-copy"><h1>Saiba para onde vai o seu dinheiro <em>antes que ele vá.</em></h1><p>O Finanças reúne renda, contas, cartões, dívidas e metas em um só lugar. Você enxerga o mês inteiro, sabe o que falta pagar e decide com calma.</p><div class="lp-actions">'+signup()+link('recursos','Ver como funciona','lp-button is-ghost')+'</div><p class="lp-fine">Gratuito. Não pede cartão nem senha do banco.</p></div>'+
 '<figure class="lp-product"><img class="lp-shot-desktop" src="assets/site/painel.webp" width="1600" height="1025" alt="Visão geral do Finanças no computador, com saldo projetado, resumo financeiro e planos" fetchpriority="high"><img class="lp-shot-mobile" src="assets/site/celular.webp" width="640" height="1313" alt="Visão geral do Finanças no celular"><figcaption>Telas do aplicativo com dados fictícios.</figcaption></figure></div></section>'+
 '<section class="lp-section" id="recursos" aria-labelledby="lp-recursos"><div class="lp-wrap"><h2 id="lp-recursos">As perguntas que tiram o sono, <em>respondidas em uma tela.</em></h2><div class="lp-questions">'+QUESTIONS.map(x=>'<article class="lp-question is-'+x.id+'"><h3>'+x.q+'</h3><p>'+x.a+'</p><img src="assets/site/'+x.img+'" width="'+x.w+'" height="'+x.h+'" alt="'+x.alt+'" loading="lazy"></article>').join('')+'</div>'+
 '<h3 class="lp-subtitle">E tudo o que faz parte da rotina</h3><dl class="lp-features">'+FEATURES.map(([t,d])=>'<div><dt>'+t+'</dt><dd>'+d+'</dd></div>').join('')+'</dl></div></section>'+
 '<section class="lp-section lp-how" id="como-funciona" aria-labelledby="lp-como"><div class="lp-wrap"><h2 id="lp-como">Comece pelo que você já sabe.</h2><ol><li><h3>Diga de onde vem o dinheiro</h3><p>Cadastre suas fontes de renda. Elas preenchem o mês atual e os próximos.</p></li><li><h3>Lance o que já está comprometido</h3><p>Contas fixas, parcelas, assinaturas e dívidas. Quase tudo só precisa ser informado uma vez.</p></li><li><h3>Acompanhe e ajuste</h3><p>Marque o que foi pago, veja o que sobra e decida quanto vai para seus planos.</p></li></ol></div></section>'+
 '<section class="lp-section" id="planos" aria-labelledby="lp-planos"><div class="lp-wrap"><div class="lp-heading"><h2 id="lp-planos">Comece de graça. <em>Cresça quando fizer sentido.</em></h2><p>Plus e Max ainda não podem ser contratados. Até o lançamento, sua conta usa sem pagar os recursos que já estão prontos.</p></div><div class="lp-plans">'+PLANS.map(plan).join('')+'</div></div></section>'+
 '<section class="lp-section" id="seguranca" aria-labelledby="lp-seguranca"><div class="lp-wrap lp-security"><h2 id="lp-seguranca">Seu dinheiro é assunto seu. <em>Seus dados também.</em></h2><ul><li><h3>Só você vê seus registros</h3><p>O banco de dados separa cada conta. Nem o painel administrativo mostra suas informações financeiras.</p></li><li><h3>Sem acesso ao seu banco</h3><p>O Finanças não movimenta dinheiro e não pede senha bancária.</p></li><li><h3>Valores ocultos na tela</h3><p>O aplicativo abre com os números escondidos. Você decide quando mostrar.</p></li><li><h3>Você entra e sai quando quiser</h3><p>Exporte tudo ou exclua sua conta sem precisar pedir a ninguém. <a href="privacidade.html">Veja como tratamos seus dados</a>.</p></li></ul></div></section>'+
 '<section class="lp-section" id="duvidas" aria-labelledby="lp-duvidas"><div class="lp-wrap lp-faq"><h2 id="lp-duvidas">Dúvidas comuns</h2><div>'+FAQ.map(([q,a])=>'<details><summary>'+q+'</summary><p>'+a+'</p></details>').join('')+'<p class="lp-contact">Ficou outra dúvida? Escreva para <a href="mailto:'+CONTACT+'">'+CONTACT+'</a>.</p></div></div></section>'+
 '<section class="lp-final"><div class="lp-wrap"><h2>O próximo mês pode começar organizado.</h2><div class="lp-actions">'+signup('Criar minha conta','lp-button is-dark')+'<button type="button" class="lp-text-button is-dark" data-auth-mode="login">Já tenho conta</button></div></div></section>'+
 '<footer class="lp-footer"><div class="lp-wrap">'+brand+'<nav aria-label="Rodapé">'+link('recursos','Recursos')+link('planos','Planos')+link('seguranca','Segurança')+link('duvidas','Dúvidas')+'<a href="privacidade.html">Privacidade</a><a href="mailto:'+CONTACT+'">Contato</a></nav><small>© '+new Date().getFullYear()+' Finanças</small></div></footer></main>'};
})();
