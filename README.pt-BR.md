<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.svg">
    <img src="assets/logo-light.svg" alt="b.beat" width="360">
  </picture>
</h1>

**O batimento das suas máquinas e tarefas.** Elas mandam um sinal. Quando uma fica em silêncio, o b.beat avisa você, de fora.

[English](README.md)

![A página do b.beat: a cauda do logo pulsa no topo enquanto tudo está no ar, acima de 30 dias de histórico de cada máquina](assets/page.jpg)

Um monitor que roda na mesma máquina que ele vigia morre junto com ela. O b.beat roda no Cloudflare Workers, na sua própria conta, então continua funcionando quando o servidor fica sem luz, trava ou perde a internet.

- **Máquinas.** Clientes para macOS, Linux e Windows, sem nada para compilar
- **Tarefas.** Saiba quando o backup da noite falhou, ou nem rodou
- **Sites.** Um aviso depois de três falhas seguidas. Se a máquina por trás do site caiu, você recebe um aviso, não dois
- **O motivo.** Quando a máquina volta, o aviso diz se ela reiniciou ou só perdeu a conexão
- **Energia.** Com um nobreak no [NUT](https://networkupstools.org), um aviso quando falta luz e a bateria na página
- **Uma página só.** Ela pulsa enquanto tudo está no ar e fica reta quando algo não está
- Avisos por Telegram, e-mail ou [ntfy](https://ntfy.sh): um quando o problema começa e outro quando termina
- Feito para caber no plano gratuito da Cloudflare

Um notebook que dorme será dado como sem sinal. Se você precisa de equipes, páginas de status públicas ou muitos tipos de teste, veja o [Uptime Kuma](https://github.com/louislam/uptime-kuma), o [Healthchecks](https://github.com/healthchecks/healthchecks) ou o [UptimeFlare](https://github.com/lyc8503/UptimeFlare).

## Instalação

Você precisa de uma [conta na Cloudflare](https://dash.cloudflare.com/sign-up).

**1. Crie um bot no Telegram.** No Telegram, mande `/newbot` para o [@BotFather](https://t.me/BotFather) e guarde o token que ele der. Para usar e-mail ou ntfy, veja [Canais de aviso](#canais-de-aviso).

**2. Publique.** O botão copia este projeto para a sua conta no GitHub ou GitLab e publica na sua conta da Cloudflare.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/boalexandre15/b-beat)

Ele pede dois segredos: `TELEGRAM_TOKEN`, do passo 1, e `TOKEN`, uma senha que você escolhe, com pelo menos 16 letras e números. `openssl rand -hex 32` cria uma boa. Aproveite e ponha `LANGUAGE` como `pt` e `TIMEZONE` como `America/Sao_Paulo`.

**3. Abra o endereço do seu Worker**, como `https://b-beat.seu-nome.workers.dev`, e entre com o `TOKEN`. A página conecta o Telegram e mostra o comando para rodar em cada máquina.

**4. Teste de verdade.** Rode o cliente com `uninstall` em uma máquina e espere cerca de 20 minutos pelo aviso. Depois instale de novo: uma segunda mensagem diz que a máquina voltou.

<details>
<summary>Publicar pelo terminal</summary>

Com o [Node.js](https://nodejs.org) 22 ou mais novo:

```sh
git clone https://github.com/boalexandre15/b-beat.git
cd b-beat
npm install
npx wrangler login
npx wrangler deploy
npx wrangler secret put TOKEN
npx wrangler secret put TELEGRAM_TOKEN
```

</details>

## Máquinas

A página mostra o comando completo, com o seu endereço e o nome que você escolher. O cliente pede o token, testa e só então cria o agendamento.

| Sistema | Comando | Roda por |
|---|---|---|
| Linux | `sudo sh b-beat.sh install` | cron |
| macOS | `sudo sh b-beat.sh install` | launchd |
| Windows | `powershell -ExecutionPolicy Bypass -File b-beat.ps1 install`, como administrador | Agendador de Tarefas |

No macOS e no Linux também funciona sem `sudo`. No macOS, nesse caso, só roda com você logado. Os outros comandos são `status`, `send` e `uninstall`.

Se o seu NAS não tem o comando `crontab`, ponha isto no agendador de tarefas dele, a cada 5 minutos:

```sh
curl -X POST -H "Authorization: Bearer SEU_TOKEN" https://b-beat.seu-nome.workers.dev/ping/NAS
```

Com nobreak, instale o cliente com o nome que o NUT usa: `sudo B_BEAT_UPS=seu-nobreak sh b-beat.sh install`. Só no macOS e no Linux.

## Tarefas

Onde o cliente está instalado, ponha `run`, um nome e o intervalo antes do comando. Ele informa se deu certo ou falhou e mantém o código de saída do seu comando:

```sh
sudo sh /etc/b-beat/b-beat.sh run "Backup da noite" 1d /usr/local/bin/backup.sh
```

Se você instalou sem `sudo`, o cliente está em `~/.config/b-beat`. Em qualquer outro lugar, uma requisição faz o mesmo:

```sh
curl -X POST -H "Authorization: Bearer SEU_TOKEN" "https://b-beat.seu-nome.workers.dev/ping/Backup%20da%20noite?every=1d"
```

O intervalo vai de `5m` a `60d`. O aviso vem depois do intervalo mais 10% (no mínimo 10 minutos), então uma tarefa diária tem pouco mais de duas horas de folga. Para avisar uma falha na hora, use `/fail/` no lugar de `/ping/`.

## Canais de aviso

Dá para usar mais de um. O aviso conta como enviado quando um deles aceita, então um segundo canal é uma boa reserva. Os segredos ficam no painel da Cloudflare, nas configurações do Worker, ou entram por `npx wrangler secret put NOME`.

- **Telegram.** Segredo `TELEGRAM_TOKEN`. A página encontra a sua conversa e mostra o número dela. Guarde também como segredo `TELEGRAM_CHAT`: sem ele, o b.beat não consegue avisar pelo Telegram quando o próprio armazenamento falha.
- **E-mail.** Precisa de um domínio na Cloudflare, configurado no [Email Service](https://developers.cloudflare.com/email-service/). Preencha `EMAIL_FROM` e `EMAIL_TO` no `wrangler.jsonc`. No plano gratuito, `EMAIL_TO` precisa ser um endereço de destino verificado na sua conta.
- **ntfy.** Segredo `NTFY_URL`, com o endereço `https://` final do tópico, e `NTFY_TOKEN` se ele for protegido. Melhor com um servidor seu, desde que não seja em uma máquina vigiada. O ntfy.sh público limita as mensagens por endereço IP, e os Workers dividem endereços com outras pessoas, então use só como segundo canal.

`TIMEZONE` e `LANGUAGE` (`en` ou `pt`), no `wrangler.jsonc`, mudam como os avisos são escritos. Publique de novo depois de editar esse arquivo.

## Bom saber

- **Limites.** Se a Cloudflare cair, o b.beat cai junto. O silêncio é percebido de 15 a 20 minutos depois do último sinal. Cabem 100 máquinas e tarefas e 40 sites.
- **O motivo é uma dedução.** O b.beat compara o tempo ligado da máquina com a queda. No Windows, desligar com a Inicialização Rápida não conta como reinício.
- **Plano gratuito.** Uma máquina grava cerca de 300 linhas por dia, ou até 600 com nobreak, e um site cerca de 300. O plano gratuito permite 100.000 por dia para a conta inteira.
- **Privacidade.** O histórico fica na sua própria conta por 90 dias. Não há telemetria.
- **Tokens.** O `TOKEN` pode mudar tudo e fica em cada máquina, legível só pelo dono ou por administradores. Para alguém ver a página sem mudar nada, crie um segundo segredo, `READ_TOKEN`, e passe esse.

## Atualizar e remover

Publique a versão nova pelo terminal, com o mesmo nome de Worker e os seus valores no `wrangler.jsonc`. O histórico e os segredos ficam. Depois rode de novo, em cada máquina, o comando de instalação que a página mostra.

**Vindo da 1.0.** Configurações como `MACHINE_NAME`, `PROBES` e `UPS` saíram: máquinas e sites agora entram pela página. Comece pelo `wrangler.jsonc` novo. Clientes da 1.0 continuam funcionando e aparecem como `Server`. Se você instalar de novo com outro nome, remova `Server` na página. O KV antigo não é mais usado e pode ser apagado.

Para remover o b.beat, desinstale os clientes e apague o Worker no painel da Cloudflare.

## Desenvolvimento

```sh
npm install
npm test
npm run dev
```

O `npm run dev` precisa de um arquivo `.dev.vars` com valores de teste, como `TOKEN=so-para-teste-local` e `NTFY_URL=http://localhost:8080/teste`.

O `src/monitor.js` guarda o estado e as regras, o `src/channels.js` envia os avisos e a pasta `public/` tem a página e os clientes. Os testes rodam em Linux, macOS e Windows no GitHub Actions. Achou uma falha de segurança? Use **Report a vulnerability** na aba Security do repositório, em vez de uma issue pública.

## Licença

[MIT](LICENSE)
