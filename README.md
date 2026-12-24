<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.svg">
    <img src="assets/logo-light.svg" alt="b.beat" width="360">
  </picture>
</h1>

**A heartbeat for your home server.** Your machine sends a signal every 5 minutes. When it stops, b.beat alerts you from outside.

[Português](README.pt-BR.md)

A monitor that runs on the same machine it watches dies with it. b.beat runs on Cloudflare Workers, so it still works when your server loses power, freezes or drops off the internet.

- Alerts by Telegram, email or [ntfy](https://ntfy.sh)
- One alert when the problem starts and one when it ends
- Also checks your sites, and alerts after three failures in a row
- Optional page with your UPS battery, read from [NUT](https://networkupstools.org)
- Clients for macOS, Linux and Windows, with nothing to compile
- Designed to fit Cloudflare's free plan

**Is it for you?** It fits one machine that stays on: a Mac mini, a Raspberry Pi, a NAS, a mini PC. A laptop that sleeps will be reported as silent. If you need several machines, a status page or many kinds of checks, look at [Uptime Kuma](https://github.com/louislam/uptime-kuma), [Healthchecks](https://github.com/healthchecks/healthchecks) or [UptimeFlare](https://github.com/lyc8503/UptimeFlare).

## Install

You need a [Cloudflare account](https://dash.cloudflare.com/sign-up) and [Node.js](https://nodejs.org) 22 or newer on any computer.

### 1. Get the code

```sh
git clone https://github.com/boalexandre15/b-beat.git
cd b-beat
npm install
```

Open `wrangler.jsonc` and set `MACHINE_NAME` and `TIMEZONE`.

### 2. Deploy the Worker

```sh
npx wrangler login
npx wrangler deploy
```

Keep the address it prints, such as `https://b-beat.your-name.workers.dev`.

### 3. Create the token

The token is a password shared by the Worker and your machine. Generate one and keep it:

```sh
node -p "crypto.randomBytes(32).toString('hex')"
npx wrangler secret put TOKEN
```

### 4. Choose where alerts go

Pick at least one. An alert counts as sent when one of them accepts it, so a second channel is a good backup.

**Telegram, the quickest.** In Telegram, talk to [@BotFather](https://t.me/BotFather), send `/newbot` and keep the bot token. Send any message to your new bot, then open `https://api.telegram.org/botYOUR_BOT_TOKEN/getUpdates` and copy the number in `"chat":{"id":...}`.

```sh
npx wrangler secret put TELEGRAM_TOKEN
npx wrangler secret put TELEGRAM_CHAT
```

**Email.** You need a domain on Cloudflare, set up in [Email Service](https://developers.cloudflare.com/email-service/). Set `EMAIL_FROM` and `EMAIL_TO` in `wrangler.jsonc` and deploy again. On the free plan, `EMAIL_TO` must be a verified destination address in your account.

**ntfy.** Best with your own ntfy server, as long as it is not on the machine being watched. The public ntfy.sh limits messages by IP address, and Workers share addresses with other people, so it may refuse your alerts. Use it only as a second channel.

```sh
npx wrangler secret put NTFY_URL
```

Paste the final `https://` address of the topic, without redirects. If the topic is protected, also set `NTFY_TOKEN`.

Now send a test message. The answer says whether each channel accepted it:

```sh
curl -X POST -H "Authorization: Bearer YOUR_TOKEN" https://b-beat.your-name.workers.dev/test
```

### 5. Install the client on the machine

Copy the file for your system from `clients/` to the machine and run it. It asks for the address and the token, tests them, and only then creates the schedule.

| System | Command | Runs through |
|---|---|---|
| Linux | `sudo sh b-beat.sh install` | cron |
| macOS | `sudo sh b-beat.sh install` | launchd |
| Windows | `powershell -ExecutionPolicy Bypass -File b-beat.ps1 install`, as administrator | Task Scheduler |

On macOS and Linux it also works without `sudo`. On macOS, it then runs only while you are logged in.

Anything that can make an HTTP request every 5 minutes can be a client. If your NAS has no `crontab` command, put this in its own task scheduler:

```sh
curl -X POST -H "Authorization: Bearer YOUR_TOKEN" https://b-beat.your-name.workers.dev/ping
```

### 6. Test it for real

Remove the client with the same command you used to install it, `sudo` included, but with `uninstall` at the end. Wait about 20 minutes for the alert, then install it again. You should get a second message saying the machine is back.

If no alert arrives, run `npx wrangler tail` and look for `alert failed`.

## Settings

In `wrangler.jsonc`, under `vars`. Deploy again after changing them.

| Name | Default | What it does |
|---|---|---|
| `MACHINE_NAME` | `Server` | Name used in the alerts |
| `LIMIT_MIN` | `15` | Minutes of silence before the alert. The minimum is 10, because the signal comes every 5 |
| `TIMEZONE` | `UTC` | Time zone of the alerts, such as `America/Sao_Paulo` |
| `LANGUAGE` | `en` | `en` or `pt` |
| `EMAIL_FROM`, `EMAIL_TO` | empty | Email sender and recipient |
| `UPS` | `false` | Turns on the UPS page |
| `PROBES` | empty | Sites to check |

`PROBES` takes up to 40 sites on the free plan. Each item accepts:

| Field | What it does |
|---|---|
| `url` | Address to check (required) |
| `name` | Name used in the alerts |
| `max_status` | Highest HTTP status that counts as up. Default `399` |
| `needs_machine` | `true` for services that run on the machine. They are skipped while it is silent, so one outage does not become many alerts |

Secrets, set with `npx wrangler secret put NAME`: `TOKEN`, `TELEGRAM_TOKEN`, `TELEGRAM_CHAT`, `NTFY_URL`, `NTFY_TOKEN` and `READ_TOKEN`.

## UPS page

macOS and Linux only. With NUT working on the machine (`upsc your-ups` prints the readings):

1. Set `"UPS": true` in `wrangler.jsonc`, create a second token with `npx wrangler secret put READ_TOKEN`, and deploy.
2. Install the client with the UPS name: `sudo B_BEAT_UPS=your-ups sh b-beat.sh install`. Leave `sudo` out if you installed without it.
3. Open `https://b-beat.your-name.workers.dev/ups` and paste the read token. It can only read.

## Good to know

- **Limits.** If Cloudflare is down, b.beat is down too. Silence is noticed 15 to 20 minutes after the last signal.
- **Free plan.** With one machine, b.beat makes about 300 KV writes a day, or about 600 with the UPS page. The free plan allows 1,000 for the whole account. If they run out, b.beat cannot work until 00:00 UTC, and it tells you so.
- **Privacy.** The Worker stores the time of the last signal, the state of each probe and, if turned on, the UPS readings, all in your own account. There is no telemetry.
- **Token on the machine.** It is saved in `/etc/b-beat`, `~/.config/b-beat` or `C:\Program Files\b-beat`, readable only by the owner or administrators.

## Update and remove

To update, run this in the project folder, then copy the client to the machine and install it again:

```sh
git stash && git pull && git stash pop
npm install
npx wrangler deploy
```

If Git reports a conflict in `wrangler.jsonc`, keep your settings and add the new ones.

To remove, uninstall the client and run `npx wrangler delete`. If the KV namespace is still in the Cloudflare dashboard, delete it there.

## Development

```sh
npm test
npm run dev
```

`npm run dev` needs a `.dev.vars` file with test values, such as `TOKEN=test` and `NTFY_URL=http://localhost:8080/test`.

The tests run on Linux, macOS and Windows in GitHub Actions. Found a security problem? Use **Report a vulnerability** in the repository's Security tab instead of a public issue.

## License

[MIT](LICENSE)
