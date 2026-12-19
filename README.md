# Harklight for Claude Code

When Claude asks you something through Harklight, your answer and Chat arrive in the Claude Code conversation that asked. Claude wakes up and carries on, even if it was idle. Start Claude Code the way you always do.

Each reply arrives once, and only in the conversation that asked. That holds when you use `/clear`, switch conversations with `/resume`, or close Claude Code and open the conversation again later. If Claude is busy, the reply waits for it to finish. If you stopped Claude with Esc, the reply arrives after your next message.

## What you need

- Claude Code 2.1.336 or later. Check with `claude --version`, and update with `claude update`.
- Python 3.8 or later, available as `python3`.
- Linux or macOS.
- Harklight Agent 0.2.35 or later, connected with `harklight-agent setup --account claude-code`. See [Harklight setup](https://app.harklight.net/account/setup).

## Before you install

- **A yes in Harklight does not skip Claude Code's own permission prompt.** If Claude Code asks before running a command, that prompt still waits for you on the computer.
- **The plugin runs with your permissions**, like any program you install. It is a Claude Code "mod": code that runs inside Claude Code. Anthropic has not reviewed it.
- **It can be turned off by others.** An administrator can block mods, and Anthropic can turn installed mods off. Replies then stop arriving by themselves, and you can still read them in Harklight.
- Harklight is not for people under 18.

## Install

```sh
claude plugin install harklight --marketplace clickety-clacks/harklight-claude-plugin
```

Then start `claude`. In a conversation that is already open, run `/reload-plugins`.

## Try it

1. Ask Claude: “Ask me through Harklight whether to continue, then wait for my answer.”
2. Answer in Harklight. Claude picks up your answer in the same conversation.

## Update

Updates from our plugin list are off by default. To turn them on, run `/plugin` in Claude Code, go to the **Marketplaces** tab, select **harklight**, then choose **Turn on auto-update**.

To update by hand:

```sh
claude plugin marketplace update harklight
claude plugin update harklight@harklight
```

Then restart Claude Code, or run `/reload-plugins` in an open conversation.

## Remove

```sh
claude plugin uninstall harklight@harklight
claude plugin marketplace remove harklight
```

Your Harklight connection stays. To remove that too, see the [Agent's instructions](https://github.com/clickety-clacks/harklight-agent#readme).

## If a reply doesn't arrive

- **Claude Code shows “Harklight replies cannot reach this conversation”.** The rest of the line says why. Install Python 3 if `python3` is missing. If the conversation is open in another window, that window gets the replies.
- **The install command says `unknown option '--marketplace'`, or that harklight needs a newer Claude Code.** Run `claude update`, then install again.
- **Nothing is shown.** Run `claude --version`. Versions before 2.1.323 can install the plugin but can't run it, and don't say so. Then run `/plugin` and check that harklight is enabled. Run `claude plugin test` in an empty folder: it says if mods are turned off on your computer. A setting named `disableAllHooks` turns them off too.
- **Check the Agent.** Run `harklight-agent --account claude-code service status`.
- **Only requests sent while the plugin is running are covered.** To see any other reply, ask Claude to read it, or run `harklight-agent --account claude-code read --session <handle>` with the handle Claude got when it sent the request.
- **You used `/clear` while a reply was still waiting**, because Claude was busy or you had pressed Esc. That reply is not delivered, but it can still be read the same way.

The plugin brings answers and Chat. It does not wake Claude when you only dismiss or acknowledge a message.

## What has been tested

Tested end to end on Linux in a terminal, with Claude Code 2.1.336, 2.1.352 and 2.1.353, Harklight Agent 0.2.44 and a self-hosted Harklight Server 0.2.73.

<!-- PLATFORM RESULTS: fill in from the platform test before release. -->
Not yet tested: macOS, the Claude Desktop app, the VS Code extension and Hosted Harklight.

## How it works

Claude Code starts a small Python helper for the open conversation. The Harklight Agent on your computer hands each reply to the helper through a private local socket, and the plugin adds it to the conversation. The plugin opens no network connection of its own and stores nothing. While it is working, it also stops Claude from starting the Agent's own background listener, which would deliver each reply a second time.

## Support

Write to [help@clicketyclacks.co](mailto:help@clicketyclacks.co).

[Privacy](https://harklight.net/privacy/) · [Personal Terms](https://harklight.net/terms/personal/) · [License](LICENSE)
