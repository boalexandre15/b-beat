<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.svg">
    <img src="assets/logo-light.svg" alt="b.beat" width="360">
  </picture>
</h1>

**A heartbeat for your machines and tasks.** They send a signal. When one goes silent, b.beat alerts you from outside.

[Português](README.pt-BR.md)

![The b.beat page: the tail of the logo beats across the top while everything is up, above 30 days of history for each machine](assets/page.jpg)

A monitor that runs on the same machine it watches dies with it. b.beat runs on Cloudflare Workers, in your own account, so it still works when your server loses power, freezes or drops off the internet.

- **Machines.** Clients for macOS, Linux and Windows, with nothing to compile
- **Tasks.** Know when the nightly backup failed, or never ran
- **Sites.** An alert after three failures in a row. If the machine behind a site is down, you get one alert, not two
- **The reason.** When a machine comes back, the alert says whether it restarted or only lost its connection
- **Power.** With a UPS on [NUT](https://networkupstools.org), an alert when the power goes out and the battery on the page
- **One page.** It beats while everything is up and goes flat when something is not
- Alerts by Telegram, email or [ntfy](https://ntfy.sh): one when the problem starts and one when it ends
- Designed to fit Cloudflare's free plan

A laptop that sleeps will be reported as silent. If you need teams, public status pages or many kinds of checks, look at [Uptime Kuma](https://github.com/louislam/uptime-kuma), [Healthchecks](https://github.com/healthchecks/healthchecks) or [UptimeFlare](https://github.com/lyc8503/UptimeFlare).

## Install

You need a [Cloudflare account](https://dash.cloudflare.com/sign-up).

**1. Create a Telegram bot.** In Telegram, send `/newbot` to [@BotFather](https://t.me/BotFather) and keep the token it gives you. To use email or ntfy instead, see [Alert channels](#alert-channels).

**2. Deploy.** The button copies this project to your GitHub or GitLab account and publishes it in your Cloudflare account.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/boalexandre15/b-beat)

It asks for two secrets: `TELEGRAM_TOKEN`, from step 1, and `TOKEN`, a password of your choice with at least 16 letters and digits. `openssl rand -hex 32` makes a good one.

**3. Open the address of your Worker**, such as `https://b-beat.your-name.workers.dev`, and sign in with `TOKEN`. The page connects Telegram and gives you the command to run on each machine.

**4. Test it for real.** Run the client with `uninstall` on one machine and wait about 20 minutes for the alert. Then install it again: a second message says that the machine is back.

<details>
<summary>Deploy from a terminal instead</summary>

With [Node.js](https://nodejs.org) 22 or newer:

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

## Machines

The page shows the full command with your address and the name you choose. The client asks for the token, tests it, and only then creates the schedule.

| System | Command | Runs through |
|---|---|---|
| Linux | `sudo sh b-beat.sh install` | cron |
| macOS | `sudo sh b-beat.sh install` | launchd |
| Windows | `powershell -ExecutionPolicy Bypass -File b-beat.ps1 install`, as administrator | Task Scheduler |

On macOS and Linux it also works without `sudo`. On macOS, it then runs only while you are logged in. The other commands are `status`, `send` and `uninstall`.

If your NAS has no `crontab` command, put this in its own task scheduler, every 5 minutes:

```sh
curl -X POST -H "Authorization: Bearer YOUR_TOKEN" https://b-beat.your-name.workers.dev/ping/NAS
```

With a UPS, install the client with the name that NUT uses: `sudo B_BEAT_UPS=your-ups sh b-beat.sh install`. macOS and Linux only.

## Tasks

Where the client is installed, put `run`, a name and the interval before the command. It reports success or failure and keeps the exit code of your command:

```sh
sudo sh /etc/b-beat/b-beat.sh run "Nightly backup" 1d /usr/local/bin/backup.sh
```

If you installed without `sudo`, the client is in `~/.config/b-beat`. Anywhere else, one request does the same:

```sh
curl -X POST -H "Authorization: Bearer YOUR_TOKEN" "https://b-beat.your-name.workers.dev/ping/Nightly%20backup?every=1d"
```

The interval goes from `5m` to `60d`. The alert comes after the interval plus 10% (at least 10 minutes), so a daily task has a little over two hours of slack. To report a failure right away, use `/fail/` in place of `/ping/`.

## Alert channels

You can use more than one. An alert counts as sent when one of them accepts it, so a second channel is a good backup. Secrets go in the Cloudflare dashboard, under the Worker's settings, or through `npx wrangler secret put NAME`.

- **Telegram.** Secret `TELEGRAM_TOKEN`. The page finds your chat and shows its number. Save it as the secret `TELEGRAM_CHAT` too: without it, b.beat cannot tell you on Telegram when its own storage fails.
- **Email.** Needs a domain on Cloudflare, set up in [Email Service](https://developers.cloudflare.com/email-service/). Set `EMAIL_FROM` and `EMAIL_TO` in `wrangler.jsonc`. On the free plan, `EMAIL_TO` must be a verified destination address in your account.
- **ntfy.** Secret `NTFY_URL`, with the final `https://` address of the topic, and `NTFY_TOKEN` if it is protected. Best with your own server, as long as it is not on a machine being watched. The public ntfy.sh limits messages by IP address, and Workers share addresses with other people, so use it only as a second channel.

`TIMEZONE` and `LANGUAGE` (`en` or `pt`) in `wrangler.jsonc` change how alerts are written. Deploy again after editing that file.

## Good to know

- **Limits.** If Cloudflare is down, b.beat is down too. Silence is noticed 15 to 20 minutes after the last signal. There is room for 100 machines and tasks and 40 sites.
- **The reason is a deduction.** b.beat compares the time since boot with the outage. On Windows, a shutdown with Fast Startup does not count as a restart.
- **Free plan.** A machine writes about 300 rows a day, or up to 600 with a UPS, and a site about 300. The free plan allows 100,000 a day for the whole account.
- **Privacy.** The history lives in your own account for 90 days. There is no telemetry.
- **Tokens.** `TOKEN` can change everything and stays on each machine, readable only by the owner or administrators. To let someone see the page without changing anything, create a second secret, `READ_TOKEN`, and give them that one.

## Update and remove

Deploy a newer version from a terminal, with the same Worker name and your values in `wrangler.jsonc`. The history and the secrets stay. Then run the install command from the page again on each machine.

**From 1.0.** Settings such as `MACHINE_NAME`, `PROBES` and `UPS` are gone: machines and sites are now added on the page. Start from the new `wrangler.jsonc`. Clients from 1.0 keep working and show up as `Server`. If you install again with another name, remove `Server` on the page. The old KV namespace is no longer used and can be deleted.

To remove b.beat, uninstall the clients and delete the Worker in the Cloudflare dashboard.

## Development

```sh
npm install
npm test
npm run dev
```

`npm run dev` needs a `.dev.vars` file with test values, such as `TOKEN=only-for-local-tests` and `NTFY_URL=http://localhost:8080/test`.

`src/monitor.js` holds the state and the rules, `src/channels.js` sends the alerts, and `public/` has the page and the clients. The tests run on Linux, macOS and Windows in GitHub Actions. Found a security problem? Use **Report a vulnerability** in the repository's Security tab instead of a public issue.

## License

[MIT](LICENSE)
