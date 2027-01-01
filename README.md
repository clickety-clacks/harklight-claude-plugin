# Harklight for Claude Code

When Claude asks you something through Harklight, your answer and Chat arrive in the Claude Code conversation that asked. Claude wakes up and carries on, even if it was idle. Start Claude Code the way you always do.

Each reply arrives once, and only in the conversation that asked. That holds when you use `/clear`, switch conversations with `/resume`, or close Claude Code and open the conversation again later. If Claude is busy, the reply waits for it to finish. If you stopped Claude with Esc, the reply arrives after your next message. A reply to a question from before `/clear` waits until you go back to that conversation with `/resume`.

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

### In VS Code

1. Trust the folder. If the bottom left of the window says **Restricted Mode**, select it and choose **Trust**. If Claude then asks “Trust this folder in Claude Code?”, answer that too. Until you do, `/plugins` stays on “Loading plugins…”.
2. In the Claude panel, run `/plugins`, open **Marketplaces** and add `clickety-clacks/harklight-claude-plugin`.
3. Open **Plugins**, choose **Install** for Harklight, then **Install for you**. You don't need to restart.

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

- **Claude Code shows “Harklight replies cannot reach this conversation”.** The rest of the line says why. Install Python 3 if `python3` is missing. If the conversation is open in another window, that window gets the replies. To get them here, close the other one and reopen this conversation. If it says the helper stopped, close Claude Code and open the conversation again with `claude --resume`.
- **The install command says `unknown option '--marketplace'`, or that harklight needs a newer Claude Code.** Run `claude update`, then install again.
- **Nothing is shown.** Run `claude --version`. Versions before 2.1.323 can install the plugin but can't run it, and don't say so. Then run `/plugin` and check that harklight is enabled and that the top line counts it as an active mod. If it doesn't, mods may be turned off, by the `disableAllHooks` setting or by your administrator.
- **Check the Agent.** Run `harklight-agent --account claude-code service status`.
- **The request was sent before you installed the plugin, or outside this conversation.** The plugin doesn't bring those replies. To see one, ask Claude to read it, or run `harklight-agent --account claude-code read --session <handle>` with the handle Claude got when it sent the request.
- **You left the conversation with `/clear` or `/resume` while a reply was waiting**, because Claude was busy or you had pressed Esc. Go back to the conversation and send a message, and the reply follows. If you closed Claude Code in between, the reply arrives when you open the conversation again, as long as your Harklight Agent is one that waits for the plugin to confirm each reply (its release notes say so). An earlier Agent does not deliver the reply again, but it can still be read the same way.

The plugin brings answers and Chat. Pressing **Seen** on a message or **No comment** on a request also starts a turn.

## What has been tested

Tested end to end with Harklight Agent 0.2.44 and Harklight Server 0.2.73:

- Linux, in a terminal: Claude Code 2.1.336, 2.1.352 and 2.1.353 with a self-hosted Server, and 2.1.353 with Hosted Harklight on a test system.
- macOS, in a terminal: Claude Code 2.1.353.
- VS Code on macOS: extension 2.1.353.

Most tests used a scripted stand-in for Claude, to check that replies arrive. We tried it with Claude itself on Linux only.

The Claude Desktop app has not been tested.

## How it works

Claude Code starts a small Python helper for the open conversation. The Harklight Agent on your computer hands each reply to the helper through a private local socket, and the plugin adds it to the conversation. When the reply has started a turn, the plugin tells the Agent. Until then the Agent keeps the reply and offers it again whenever the conversation is open, so a reply that Claude Code could not take yet is not lost. The plugin opens no network connection of its own. It remembers which Harklight sessions each conversation started and the IDs of the replies it has delivered, and stores none of your messages. For those it also stops Claude from starting the Agent's own background listener, which would deliver each reply a second time.

## Support

Write to [help@clicketyclacks.co](mailto:help@clicketyclacks.co).

[Privacy](https://harklight.net/privacy/) · [Personal Terms](https://harklight.net/terms/personal/) · [License](LICENSE)

## Running the plugin change journey

Every push to `main` runs **Request XJ-6**. Its `xj6-request` artifact contains
`plugin.sha`, the full plugin commit for that push. The workflow reports request
creation. The AG-21b journey result comes from the Linux fixture.

Download the request from its push run and confirm that the SHA matches the
run's head commit. Arrange exclusive access with the fixture owner and stage
the request in the freshly reset, provisioned guest. With the existing
Harklight E2E harness, its resolved chat tuple, and the matching Agent suite,
run this inside the guest:

```sh
e2e/run-xj6 plugin.sha /path/to/harklight-e2e /path/to/tuple.json /path/to/harklight-agent /path/to/new-output
```

The command first runs that commit's own **Check A** on a fresh clone of the
commit: the customer tree must be clean, with its receipt bound to the commit's
tree, and the same tree with a planted synthetic private address must be
blocked. Both receipts are kept under `check-a/` in the output directory. It
then passes the requested SHA to the native Agent leg, reports the AG-21b
outcome alongside the leg status, and verifies the resolved plugin commit. The
command succeeds only when Check A and AG-21b both pass. Retain the native leg and journey reports before the fixture owner
resets the guest without a key and shuts it down. For the private Hosted leg,
stage the same plugin commit using the existing Hosted source-archive procedure
and run its `e2e/stack/xj6-hosted` entry. Fixture admission is manual.

## Customer boundary check

Pull requests to `main` run **Check A** on the candidate merge tree. Because the
marketplace installs the whole repository, the check inventories every tracked
file with its SHA-256, scans text for internal references, and records non-text
files by digest. Any unresolved finding fails the check.

The run uploads `check-a-receipt`, containing `receipt.json`: the candidate tree
and merge commit, pull request head and base commits, pull request number, file
inventory and its digest, findings, and clean status. The log prints the tree
SHA and receipt SHA-256. The inventory digest hashes the sorted inventory array
as compact JSON with sorted keys, ASCII escaping, and a trailing newline.
These receipts describe the exact tested tree; a changed candidate needs a new
clean run. The checker adapts the existing Harklight Agent and Server mechanical
reference rules to this source-tree payload.
