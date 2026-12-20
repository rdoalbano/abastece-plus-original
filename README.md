# Abastece+ 2.0 — Automotive Premium

Aplicação full stack de controle de combustível, autonomia, abastecimentos, planejamento de viagens e preços comunitários. React 19 + Vite, Express 5, PostgreSQL e extensão PostGIS. Esta versão evolui o ZIP 1.3 fornecido, sem reconstruir a interface do zero.

## 1. Instalação (Windows / VS Code)

**Pré-requisitos:** Node.js 24.x e Docker Desktop com Docker Compose. O Docker é recomendado para instalar PostgreSQL + PostGIS sem configurar manualmente o servidor de banco. Também é possível usar PostgreSQL 17 com PostGIS 3.5+ instalado de outra forma.

Extraia em uma pasta **nova** e abra-a no VS Code, na raiz que contém `package.json`. No PowerShell:

```powershell
npm ci
Copy-Item .env.example .env
```

**Edite o novo arquivo `.env` antes de iniciar o banco.** Gere duas senhas hexadecimais aleatórias (execute o comando duas vezes):

```powershell
node -e "console.log(require('node:crypto').randomBytes(24).toString('hex'))"
```

- `POSTGRES_PASSWORD`: senha administrativa do banco local (primeira senha).
- `ABASTECE_DB_PASSWORD`: senha do usuário restrito `abastece` (segunda senha).
- `DATABASE_URL=postgresql://abastece:SEGUNDA_SENHA@127.0.0.1:5432/abastece`: coloque a **mesma segunda senha** na URL, sem espaços.
- `ORS_API_KEY`: copie a sua chave de OpenRouteService do `.env` anterior. Não substitua o novo `.env` inteiro pelo antigo.
- O Overpass para postos não exige chave. `OVERPASS_URL` é a URL de uma instância confiável, configurada pelo operador.

Inicie o banco:

```powershell
docker compose up -d db
docker compose ps
npm run db:migrate
```

Espere o serviço ficar saudável antes da migração. O Compose mantém os dados em um volume persistente e publica o PostgreSQL apenas em 127.0.0.1:5432. O script de inicialização habilita PostGIS e cria o usuário da aplicação sem privilégios de superusuário. Se a porta 5432 já estiver em uso, altere a porta publicada no compose e na DATABASE_URL. **Não execute `docker compose down -v`**, pois isso apaga o volume com todos os dados. As senhas do Compose só são aplicadas na criação inicial do volume; se precisar alterá-las depois, use os comandos de alteração de senha do PostgreSQL, não remova o volume.

### Se você já usa a versão 1.3

1. Desligue o servidor antigo; faça uma cópia de segurança da pasta antiga `data/`, incluindo o SQLite e eventuais arquivos WAL/SHM.
2. Copie o diretório `data/` antigo para a raiz da pasta nova. Não publique nem inclua esse diretório no Git. Use o DB PostgreSQL **vazio**, sem criar contas primeiro.
3. Execute:

```powershell
npm run migrate:sqlite -- data/abastece.sqlite
```

A migração lê uma fotografia consistente do SQLite, preserva contas, hashes, preferências, abastecimentos, os preços dos postos e os reports, confere as contagens e desfaz a transação em caso de falha. Não copia sessões antigas (entre novamente). Não altera o SQLite original nem sobrescreve dados no destino. Se o arquivo antigo ficava em outro caminho, passe-o como argumento. As contas antigas com senha inferior a 12 caracteres continuam válidas para login; troque a senha na área Minha conta.

### Executar o projeto

Abra dois terminais do VS Code na raiz:

```powershell
npm run server
```

```powershell
npm run dev
```

Abra a URL do Vite (geralmente http://localhost:5173). Mantenha o Express na porta 3001 para o proxy. O servidor executa as migrations pendentes automaticamente. Para utilizar localmente apenas um servidor:

```powershell
npm run build
npm start
```

Abra http://127.0.0.1:3001.

### PostgreSQL próprio, sem Docker

Crie um banco dedicado `abastece` e um usuário de aplicação sem privilégios administrativos. Como administrador, instale/habilite `CREATE EXTENSION IF NOT EXISTS postgis;` no banco e conceda ao usuário aplicação acesso ao banco e `USAGE, CREATE` no schema de destino (`public` por padrão). Configure a URL de conexão no `.env` e rode `npm run db:migrate`. Em servidor remoto, utilize TLS com certificado verificado, rede privada/firewall e credenciais distintas; nunca use o superusuário PostgreSQL na aplicação.

## 2. O que mudou na versão 2.0

- **PostgreSQL:** persistência de todos os recursos da versão 1.3, concorrência com transações, integridade referencial, migrations numeradas e pool de conexões. SQLite fica apenas como código de migração/teste.
- **Histórico de viagens:** na tela Planejar viagem, calcule a rota, selecione ida/volta e clique em **Salvar no histórico**. A aba Histórico de viagens lista distância, tempo, veículo, litros, preço e custo estimado. O servidor calcula os valores usando uma rota obtida do ORS. Salvar novamente a mesma rota atualiza o registro sem duplicar. Exporte na área Minha conta ou exclua individualmente. É um histórico de planejamento, não de gastos efetivamente pagos.
- **Ranking de postos:** aba Postos, ranking dos 20 menores preços recentes (gasolina comum ou diesel genérico, em listas separadas) no município escolhido. Use GPS para detectar a cidade quando o serviço de geocodificação estiver disponível, ou selecione UF e município manualmente. A região escolhida é salva nas preferências. O preço mais recente do mesmo nome + referência prevalece; publicações sem referência podem representar estabelecimentos distintos e não são agrupadas automaticamente. Os preços são relatos comunitários de até 7 dias, não verificados com o estabelecimento. Sem relatos recentes, a tela fica vazia, sem inventar preços.
- **Aplicar preço à viagem:** com um veículo compatível com o combustível escolhido, o botão de um posto preenche o preço manual usado no cálculo e abre o planejador; funciona mesmo sem rota previamente criada. Não aplica gasolina a um veículo diesel, nem diesel a um veículo flex. Diesel é genérico; confirme a especificação S10/S500 no posto.
- **Postos na rota:** depois de calcular o trajeto, clique em **Buscar postos na rota**. O backend consulta o OpenStreetMap através de Overpass para obter pontos, e o PostGIS filtra por distância geográfica real de até 2 km da linha original. Os pontos são exibidos no mapa e numa lista ordenada aproximadamente pelo km do percurso. Distância lateral é em linha reta, não distância dirigindo/desvio. O serviço não fornece preços atuais; não associamos automaticamente nomes de postos aos preços comunitários sem identificação confiável. Way/relation usa o centro informado pelo OSM; pode haver duplicidade cadastral no OSM. Rotas muito extensas/consultas com muitos resultados podem exigir divisão em trechos; resultados limitados são sinalizados. Não substitui confirmação de funcionamento/acesso.
- **Cadastro e login:** preservados e reforçados com senhas novas de 12 a 128 caracteres, hash scrypt com salt, tokens de sessão aleatórios armazenados apenas como hash, cookies HttpOnly e SameSite=Strict, Secure sob HTTPS, revogação em alteração de senha/recuperação, código de recuperação de uso único, limites de tentativas, limite de sessões, proteção contra requisições de origem externa, consultas parametrizadas. Sem exigência de CPF, e-mail ou telefone; o cadastro de um contato confirmado para recuperação é recomendado. Consulte RECUPERACAO-DE-SENHA.md.
- **Reports:** preservados no canto inferior esquerdo em mobile, privados do autor e operador. Consulte no terminal com `npm run reports` ou `npm run --silent reports -- --json`.
- **Preservado:** catálogo local PBEV, seleção/cadastro manual, preços médios estaduais, calculadora, medidor do tanque, histórico de abastecimentos, consumo real, GPS/mapa, aviso de margem de segurança abaixo da estimativa do custo principal e identidade Automotive Premium.

## 3. Banco de dados e privacidade

```text
React (navegador) → Express (API, sessão e validação) → PostgreSQL + PostGIS
                                 ↘ ORS / Pelias / Overpass
```

Tabelas principais:

| Tabela | Dados |
|---|---|
| users | usuário, hash de senha e recuperação |
| sessions | hash do token, vínculo, expiração |
| user_preferences | veículo, preços, tanque, região, revisão |
| fuel_records | abastecimentos por usuário |
| station_price_reports | contribuições públicas por município, identidade privada |
| feedback_reports | bugs/sugestões privados |
| route_drafts | última rota temporária por conta (geometria PostGIS, expiração 1 h) |
| route_station_searches | cache temporário de postos por rota, até 30 min de validade |
| trips | planejamento salvo, isolado por conta (sem geometria) |
| schema_migrations | versão das migrations |

Carregar novamente uma rota substitui o rascunho anterior. O rascunho expira logicamente depois de uma hora; é excluído por limpeza periódica de 15 minutos enquanto o servidor estiver rodando (ou na próxima consulta de rota). A busca de postos é opcional e transmite um trajeto simplificado ao serviço Overpass. GPS e endereços são enviados ao provedor de geocodificação/rota. Não são registradas credenciais ou localização nos logs de erros. Viagens só entram no histórico quando o usuário salva explicitamente. A exclusão da conta remove os seus dados no banco ativo por cascata. As publicações comunitárias não expõem o nome de usuário.

### Backup e restauração

Instale o `pg_dump` de versão compatível (client tools PostgreSQL), configure DATABASE_URL e faça:

```powershell
npm run backup
```

O comando gera arquivo privado em `backups/`. Também é possível gerar backup pelo container com o pg_dump dele (em PowerShell, escreva o arquivo **dentro** do container para não corromper saída binária):

```powershell
docker compose exec db pg_dump -U postgres -d abastece -Fc --no-owner --no-acl -f /tmp/abastece.dump
docker compose cp db:/tmp/abastece.dump ./abastece.dump
docker compose exec db rm /tmp/abastece.dump
```

Guarde o backup em local privado e cifrado. Restaure somente em banco separado/vazio preparado com PostGIS e com permissões apropriadas, usando `pg_restore --no-owner --no-acl`; valide antes de trocar a DATABASE_URL. Não execute restauração sobre o banco em uso. O comando `npm run reports` consulta o PostgreSQL ativo.

## 4. API (resumo)

Todos os endpoints privados são protegidos por sessão. O ID de usuário não é aceito do cliente.

| Método | Endpoint | Uso |
|---|---|---|
| GET | /api/health | saúde / versão |
| GET/POST | /api/auth/session, /api/auth/register, /api/auth/login | sessão, cadastro, login (session é GET) |
| POST | /api/auth/recover, /api/auth/logout | recuperação, logout |
| POST/DELETE | /api/auth/change-password, /api/auth/recovery-code, /api/auth/account | gestão de acesso (account é DELETE) |
| GET/PUT | /api/data, /api/preferences | dados e preferências |
| POST/DELETE | /api/fuel-records, /api/fuel-records/:id | abastecimentos |
| GET/POST | /api/data/export, /api/data/import | exportação/importação legada |
| GET/POST/DELETE | /api/community/prices, /api/community/prices/:id | publicações comunitárias |
| GET | /api/community/ranking?municipalityId=... | ranking municipal |
| GET/POST/DELETE | /api/reports, /api/reports/:id | feedback privado |
| GET | /api/geocode, /api/reverse-geocode | serviços de endereços |
| POST | /api/route | calcula rota e retorna routeId vinculado à conta |
| POST | /api/route/:id/stations | busca postos no corredor do trajeto |
| GET/POST | /api/trips | lista paginada / salva rota no histórico |
| DELETE | /api/trips/:id | exclui viagem própria |
| GET/POST | /api/catalog/... | catálogo local |

Mutações exigem `X-Abastece-Request: 1` e JSON, e rejeitam origens externas não autorizadas.

## 5. Verificação

```powershell
npm test
npm run lint
npm run build
```

A suíte automatizada usa PostgreSQL compilado para WebAssembly (PGlite) com PostGIS, sem precisar de Docker ou chaves de API. Há teste do driver `pg` conectado via TCP, além de testes HTTP com provedores externos simulados. Para repetir a verificação de interface em Chromium (opcional), instale um Chromium/Chrome compatível ou execute `npx playwright-core install chromium`; configure `CHROMIUM_PATH` se necessário, e execute `npm run test:browser`. Consulte `TESTES.md` para o resultado e os limites do ambiente de entrega.

## 6. Publicação e dependências externas

Antes de abrir para usuários reais, siga `PRE-LANCAMENTO.md`. Esta versão não publica o sistema nem configura um cloud PostgreSQL automaticamente. A política geral de limites por IP é local ao processo (os limites de envio de recuperação também são persistidos em PostgreSQL); para múltiplas instâncias, use limitação centralizada e monitoramento. Em produção, configure NODE_ENV=production, APP_ORIGIN HTTPS e um proxy TLS confiável, não exponha o banco, use senhas robustas e backup/restauração verificados. A recuperação por e-mail/SMS depende de credenciais de envio reais do Resend/Twilio; o código de emergência continua disponível. Não é substituto de auditoria de segurança.

Referências dos serviços: [documentação do OpenRouteService / HeiGIT](https://heigit.org/changes-in-the-openrouteservice-universe/), [Overpass QL](https://wiki.openstreetmap.org/wiki/Overpass_API/Overpass_QL), [PostGIS](https://postgis.net/docs/ST_DWithin.html), [OpenStreetMap](https://www.openstreetmap.org/copyright). A geocodificação Pelias existente é mantida; acompanhe os avisos de migração futura do provedor.

## Painel administrativo
Acesse `/admin` depois de conceder a permissão a uma conta existente por `npm run admin:grant -- nome-do-usuario`. O procedimento completo de atualização, backup, acesso e revogação está em **PAINEL-ADMIN.md**.

## Recuperação de senha
Cadastre contatos confirmados em Conta. Veja **RECUPERACAO-DE-SENHA.md** para habilitar os envios reais por Resend e Twilio, atualizar a instalação e testar o fluxo.

## Gestão de usuários e moderação

O painel /admin possui a aba **Usuários**, com contagem, busca, cadastro, contribuições, estado e histórico de cada conta. As ações administrativas incluem advertir, suspender com prazo, banir, restabelecer acesso e excluir definitivamente uma conta. O titular consulta sua situação em Minha conta. Veja [MODERACAO.md](MODERACAO.md) para atualização, segurança, comportamento e testes.
