# Relatório de verificação — Abastece+ 2.0

Data: 19/12/2026. Projeto testado em Node.js 24.24.0, Linux, com Chromium headless. A suíte PostgreSQL usa PGlite 0.6.3 (motor PostgreSQL em WebAssembly) + PostGIS 3.7. O teste de driver abre uma conexão TCP pelo protocolo PostgreSQL e usa a implementação `pg` do backend, incluindo migrations, parâmetros, rollback e execução idempotente. PGlite é somente uma dependência de desenvolvimento/teste, não o banco utilizado na instalação de produção.

## Resultado final

| Verificação | Resultado |
|---|---|
| npm test | **56 aprovados / 0 falhas / 0 ignorados** |
| npm run lint | **Aprovado**, sem erros |
| npm run build | **Aprovado** |
| npm run test:browser | **Aprovado** em Chromium (desktop 1280×840 e mobile 390×844), com APIs externas simuladas |
| Migração do SQLite real fornecido | **Aprovada** em banco PostgreSQL de teste: 5 tabelas migradas e contagens conferidas. Não incluí dados/credenciais privados no ZIP. |
| Conexão do driver pg por TCP e PostGIS | **Aprovada** usando servidor de testes PGlite Socket |
| OpenRouteService: cálculo de rota | **HTTP 200, retornou rota real** em chamada externa de verificação, usando a chave existente e endereços de teste. A primeira tentativa expirou, a segunda passou. |
| HeiGIT/Pelias: reverse geocode | **HTTP 200**, retornou uma localização real em chamada externa de verificação. |
| Overpass público | **Integração externa não confirmada em tempo real**: instância principal retornou 503; instância alternativa retornou HTTP 200 sem dados JSON válidos neste ambiente. A lógica de busca, tratamento de falha, cache e filtro PostGIS foram aprovados com respostas simuladas. |

## Cenários validados

- Criação de contas e senhas novas com comprimento mínimo, hash scrypt e recuperação, tokens de sessão protegidos, cookies, origem das requisições e revogação.
- Login, logout, troca de senha, recuperação de uso único e exclusão de conta; preferências, tanque, abastecimentos, exportação e importação.
- Catálogo local e dados de consumo, custo, autonomia, combustível remanescente e consumo real.
- Reports: validação, idempotência, privacidade entre contas e consulta pelo operador.
- Comunidade: publicação, atualização, paginação, corte temporal de 7 dias, ranking por município e combustível; preços antigos e de outras regiões excluídos.
- Histórico de viagens: custo, distância e duração calculados pelo servidor, ida/volta, atualização sem duplicação, isolamento, exclusão, exportação e cascata.
- Postos da rota: consulta Overpass construída utilizando a geometria, processamento de pontos/centros, exclusão de objetos não pertinentes, filtro geográfico de 2 km com PostGIS, ordenação ao longo da rota, cache, limite de volume, expiração, rejeição de acesso a rotas alheias e falha externa transparente.
- Migração SQLite → PostgreSQL: cópia protegida, hashes e registros conservados, sessões antigas descartadas, rejeição de destino não vazio; teste com SQLite fictício e cópia temporária do arquivo fornecido.
- Fluxo visual real no Chromium: cadastro, veículo manual, consumo, GPS municipal simulado, publicação, ranking, aplicação do preço ao planejador, rota, ida e volta, cálculo de custo, aviso de margem de segurança, pontos no mapa, salvar, recarregar, consultar e excluir viagem; validação sem overflow horizontal no viewport móvel.

## Limitações e pontos para validar no seu ambiente

- O Docker e um servidor PostgreSQL nativo não estão disponíveis no ambiente de execução desta entrega. O SQL foi executado pelo motor PostgreSQL/PostGIS e a conexão do driver `pg` via TCP foi validada, mas o comando `docker compose up -d db` e o backup com `pg_dump` não foram executados aqui. Siga o README para o teste de instalação no Windows.
- O E2E usa respostas determinísticas de ORS, Overpass, tiles e CombustívelAPI, não dados públicos ao vivo. As duas chamadas HeiGIT reais acima foram verificações externas separadas; não são uma avaliação de todas as rotas ou cotas.
- A pesquisa pública de postos depende da disponibilidade/cobertura de Overpass e OpenStreetMap. Não insere postos fictícios no aplicativo. Pode configurar `OVERPASS_URL` para uma instância confiável alternativa, por exemplo `https://overpass.private.coffee/api/interpreter`, de acordo com os termos da instância e sua política de privacidade.
- Os preços comunitários são contribuições, não preços oficiais; postos do OpenStreetMap não trazem preços atualizados. A distância lateral não é um desvio calculado pelas ruas. O diesel é registrado genericamente, não separa S10/S500.
- Não foi realizada auditoria independente, teste de invasão, teste de carga distribuída, deploy em produção, GPS físico ou validação HTTPS com certificado real. O README e o checklist de pré-lançamento detalham a configuração necessária.

## Painel administrativo (migração 003)
- `tests/admin.test.js`: atualização preservando reports existentes, credenciais de sessão, tentativa de autoelevação por cadastro, acesso 401/403, concessão/revogação local, métricas, filtros, edição, notas privadas, remoção de contribuições e CSRF.
- `tests/adminBrowserSmoke.mjs`: tela de acesso restrito, login autorizado, dashboard, detalhes e alteração de report, filtros, viewport mobile, remoção de contribuição e logout.
- `npm run test:admin:browser`: smoke test do painel com banco de teste e Chromium. Não utiliza nem modifica o banco Docker do operador.

## Recuperação de senha (migração 004)
- `tests/recovery.test.js`: preservação de contas e permissões; verificação de contatos, isolamento, HMAC, expiração, limite de tentativas, proteção contra reuso, respostas genéricas, reset com revogação de sessões e remoção de contatos.
- `tests/recoveryBrowserSmoke.mjs`: fluxo do usuário (cadastro, confirmação, recuperação por SMS e login), com provedores simulados.
- Execute `npm run test:recovery:browser` com Chromium instalado.

### Moderação de contas

`tests/moderation.test.js`: migração 005 preservando os dados, listagem e filtros, autorização, advertência, suspensão com expiração, bloqueio real no backend, banimento, recuperação de senha sem contornar restrição, desbanimento, proteção de administradores, confirmação de senha e nome de usuário na exclusão, cascatas e recibo operacional.

`npm run test:moderation:browser`: teste ponta a ponta do painel e da tela do usuário em desktop e mobile, com PostgreSQL incorporado de teste.
