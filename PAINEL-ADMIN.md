# Abastece+ 2.0 — Painel administrativo

## Atualização da instalação existente (Windows)

O painel usa o mesmo PostgreSQL/PostGIS, a mesma conta do aplicativo e uma permissão administrativa separada. A migração `003_admin.sql` é executada automaticamente ao iniciar o backend; os reports existentes começam com status Pendente e prioridade Normal. Nenhuma conta é promovida automaticamente.

1. Abra o Docker Desktop. Na pasta original do projeto, confirme `docker compose ps`.
2. Faça backup privado do projeto (incluindo o seu `.env` e bancos SQLite legados) e do PostgreSQL antes de atualizar. Encerre os terminais do frontend e backend com Ctrl+C, mas mantenha o banco ativo.
3. Backup do PostgreSQL via Docker (use um nome de arquivo novo para não sobrescrever backups):
   ```powershell
   docker compose exec db pg_dump -U postgres -d abastece -Fc --no-owner --no-acl -f /tmp/abastece-antes-admin.dump
   docker compose cp db:/tmp/abastece-antes-admin.dump ./abastece-antes-admin.dump
   docker compose exec db rm /tmp/abastece-antes-admin.dump
   ```
   Guarde o dump fora do projeto e em local privado. Não execute a restauração sobre o banco em uso.
4. Extraia o ZIP e copie **o conteúdo da pasta abastece-app** sobre a pasta original abastece-app, aceitando substituir os arquivos de código. Mantenha o mesmo nome da pasta, o arquivo `.env` existente, a configuração do Docker e qualquer banco legado que queira preservar. O ZIP não traz credenciais, backups, SQLite, node_modules nem dist. Não exclua o volume Docker e nunca use `docker compose down -v` para atualizar o código.
5. No terminal do VS Code, na raiz original:
   ```powershell
   npm ci
   docker compose up -d db
   npm run server
   ```
   O backend aplica a migração adicional automaticamente.
6. Em outro terminal:
   ```powershell
   npm run dev
   ```
   Abra a URL exibida pelo Vite.

## Conceder acesso

Se ainda não tiver uma conta exclusiva de administrador, crie uma conta pela tela normal do aplicativo, usando um nome como `admin-albano` e uma senha única e forte. Guarde o código de recuperação em local seguro. Não use uma senha de exemplo ou compartilhada.

Em um terceiro terminal, na raiz do projeto:

```powershell
npm run admin:grant -- admin-albano
```

Substitua `admin-albano` pelo nome exato da conta que você controla. A conta precisa existir. A autorização é registrada no PostgreSQL; a concessão encerra sessões anteriores para exigir novo login.

Abra `http://localhost:5173/admin` (ajuste a porta se o Vite indicar outra) e entre com o mesmo usuário e senha da conta autorizada. Usuários comuns verão uma tela de acesso restrito. O painel utiliza a sessão existente do aplicativo, mas todas as rotas /api/admin também verificam a permissão no backend.

Para revogar a permissão:

```powershell
npm run admin:revoke -- admin-albano
```

Não há cadastro de administrador pela interface nem credenciais administrativas padrão. O comando só deve ser executado por quem controla o servidor e as credenciais de acesso ao banco.

## O que está disponível

- Visão geral: total de reports atuais, bugs, sugestões, status, total de contas e publicações armazenadas; publicações atualizadas nos últimos sete dias.
- Reports: autor, categoria, título, descrição, data, status, prioridade, anotação administrativa, filtro por categoria/status/prioridade e intervalo de datas (UTC), paginação e exclusão definitiva com confirmação.
- Comunidade: preços publicados, cidade, referência, combustível, autor, data e remoção de contribuições indevidas. O painel não altera o preço em nome do autor nem cadastra postos físicos. Uma remoção elimina a contribuição do ranking e do feed do aplicativo.
- Notas administrativas só aparecem no painel. Usuários continuam vendo apenas seus próprios reports, e a exclusão de conta continua removendo dados vinculados.
- As métricas são contagens de dados armazenados, não métricas de visitas, usuários ativos ou analytics históricos.

## Testes

```powershell
npm run lint
npm test
npm run build
```

O teste de navegador dedicado pode ser executado com Chromium instalado (se necessário, configure CHROMIUM_PATH com o caminho do executável):

```powershell
npm run test:admin:browser
```

Antes de publicar para usuários reais, siga PRE-LANCAMENTO.md, use HTTPS, mantenha segredos fora do repositório, proteja o acesso ao servidor e banco e avalie auditoria de segurança, logs de moderação e autenticação multifator. O painel não substitui essas etapas. Exclusões feitas pelo administrador são definitivas no banco ativo; mantenha backups privados e respeite a política de retenção.
