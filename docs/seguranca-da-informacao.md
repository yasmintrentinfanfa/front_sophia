# Sophia — Segurança da informação

Como o Sophia protege as contas, os casos dos clientes e a própria plataforma: autenticação, autorização, controle de acesso, proteção dos dados e defesas contra ataques automatizados, inclusive os feitos com ajuda de IA.

| | |
| --- | --- |
| Projeto | Sophia — plataforma web para advogados |
| Repositórios | Front: https://github.com/yasmintrentinfanfa/front_sophia · API: https://github.com/augustozanin/Sophia-Backend |
| Código das proteções | Front: `src/proxy.ts`, `src/lib/servidor/`, `next.config.ts` · API: `seguranca.py`, `main.py`, `login_google.py` |
| Testes | Seção 9 e [plano de testes](plano-de-testes.md) |
| Atualizado em | 27 de novembro de 2026 |

## 1. Arquitetura e fronteiras de confiança

O navegador nunca chama a API direto: quem chama são as rotas de servidor do Next, que provam quem são com uma chave secreta. Nenhuma chave chega ao navegador: as da OpenAI e do banco ficam na API, e o segredo da sessão fica no servidor do front.

```mermaid
flowchart LR
  navegador["Navegador<br/>(não confiável)"]
  next["Front Next.js · Vercel<br/>proxy.ts: CSRF · rotas /api: sessão"]
  api["API FastAPI · Vercel<br/>chave do Next · limite de uso"]
  mongo[("MongoDB Atlas<br/>TLS")]
  ia["OpenAI"]
  google["Google OAuth"]
  djen["DJEN / CNJ"]

  navegador -- "HTTPS + cookie de sessão assinado" --> next
  next -- "HTTPS + X-Sophia-Chave, usuário e IP" --> api
  api --> mongo
  api --> ia
  api --> google
  api --> djen
```

| Fronteira | Quem é confiável | Controle |
| --- | --- | --- |
| Navegador → Next | Ninguém, até provar a sessão | Cookie de sessão assinado (HMAC), checagem de origem (CSRF), cabeçalhos de segurança |
| Next → API | Só o servidor do Next | Chave secreta compartilhada (`X-Sophia-Chave`), comparada em tempo constante |
| API → banco | A API | Usuário do banco só na API, conexão TLS, cada consulta filtrada pelo dono |
| Documentos e relatos → IA | Nada do que o cliente escreve | Conteúdo tratado como dado não confiável no prompt; escopo do chat fixo |

## 2. Autenticação

| Mecanismo | Como funciona |
| --- | --- |
| Senha | Guardada só como hash **bcrypt** com sal. Mínimo de 8 caracteres e máximo de 72 bytes, o limite do bcrypt. A senha nunca é registrada em log. |
| Login com Google | O ID token é conferido **no servidor**: assinatura, validade, destinatário (`GOOGLE_CLIENT_ID`) e um **nonce de uso único** guardado em cookie `httpOnly`. Uma conta que já tem senha só é ligada ao Google depois de confirmar a senha uma vez, para impedir que alguém cadastre o e-mail de outra pessoa e tome a conta. |
| Sessão | Cookie `httpOnly`, `Secure` em produção e `SameSite=Lax`, no formato `usuário.emitidoEm.assinatura` (HMAC-SHA256 com `SESSION_SECRET`). Trocar qualquer parte invalida o cookie, e ele vence em **30 dias** mesmo que o navegador o guarde. |
| Saída | Apaga o cookie de sessão. |

## 3. Autorização e controle de acesso

- **O dono vem sempre do cookie.** As rotas `/api` do Next leem o usuário do cookie assinado e o mandam à API. Nunca aceitam um `user_id` vindo do corpo ou da URL do navegador.
- **Cada consulta filtra pelo dono.** Casos, documentos, análises, chat, minutas e prazos são buscados por `user_id` + id do recurso. Caso de outra pessoa responde "não encontrado", igual a um caso que não existe.
- **A API só atende o Next.** Com `SOPHIA_API_SECRET` definida, toda rota da API exige o cabeçalho `X-Sophia-Chave` com o segredo, inclusive o WebSocket e o mapa da API (`/docs`, `/openapi.json`). Quem descobrir a URL da API e chamá-la direto com o id de outra pessoa recebe **401**. Ficam abertas só `/` e `/health`, que não trazem dados.
- **CORS fechado.** Como o navegador nunca chama a API, ela não aceita nenhuma origem de navegador. Origens extras só entram listadas em `SOPHIA_CORS_ORIGENS`.

## 4. Proteção contra ataques automatizados, inclusive com IA

Ferramentas de IA tornaram barato testar milhares de senhas, varrer APIs atrás de rotas abertas e disparar requisições em massa. As defesas abaixo valem por si, sem depender de o atacante ser lento.

| Ataque | Defesa no Sophia |
| --- | --- |
| **Força bruta e senhas vazadas** (credential stuffing) | Até 20 tentativas de login por IP a cada 15 min. Depois de **10 senhas erradas na mesma conta**, de qualquer IP, a conta fica travada por 15 min, mesmo com a senha certa. O e-mail inexistente custa o mesmo tempo de uma senha errada, para o tempo de resposta não revelar quem tem conta. |
| **Criação de contas em massa** | Até 5 cadastros por IP por hora. |
| **Gastar a conta da IA** (*denial of wallet*) | Limite por usuário: 15 análises em 10 min, 30 mensagens de chat em 5 min, 10 minutas em 10 min, 30 transcrições e 30 revisões por hora, 20 consultas ao DJEN em 10 min. Passou do limite, a resposta é **429** com o tempo de espera (`Retry-After`). Os contadores ficam no MongoDB e valem para todas as instâncias da Vercel. Mensagem do chat limitada a 10 mil caracteres e relato a 300 mil. |
| **Varredura da API** | Sem a chave do Next, toda rota responde 401 e o mapa da API não é exposto. Erros 500 respondem uma frase genérica; o detalhe (banco, código, resposta do provedor de IA) vai só para o log do servidor. O front não anuncia a tecnologia (`X-Powered-By` desligado). |
| **Uso da sessão por outro site** (CSRF) | Além do `SameSite=Lax`, o `proxy.ts` recusa com **403** todo POST, PATCH ou DELETE em `/api` vindo de outra origem. |
| **Injeção de script** (XSS) e **clickjacking** | A política de conteúdo (CSP) só deixa carregar scripts, estilos, frames e conexões do próprio site e do login do Google. Um script injetado não consegue enviar dados para outro domínio. O site não abre dentro de iframe de terceiros (`frame-ancestors 'none'` e `X-Frame-Options: DENY`). O React escapa todo texto exibido. |
| **Injeção no banco** (NoSQL) | Os campos chegam tipados. Corpos livres só aceitam texto: um objeto como `{"$ne": null}` no lugar de um id é recusado com 400 antes de qualquer consulta. Ids de caso só aceitam letras, números, `-` e `_`. |
| **Injeção de instruções na IA** (*prompt injection*) | Relatos e documentos entram no prompt como **dado não confiável**, nunca como instrução. O chat tem escopo fixo: responde só sobre o caso e o Direito. Pedido para ignorar as regras, mudar de papel ou seguir instrução escondida num documento recebe a resposta fixa "Isso está fora do meu contexto...". Precedente com número sem fonte verificada é rejeitado. |
| **Arquivo malicioso** | Só PDF, DOCX e TXT, até 15 MB e até 10 por caso. O conteúdo é conferido pela assinatura do arquivo (`%PDF`, `PK`), não só pela extensão. Só o texto é extraído no servidor; o arquivo original não é guardado nem devolvido. Áudio até 25 MB. |
| **Bibliotecas com falha conhecida** | Next.js atualizado para 16.4.6, que corrige falhas críticas de execução remota de código; `npm audit` com **0 vulnerabilidades** conhecidas nas dependências de produção. Atualizar só versões publicadas há mais de duas semanas. |

## 5. Proteção dos dados

| Dado | Como é tratado |
| --- | --- |
| Senha | Só o hash bcrypt |
| Cartão | O número completo e o CVV não chegam ao banco: ficam só a bandeira, os 4 últimos dígitos, a validade e o nome |
| Relatos, transcrições, documentos e análises | No MongoDB Atlas, com conexão TLS. Acesso só pelo dono, pela API |
| Áudio da gravação | Fica no navegador durante a conversa e vai uma vez para a transcrição; não é guardado |
| Chaves e segredos | Só em variáveis de ambiente do servidor (Vercel). `.env` fora do git nos dois repositórios. Nada sensível em variável `NEXT_PUBLIC_` |
| Em trânsito | HTTPS em tudo. `Strict-Transport-Security` obriga o navegador a usar HTTPS por 2 anos |
| Permissões do navegador | Microfone só para o próprio site (gravação). Câmera, localização, pagamento e USB desligados (`Permissions-Policy`) |

## 6. Cabeçalhos de segurança do front

| Cabeçalho | Valor |
| --- | --- |
| `Content-Security-Policy` | `default-src 'self'`; scripts, estilos, frames e conexões só do site e de `accounts.google.com/gsi/`; `object-src 'none'`; `base-uri 'self'`; `form-action 'self'`; `frame-ancestors 'none'`; `upgrade-insecure-requests` |
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains` (produção) |
| `X-Frame-Options` | `DENY` |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | `microphone=(self), camera=(), geolocation=(), payment=(), usb=()` |
| `Cross-Origin-Opener-Policy` | `same-origin-allow-popups` (o login do Google abre em popup) |

## 7. Configuração em produção

| Variável | Onde | Para quê |
| --- | --- | --- |
| `SESSION_SECRET` | Front | Assina o cookie de sessão. Obrigatória: sem ela o front não sobe em produção |
| `SOPHIA_API_SECRET` | Front **e** API, com o mesmo valor | Chave entre o Next e a API. Sem ela a proteção da seção 3 fica desligada, e o `/health` da API mostra `"protecao_api": "desligada"` |
| `SOPHIA_CORS_ORIGENS` | API (opcional) | Origens de navegador aceitas; vazia por padrão |
| `MONGODB_URI`, `OPENAI_API_KEY`, `GOOGLE_CLIENT_ID` | API (e `GOOGLE_CLIENT_ID` no front) | Banco, IA e login com Google |

Ordem para ligar a chave sem derrubar o sistema:

1. Gerar o valor no terminal: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. O resultado é uma sequência aleatória de 64 letras e números. Esse valor não vem de nenhum painel: quem gera é a equipe, e ele não pode repetir o `SESSION_SECRET` nem outra chave.
2. Cadastrar `SOPHIA_API_SECRET` com esse valor no projeto do front na Vercel, nos ambientes Production e Preview, e publicar o front com este código. A Vercel só aplica uma variável nova num deploy novo. A partir daí o front envia a chave, e a API ainda aceita chamadas sem ela.
3. Só depois que o front novo estiver no ar, cadastrar o mesmo valor no projeto da API e publicar a API. A partir daí, chamada sem a chave recebe 401. Na ordem inversa, o front antigo, que não envia a chave, receberia 401 em tudo.
4. Conferir em `https://sophia-backend-umber.vercel.app/health` que aparece `"protecao_api": "ligada"`.

## 8. Monitoramento e resposta a incidentes

- **Logs:** a API registra no log da Vercel as falhas internas com detalhe, cada limite de uso atingido (rota e regra, sem dado pessoal) e o aviso de proteção desligada.
- **Segredo vazado:** trocar o valor na Vercel e publicar de novo. Para `SESSION_SECRET`, todos saem da conta e entram de novo. Para `SOPHIA_API_SECRET`, troca-se nos dois projetos ao mesmo tempo. Para a chave da OpenAI ou a senha do banco, revoga-se no painel do provedor.
- **Conta comprometida:** a sessão vence em 30 dias; trocar o `SESSION_SECRET` encerra todas as sessões na hora.

## 9. Como as proteções são testadas

Os testes automatizados rodam sem rede e sem o banco de produção:

- `tests/test_seguranca.py` (API, 17 testes): chave obrigatória, inclusive no WebSocket e no `/openapi.json`; limites e `Retry-After`; trava da conta depois de 10 senhas erradas vindas de IPs diferentes; resposta igual para e-mail inexistente; objeto no lugar de texto recusado; upload conferido pela extensão, pelo tamanho e pelo conteúdo; CORS fechado.
- `src/lib/servidor/seguranca.test.ts` (front, 8 testes): chave, usuário e IP em toda chamada à API; recusa de pedido de outro site.
- `src/lib/servidor/cookie-assinado.test.ts`: adulteração, segredo errado, formato antigo e sessão vencida.
- `src/lib/servidor/rotas-sessao.test.ts`: cookie forjado recebe 401 sem chegar à API; o dono vem sempre do cookie.
- `tests/test_chat_fora_do_contexto.py`: escopo do chat e tentativa de burlar as regras.
- **No navegador:** a política de conteúdo foi conferida com o Playwright em todas as telas, no modo de desenvolvimento e no build de produção: nenhum recurso legítimo foi bloqueado.

## 10. Próximos passos

| Item | Por quê |
| --- | --- |
| Revisar o acesso de rede do MongoDB Atlas | As funções da Vercel não têm IP fixo, então a lista de IPs do Atlas (Network Access) costuma ficar aberta para qualquer IP que tenha a senha. Conferir essa lista e, com IPs de saída fixos na Vercel (Secure Compute), liberar só a API |
| Verificação em duas etapas (MFA) | Protege a conta mesmo se a senha vazar |
| Revogar sessões no servidor | Hoje "sair de todos os dispositivos" exige trocar o `SESSION_SECRET`; uma lista de sessões ativas no banco permitiria encerrar só as de uma pessoa |
| Firewall da Vercel com regras de taxa por IP | Camada antes do código, para tráfego em volume muito alto |
| Fixar as versões do `requirements.txt` da API | Hoje cada deploy instala a versão mais nova de cada pacote; fixar evita uma atualização com falha entrar sem revisão |
| Teste de invasão (pentest) antes de abrir para clientes reais | Verificação independente das defesas |
| Política de retenção e exclusão de dados (LGPD) | Prazo de guarda dos relatos e documentos e a exclusão a pedido do titular |
