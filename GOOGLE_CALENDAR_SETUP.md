# Integração com o Google (login e Google Agenda)

Cada usuário do SGA App pode entrar com a conta Google e conectar a própria agenda em **Meu Perfil > Google Agenda**. Quando um agendamento é confirmado (pelo cadastro da cobrança ou pela mudança de status), o sistema cria o evento na agenda escolhida.

## Configuração no Google Cloud

1. Crie ou selecione um projeto no [Google Cloud Console](https://console.cloud.google.com/).
2. Ative a **Google Calendar API**.
3. Crie uma credencial **OAuth 2.0 Client ID** do tipo **Web application** (o mesmo client pode servir ao login e à agenda):
   - **Origens JavaScript autorizadas** (login "Continuar com Google"):
     - `https://sgaapp.com.br` (e `https://www.sgaapp.com.br`, se o site também abrir por ele)
     - `http://localhost:3000` e `http://localhost` (desenvolvimento)
   - **URIs de redirecionamento autorizadas** (Google Agenda):
     - `https://sgaapp.com.br/api/google-calendar/callback`
     - `http://localhost:3000/api/google-calendar/callback`
   - Remova `.../api/oauth/callback` se ainda estiver cadastrada: essa rota não existe mais.
4. **Tela de consentimento / Google Auth Platform**:
   - Nome, logotipo e e-mail de suporte do app.
   - Domínio autorizado `sgaapp.com.br`, verificado no Google Search Console.
   - Links: `https://sgaapp.com.br/politica-de-privacidade` e `https://sgaapp.com.br/termos-de-servico`.
   - Escopos: `openid`, `email`, `https://www.googleapis.com/auth/calendar.events` e `https://www.googleapis.com/auth/calendar.calendarlist.readonly`.
5. **Status de publicação: "Em produção"**. Em "Teste", só os usuários de teste conseguem conectar e **os tokens do Google Agenda expiram em 7 dias** (o perfil passará a pedir "Reconectar" toda semana).
6. **Verificação do app**: os dois escopos do Calendar são *sensíveis*. Sem verificação, aparece a tela "O Google não verificou este app" e há limite de 100 usuários. Envie para verificação com a justificativa de uso de cada escopo e um vídeo mostrando o fluxo (Perfil → Conectar → escolher agenda → confirmar agendamento → evento na agenda).

## Variáveis de ambiente

```env
# Obrigatória: o servidor não inicia em produção sem ela (32+ caracteres aleatórios)
JWT_SECRET=...

# Login com Google (lida no build do cliente e pelo servidor para validar o token)
VITE_GOOGLE_CLIENT_ID=seu-client-id.apps.googleusercontent.com
# Opcional: client ID diferente só para validar o login no servidor
# GOOGLE_LOGIN_CLIENT_ID=

# Google Agenda
GOOGLE_CALENDAR_CLIENT_ID=seu-client-id.apps.googleusercontent.com
GOOGLE_CALENDAR_CLIENT_SECRET=seu-client-secret
GOOGLE_CALENDAR_REDIRECT_URI=https://sgaapp.com.br/api/google-calendar/callback
APP_URL=https://sgaapp.com.br
GOOGLE_TOKEN_ENCRYPTION_KEY=uma-chave-longa-e-aleatoria
# Só durante uma troca de chave: chaves antigas, separadas por vírgula
# GOOGLE_TOKEN_ENCRYPTION_KEY_PREVIOUS=
```

Em desenvolvimento, ajuste `GOOGLE_CALENDAR_REDIRECT_URI` e `APP_URL` para `http://localhost:3000`.

As variáveis `OAUTH_SERVER_URL`, `VITE_APP_ID` e `VITE_OAUTH_PORTAL_URL` eram do login antigo e podem ser removidas.

### Chave dos tokens (`GOOGLE_TOKEN_ENCRYPTION_KEY`)

Os refresh tokens ficam cifrados (AES-256-GCM, vinculados ao id do usuário). Sem `GOOGLE_TOKEN_ENCRYPTION_KEY`, a chave é derivada do `JWT_SECRET` — o servidor avisa no log. Para definir ou trocar a chave sem derrubar ninguém:

1. Coloque a chave em uso hoje em `GOOGLE_TOKEN_ENCRYPTION_KEY_PREVIOUS` (se nunca houve uma, não precisa: a derivada do `JWT_SECRET` é sempre aceita para leitura).
2. Coloque a nova chave em `GOOGLE_TOKEN_ENCRYPTION_KEY` e faça o deploy.
3. Cada token é recifrado com a chave nova no próximo uso. Depois de algumas semanas, remova `GOOGLE_TOKEN_ENCRYPTION_KEY_PREVIOUS`.

Trocar o `JWT_SECRET` encerra todas as sessões (todos precisam entrar de novo).

## Comportamento

**Login com Google**
- O token é validado no servidor contra o client ID configurado, e o e-mail precisa estar verificado no Google.
- A conta fica vinculada ao identificador da conta Google (`sub`), não só ao e-mail.
- Se já existir uma conta com senha para o mesmo e-mail, a senha é pedida uma única vez para vincular.

**Google Agenda**
- A conexão só é aceita se o usuário logado for o mesmo que iniciou o fluxo e se as duas permissões de agenda forem concedidas.
- O perfil mostra a conta Google conectada e deixa escolher a agenda (apenas agendas com permissão de escrita).
- Agendamento confirmado → evento criado/atualizado (ID fixo por agendamento, sem duplicar).
- Mudou a agenda escolhida → o evento sai da agenda antiga e vai para a nova na próxima sincronização.
- Voltou a orçamento ou foi excluído → o evento é removido do Google.
- Mudou o valor da cobrança → a descrição do evento é atualizada. O valor pode ser omitido no perfil.
- Horário em `America/Sao_Paulo`, duração de duas horas.
- Acesso revogado ou expirado no Google → a conexão é marcada para reconectar e o perfil avisa.
- Desconectar (ou excluir a conta) revoga a autorização no Google.
- Se o Google estiver indisponível, o agendamento/cobrança continua salvo; há novas tentativas em limite de taxa e erro 5xx, e o erro fica registrado no agendamento.

## Banco de dados

A migração `drizzle/0020_google_integracao.sql` adiciona as colunas usadas acima. Ela roda no próximo deploy (pre-deploy `pnpm db:push`).
