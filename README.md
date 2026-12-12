# Harklight

The Harklight Channel lets answers and Chat wake the open Claude Code conversation that sent the original Harklight message. Claude Code launches a Python 3 MCP process over stdio. The included source receives deliveries from the Harklight Agent on this computer through a per-session Unix socket. It opens no TCP listener, fetches no code, reads no Claude transcripts and requests no tool or permission relay capability.

## Setup

Use Linux or macOS with Python 3.8 or later and a Harklight Agent build that includes the Claude Channel interface. Public Harklight Agent releases do not yet include that interface. Set up the Agent connection as `claude-code` using the [Harklight setup guide](https://app.harklight.net/account/setup). Claude Code must be signed into an eligible Claude account, and Channels must be available for the account.

For authorized development testing, launch a new Claude Code session from an empty scratch workspace. Set the same UUID in the Channel environment and the Claude session ID. In the command below, point `PLUGIN_DIR` at this checkout.

```sh
session="$(uuidgen | tr '[:upper:]' '[:lower:]')"
HARKLIGHT_CLAUDE_CHANNEL_SESSION="$session" claude \
  --session-id "$session" --plugin-dir "$PLUGIN_DIR" \
  --dangerously-load-development-channels plugin:harklight@inline
```

Confirm local development when Claude asks. A new conversation created by `/clear` has a different ID and requires a fresh Channel launch. Once Anthropic approves a marketplace identity, the documented customer launch flag is `--channels plugin:harklight@<approved-marketplace>`. Installation or enablement alone does not activate the channel.

## Try it

Use Harklight's enabled sender ID in place of `<sender-id>` in the example command.

1. Ask Claude to run `harklight-agent --account claude-code send --session new --sender-id <sender-id> --type request --title 'Ready to continue?' --choice Continue --choice Wait --reply` and stop its turn. Choose **Continue** in Harklight. The idle conversation wakes to handle the answer.
2. Open two opted-in Claude Code conversations with distinct UUIDs. In each, send a request as above with a different title. Send a Chat on the second request in Harklight. The second Claude conversation receives the Chat.
3. Send a request, close its Claude conversation, and reply in Harklight. From a terminal, run `harklight-agent --account claude-code read --session <handle>` using the Harklight handle returned by the send to see the reply.

## Data and troubleshooting

The plugin passes the Harklight update, event identifier and originating Harklight session through Claude Code's MCP stdio transport. It stores no message content. The connected Harklight Agent retains the event in its own state. Claude Code currently provides no durable Channel pickup receipt. The Agent offers an event once and leaves it pending in Harklight so it can still be read with `harklight-agent --account claude-code read --session <handle>`. The session-end hook retires the socket when Claude closes or clears the opted-in session. Disconnecting Harklight stops new deliveries.

If a reply does not arrive, check that the Agent service is running, that the launch uses the same session UUID in both places, and that Claude admitted the Channel. For ordinary Claude launches, use the instructions from Harklight setup.

[Harklight setup](https://app.harklight.net/account/setup) · [Privacy](https://harklight.net/privacy/) · [Terms](https://harklight.net/terms/) · [Support](mailto:help@clicketyclacks.co)
