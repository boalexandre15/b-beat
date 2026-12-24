<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.svg">
    <img src="assets/logo-light.svg" alt="b.beat" width="360">
  </picture>
</h1>

**O batimento do seu servidor de casa.** Sua máquina manda um sinal a cada 5 minutos. Quando ele para, o b.beat avisa você, de fora.

[English](README.md)

Um monitor que roda na mesma máquina que ele vigia morre junto com ela. O b.beat roda no Cloudflare Workers, então continua funcionando quando o servidor fica sem luz, trava ou perde a internet.

- Avisos por Telegram, e-mail ou [ntfy](https://ntfy.sh)
- Um aviso quando o problema começa e outro quando termina
- Também testa seus sites e avisa depois de três falhas seguidas
- Página opcional com a bateria do nobreak, lida do [NUT](https://networkupstools.org)
- Clientes para macOS, Linux e Windows, sem nada para compilar
- Feito para caber no plano gratuito da Cloudflare

**Serve para você?** Ele atende uma máquina que fica sempre ligada: Mac mini, Raspberry Pi, NAS, mini PC. Um notebook que dorme será dado como sem sinal. Se você precisa de várias máquinas, página de status ou muitos tipos de teste, veja o [Uptime Kuma](https://github.com/louislam/uptime-kuma), o [Healthchecks](https://github.com/healthchecks/healthchecks) ou o [UptimeFlare](https://github.com/lyc8503/UptimeFlare).

## Instalação

Você precisa de uma [conta na Cloudflare](https://dash.cloudflare.com/sign-up) e do [Node.js](https://nodejs.org) 22 ou mais novo em qualquer computador.

### 1. Baixe o código

```sh
git clone https://github.com/boalexandre15/b-beat.git
cd b-beat
npm install
```

Abra o `wrangler.jsonc` e ajuste `MACHINE_NAME`, `TIMEZONE` (como `America/Sao_Paulo`) e `LANGUAGE` (`pt`).

### 2. Publique o Worker

```sh
npx wrangler login
npx wrangler deploy
```

Guarde o endereço que aparece, como `https://b-beat.seu-nome.workers.dev`.

### 3. Crie o token

O token é uma senha que só o Worker e a sua máquina conhecem. Gere um e guarde:

```sh
node -p "crypto.randomBytes(32).toString('hex')"
npx wrangler secret put TOKEN
```

### 4. Escolha para onde vão os avisos

Escolha pelo menos um. O aviso conta como enviado quando um deles aceita, então um segundo canal é uma boa reserva.

**Telegram, o mais rápido.** No Telegram, fale com o [@BotFather](https://t.me/BotFather), mande `/newbot` e guarde o token do bot. Mande qualquer mensagem para o bot novo, abra `https://api.telegram.org/botTOKEN_DO_BOT/getUpdates` e copie o número que aparece em `"chat":{"id":...}`.

```sh
npx wrangler secret put TELEGRAM_TOKEN
npx wrangler secret put TELEGRAM_CHAT
```

**E-mail.** Você precisa de um domínio na Cloudflare, configurado no [Email Service](https://developers.cloudflare.com/email-service/). Preencha `EMAIL_FROM` e `EMAIL_TO` no `wrangler.jsonc` e publique de novo. No plano gratuito, `EMAIL_TO` precisa ser um endereço de destino verificado na sua conta.

**ntfy.** Melhor com um servidor ntfy seu, desde que não seja na máquina vigiada. O ntfy.sh público limita as mensagens por endereço IP, e os Workers dividem endereços com outras pessoas, então ele pode recusar seus avisos. Use só como segundo canal.

```sh
npx wrangler secret put NTFY_URL
```

Cole o endereço `https://` final do tópico, sem redirecionamento. Se o tópico for protegido, configure também `NTFY_TOKEN`.

Agora mande uma mensagem de teste. A resposta diz se cada canal aceitou:

```sh
curl -X POST -H "Authorization: Bearer SEU_TOKEN" https://b-beat.seu-nome.workers.dev/test
```

### 5. Instale o cliente na máquina

Copie da pasta `clients/` o arquivo do seu sistema para a máquina e rode. Ele pede o endereço e o token, testa os dois e só então cria o agendamento.

| Sistema | Comando | Roda por |
|---|---|---|
| Linux | `sudo sh b-beat.sh install` | cron |
| macOS | `sudo sh b-beat.sh install` | launchd |
| Windows | `powershell -ExecutionPolicy Bypass -File b-beat.ps1 install`, como administrador | Agendador de Tarefas |

No macOS e no Linux também funciona sem `sudo`. No macOS, nesse caso, só roda com você logado.

Qualquer coisa que faça uma requisição HTTP a cada 5 minutos pode ser um cliente. Se o seu NAS não tem o comando `crontab`, ponha isto no agendador de tarefas dele:

```sh
curl -X POST -H "Authorization: Bearer SEU_TOKEN" https://b-beat.seu-nome.workers.dev/ping
```

### 6. Teste de verdade

Remova o cliente com o mesmo comando da instalação, inclusive o `sudo`, mas com `uninstall` no final. Espere cerca de 20 minutos pelo aviso e instale de novo. Deve chegar uma segunda mensagem dizendo que a máquina voltou.

Se nenhum aviso chegar, rode `npx wrangler tail` e procure `alert failed`.

## Configuração

No `wrangler.jsonc`, em `vars`. Publique de novo depois de mudar.

| Nome | Padrão | O que faz |
|---|---|---|
| `MACHINE_NAME` | `Server` | Nome usado nos avisos |
| `LIMIT_MIN` | `15` | Minutos de silêncio até o aviso. O mínimo é 10, porque o sinal vem a cada 5 |
| `TIMEZONE` | `UTC` | Fuso dos avisos, como `America/Sao_Paulo` |
| `LANGUAGE` | `en` | `en` ou `pt` |
| `EMAIL_FROM`, `EMAIL_TO` | vazio | Remetente e destinatário do e-mail |
| `UPS` | `false` | Liga a página do nobreak |
| `PROBES` | vazio | Sites a testar |

`PROBES` aceita até 40 sites no plano gratuito. Cada item aceita:

| Campo | O que faz |
|---|---|
| `url` | Endereço a testar (obrigatório) |
| `name` | Nome usado nos avisos |
| `max_status` | Maior status HTTP que conta como no ar. Padrão `399` |
| `needs_machine` | `true` para serviços que rodam na máquina. O teste é pulado enquanto ela está sem sinal, para uma queda não virar vários avisos |

Secrets, criados com `npx wrangler secret put NOME`: `TOKEN`, `TELEGRAM_TOKEN`, `TELEGRAM_CHAT`, `NTFY_URL`, `NTFY_TOKEN` e `READ_TOKEN`.

## Página do nobreak

Só no macOS e no Linux. Com o NUT funcionando na máquina (`upsc seu-nobreak` mostra as leituras):

1. Ponha `"UPS": true` no `wrangler.jsonc`, crie um segundo token com `npx wrangler secret put READ_TOKEN` e publique.
2. Instale o cliente com o nome do nobreak: `sudo B_BEAT_UPS=seu-nobreak sh b-beat.sh install`. Tire o `sudo` se você instalou sem ele.
3. Abra `https://b-beat.seu-nome.workers.dev/ups` e cole o token de leitura. Ele só permite ler.

## Bom saber

- **Limites.** Se a Cloudflare cair, o b.beat cai junto. O silêncio é percebido de 15 a 20 minutos depois do último sinal.
- **Plano gratuito.** Com uma máquina, o b.beat faz cerca de 300 gravações no KV por dia, ou cerca de 600 com a página do nobreak. O plano gratuito permite 1.000 para a conta inteira. Se acabarem, o b.beat não funciona até as 00:00 UTC, e ele avisa você disso.
- **Privacidade.** O Worker guarda a hora do último sinal, o estado de cada site e, se ligada, a leitura do nobreak, tudo na sua própria conta. Não há telemetria.
- **Token na máquina.** Fica em `/etc/b-beat`, `~/.config/b-beat` ou `C:\Program Files\b-beat`, legível só pelo dono ou por administradores.

## Atualizar e remover

Para atualizar, rode isto na pasta do projeto, depois copie o cliente para a máquina e instale de novo:

```sh
git stash && git pull && git stash pop
npm install
npx wrangler deploy
```

Se o Git apontar conflito no `wrangler.jsonc`, mantenha os seus valores e acrescente os novos.

Para remover, desinstale o cliente e rode `npx wrangler delete`. Se o KV continuar no painel da Cloudflare, apague por lá.

## Desenvolvimento

```sh
npm test
npm run dev
```

O `npm run dev` precisa de um arquivo `.dev.vars` com valores de teste, como `TOKEN=teste` e `NTFY_URL=http://localhost:8080/teste`.

Os testes rodam em Linux, macOS e Windows no GitHub Actions. Achou uma falha de segurança? Use **Report a vulnerability** na aba Security do repositório, em vez de uma issue pública.

## Licença

[MIT](LICENSE)
