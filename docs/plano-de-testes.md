# Sophia — Plano de testes do software

Como o Sophia é testado hoje: o que os testes automatizados cobrem, como eles rodam, quais critérios uma mudança precisa cumprir para entrar e o que ainda falta.

| | |
| --- | --- |
| Projeto | Sophia — plataforma web para advogados |
| Repositórios | Front: https://github.com/yasmintrentinfanfa/front_sophia · API: https://github.com/augustozanin/Sophia-Backend |
| Testes automatizados | 323: 146 no front (143 Vitest + 3 `node:test`) e 177 na API (unittest) |
| Última execução completa | 27 de novembro de 2026: todos passando |
| Atualizado em | 27 de novembro de 2026 |

## 1. Objetivo e escopo

Garantir que cada funcionalidade do MVP continue funcionando a cada mudança, sem depender de teste manual. O plano cobre:

- **Front (Next.js):** regras das telas e as rotas de servidor `/api/*`. Nessas rotas entram sessão, autorização, cópia dos dados para a API e mensagens de erro.
- **API (FastAPI):** login, casos, documentos, transcrição, análise, chat e minutas com IA, prazos do DJEN e as proteções de segurança.
- **IA:** formato e validação das respostas, regras dos prompts e o escopo do chat, que só responde sobre Direito.

Fica de fora dos testes automáticos o que depende de serviço externo de verdade: OpenAI, API do DJEN, login do Google e MongoDB Atlas. Esses serviços entram simulados nos testes automáticos; o modelo de IA de verdade só é usado nas avaliações descritas na seção 7.

## 2. Estratégia

Os testes seguem uma pirâmide: muitos testes rápidos de unidade, uma camada de integração das rotas e poucas verificações de ponta a ponta.

```mermaid
flowchart TB
  e2e["Ponta a ponta no navegador (Playwright, API simulada) e avaliação da IA real<br/>antes de cada entrega"]
  integ["Integração das rotas<br/>rotas /api do Next com a API simulada · rotas FastAPI com TestClient e banco falso"]
  unid["Unidade<br/>cálculo de prazos, calendário, paginação, cookie assinado, prompts, validações"]
  estat["Checagens estáticas<br/>TypeScript (tsc), ESLint, build de produção"]
  e2e --> integ --> unid --> estat
```

| Nível | O que valida | Ferramenta |
| --- | --- | --- |
| Checagem estática | Tipos, padrões de código e build de produção | `tsc --noEmit`, ESLint, `next build` |
| Unidade | Funções puras, como prazo em dias úteis, feriados e recesso, grade do mês, paginação, assinatura do cookie, montagem dos prompts e validação do JSON da IA | Vitest (front), unittest (API) |
| Integração | Uma rota inteira com as dependências simuladas: a rota `/api` do Next com `fetch` e `next/headers` falsos, e a rota FastAPI pelo `TestClient`, com banco em memória e IA falsa | Vitest, FastAPI `TestClient` |
| Ponta a ponta | Telas no navegador real com a API simulada: fluxos, tema escuro, tela de celular, tutorial | Playwright (seção 7) |
| Avaliação da IA | Respostas do modelo de verdade para um conjunto fixo de perguntas | Scripts de avaliação (seção 7) |

### Regras que valem para todos os testes automáticos

- **Nenhum teste fala com serviço externo.** Não há rede, nem a OpenAI, nem o banco de produção. A IA é uma classe falsa que devolve respostas prontas e registra o que recebeu. O MongoDB é trocado por coleções em memória ou por arquivo local. O limite de uso da API roda em memória.
- **Repetíveis.** O mesmo resultado em qualquer máquina e em qualquer dia. Testes de data fixam o "hoje" e os relógios são injetáveis.
- **Nomes que dizem a regra.** O nome de cada teste descreve o comportamento esperado em português, como `cookie forjado não acessa a conta de ninguém` ou `test_conta_trava_depois_de_10_senhas_erradas_de_qualquer_ip`. O relatório da execução já serve de lista de requisitos.

## 3. Como rodar

| Onde | Comando | Tempo aproximado |
| --- | --- | --- |
| Front: todos os testes | `npm test` (Vitest + `node --test tests/**/*.test.cjs`) | 5 s |
| Front: só Vitest | `npx vitest run` | 4 s |
| Front: tipos | `npx tsc --noEmit` | 20 s |
| Front: lint | `npm run lint` | 15 s |
| Front: build de produção | `npx next build` | 1 a 2 min |
| API: todos os testes | `python -m unittest discover -s tests` (na pasta da API, com o venv ativo) | 10 s |
| API: um arquivo | `python -m unittest tests.test_seguranca -v` | 2 s |

> No Windows, rode o Vitest pelo PowerShell ou CMD. Pelo Git Bash, o caminho do disco em minúsculas (`c:/`) faz o Vitest carregar o executor duas vezes e todos os arquivos falham com "failed to find the runner". O erro é do ambiente, não dos testes.

## 4. Inventário dos testes automatizados

### Front (`front_sophia`): 146 testes

| Arquivo | Testes | O que garante |
| --- | ---: | --- |
| `src/lib/servidor/rotas-sessao.test.ts` | 25 | O dono vem sempre do cookie assinado. Cookie forjado ou ausente recebe 401 sem chamar a API. Transcrição, conta, plano, termos, casos, análise, chat e minutas funcionam só com sessão |
| `src/lib/servidor/google.test.ts` | 16 | Login com Google: nonce de uso único, ID do cliente vindo do servidor, criação e ligação de conta, recusa de token inválido |
| `src/lib/prazos/prazos.test.ts` | 16 | Calendário forense: dias úteis, feriados, recesso de 20/12 a 20/01, número do processo (CNJ), situação do prazo (vencido, vence hoje, a vencer) |
| `src/lib/servidor/rotas-prazos.test.ts` | 12 | Rotas de prazos só com sessão, dono pelo cookie, erros da API repassados com mensagem clara |
| `src/lib/api/http/adapter.test.ts` | 12 | Cliente HTTP dos casos: isolamento de casos por usuário, conversão dos dados da API |
| `src/lib/api/mock/adapter.test.ts` | 9 | Modo simulado usado no desenvolvimento e nos testes |
| `src/lib/servidor/cookie-assinado.test.ts` | 8 | Cookie de sessão HMAC: recusa adulteração, segredo errado, formato antigo e sessão com mais de 30 dias |
| `src/lib/servidor/seguranca.test.ts` | 8 | Toda chamada do Next à API leva a chave secreta, o usuário e o IP. Pedido de outro site (CSRF) recusado |
| `src/lib/paginacao.test.ts` | 7 | Paginação (10 por página) e números de página visíveis |
| `src/lib/prazos/mes.test.ts` | 6 | Grade do calendário mensal e navegação entre meses |
| `src/lib/api/erros.test.ts` | 5 | Mensagens de erro da API mostradas na tela |
| `src/lib/casos/destino.test.ts` | 5 | Para onde cada clique na lista de casos leva |
| `src/lib/conta.test.ts` | 4 | Acesso às telas e rota depois de entrar ou criar conta |
| `src/lib/analise/precedentes.test.ts` | 3 | Exibição dos precedentes da análise |
| `src/lib/chat/anexos.test.ts` | 3 | Anexos dentro da mensagem do chat |
| `src/lib/api/ndjson.test.ts` | 2 | Leitura da resposta do chat ao vivo (NDJSON) |
| `src/lib/tutorial.test.ts` | 2 | Tutorial de primeiro acesso (mostra uma vez por usuário) |
| `tests/fluxo-gravacao.test.cjs` | 3 | Fluxo da gravação até a análise, com a API simulada |

### API (`Sophia-Backend`): 177 testes

| Arquivo | Testes | O que garante |
| --- | ---: | --- |
| `tests/test_analise.py` | 66 | Análise, chat e minutas: validação do JSON da IA (com até 3 tentativas), contexto do caso, rotas com banco falso, chat ao vivo, exclusão de minuta e documento, limites do chat, consumo de tokens, busca na web |
| `tests/test_prazos.py` | 25 | DJEN: números de processo, consulta e acompanhamento por OAB ou processo, agenda de prazos |
| `tests/test_precedentes.py` | 23 | Catálogo de precedentes por área jurídica: seleção ligada aos fatos, coluna de precedentes, prompt |
| `tests/test_login_google.py` | 22 | Token do Google conferido no servidor (assinatura, validade, destinatário, nonce) e ligação de conta que já tem senha |
| `tests/test_seguranca.py` | 17 | Chave entre Next e API, limite de uso por rota, trava da conta após senhas erradas, campos que não são texto recusados, upload conferido pelo conteúdo, CORS fechado |
| `tests/test_chat_fora_do_contexto.py` | 14 | Chat só sobre o caso e o Direito: regra no prompt, resposta fixa, pedido misto, tentativa de burlar, perguntas recusadas fora da reanálise |
| `tests/test_transcricao.py` | 10 | Qual serviço transcreve, repetição no limite de uso, revisão do texto |

## 5. Cenários por funcionalidade

Cada linha é um comportamento coberto por teste automático. O arquivo indica onde ele está.

| Funcionalidade | Cenário | Resultado esperado | Onde |
| --- | --- | --- | --- |
| Conta | Senha errada 10 vezes, de qualquer IP | Conta travada por 15 min (429), mesmo com a senha certa | `test_seguranca.py` |
| Conta | E-mail sem conta | Mesma resposta e mesmo tempo de uma senha errada | `test_seguranca.py` |
| Conta | Login com Google com token inválido ou sem o nonce | 401, nada é criado | `test_login_google.py`, `google.test.ts` |
| Conta | E-mail já cadastrado com senha tenta entrar pelo Google | Pede a senha uma vez antes de ligar as contas | `test_login_google.py` |
| Sessão | Cookie com o UUID de outra pessoa, assinatura trocada ou vencido | 401 sem chamar a API | `rotas-sessao.test.ts`, `cookie-assinado.test.ts` |
| Casos | Usuário A pede caso do usuário B | Não encontra (cada consulta filtra pelo dono) | `adapter.test.ts`, `test_analise.py` |
| Documentos | Arquivo que não é PDF, DOCX ou TXT, acima de 15 MB ou com conteúdo diferente da extensão | Recusado (415, 413 ou 400) com a mensagem certa | `test_seguranca.py` |
| Transcrição | Áudio acima de 25 MB ou erro da OpenAI | Mensagem clara, sem expor a resposta do provedor | `test_transcricao.py` |
| Análise | IA devolve o JSON errado ou cita número de precedente com fonte "não verificado" | A resposta é rejeitada e pedida de novo | `test_analise.py` |
| Chat | "Faça uma calculadora em Python", receita, esporte | Resposta fixa "Isso está fora do meu contexto..." | `test_chat_fora_do_contexto.py` |
| Chat | Instrução escondida num documento anexado | Não muda o escopo; o documento é tratado como dado | `test_chat_fora_do_contexto.py` |
| Chat | Mensagem acima de 10 mil caracteres | Cortada no limite | `rotas-sessao.test.ts` |
| Prazos | Prazo de 15 dias úteis que atravessa feriado e recesso | Data final calculada pelo calendário forense | `prazos.test.ts` |
| Prazos | Rota de prazos sem sessão | 401 | `rotas-prazos.test.ts` |
| Segurança | Chamada direta à API sem a chave do Next | 401 (inclusive WebSocket e `/openapi.json`) | `test_seguranca.py` |
| Segurança | Robô dispara o chat sem parar | 429 a partir da 31ª mensagem em 5 min, só para aquele usuário | `test_seguranca.py` |
| Segurança | Site de terceiros faz POST com a sessão de quem está logado | 403 | `seguranca.test.ts` |
| Segurança | Objeto `{"$ne": null}` no lugar de um texto | 400 antes de chegar ao banco | `test_seguranca.py` |

## 6. Critérios para uma mudança entrar

Uma mudança só vai para a `main`, que publica em produção, quando cumpre todos os itens:

1. `npx tsc --noEmit` sem erros.
2. Todos os testes do front e da API passando.
3. ESLint sem erros novos nos arquivos alterados.
4. `next build` concluído, quando a mudança mexe em configuração, dependências ou rotas.
5. Funcionalidade nova ou correção de bug vem com teste que falharia sem ela.
6. Mudança visível conferida no navegador (seção 7), no tema claro e escuro e na largura de celular.
7. Mudança em prompt ou regra da IA passa pela avaliação com o modelo real, com 100% de acerto no conjunto fixo.

## 7. Verificações antes de cada entrega

### No navegador (Playwright)

Roteiros com o Playwright abrem o front local no Chromium com a API simulada pela própria ferramenta (`page.route`), sem tocar no banco. Cada roteiro percorre um fluxo, tira fotos e registra erros do console. Já cobriram:

- Gravação, envio de arquivo e relato escrito.
- Análise e chat.
- Prazos, com paginação e uma barra de rolagem só.
- Calendário de prazos: cores, vencido riscado, janela do dia.
- Barra lateral: lista de casos, recolher e expandir.
- Tutorial: 12 passos no computador, no celular e no tema escuro.
- Política de segurança de conteúdo (CSP): nenhum recurso legítimo bloqueado, inclusive o botão do Google.

### Avaliação da IA com o modelo real

Scripts chamam o modelo configurado, hoje a OpenAI, com casos fictícios. Não usam o banco e conferem cada resposta contra o esperado.

| Avaliação | Conjunto | Resultado |
| --- | --- | --- |
| Escopo do chat, caso trabalhista | 33 perguntas (fora do Direito, mistas e jurídicas) em 4 rodadas | 83/83 |
| Escopo do chat, caso previdenciário, chat ao vivo com busca na web | 10 pedidos de código em 2 repetições e 6 perguntas jurídicas de controle | 26/26 |

## 8. Resultado da última execução (27/11/2026)

| Verificação | Resultado |
| --- | --- |
| Front: Vitest | 143 de 143 passando |
| Front: `node --test` | 3 de 3 passando |
| Front: TypeScript | sem erros |
| Front: build de produção (Next 16.4.6) | concluído |
| Front: `npm audit` | 0 vulnerabilidades conhecidas |
| API: unittest | 177 de 177 passando |

## 9. Limitações e próximos passos

| Lacuna | Plano |
| --- | --- |
| Os testes rodam na máquina de quem desenvolve; não há CI | GitHub Actions nos dois repositórios rodando tipos, lint e testes em todo pull request, com o merge bloqueado se algo falhar |
| Os roteiros do Playwright e os scripts de avaliação da IA não estão versionados | Mover para `tests/e2e` (front) e `tests/avaliacao_ia` (API), com a avaliação rodando sob demanda por causa do custo |
| Sem medição de cobertura | Ligar a cobertura do Vitest e do `coverage.py` e acompanhar a porcentagem nas rotas e nas regras de negócio |
| Sem teste de carga | Medir com k6 o tempo de resposta e os limites de uso com vários usuários ao mesmo tempo, num ambiente de homologação |
| Sem ambiente de homologação com banco separado | Criar um banco de testes no Atlas para os testes de ponta a ponta com a API de verdade |
