# Harklight

The Harklight Channel lets answers and Chat wake the open Claude Code conversation that sent the original Harklight message. Claude Code launches a Python 3 MCP process over stdio. The included source receives deliveries from the Harklight Agent on this computer through a per-session Unix socket. It opens no TCP listener, fetches no code, reads no Claude transcripts and exposes one tool for session-end cleanup. It requests no permission relay capability.

## Setup

Use Linux or macOS with Python 3.8 or later and Harklight Agent 0.2.35 or later, which includes the Claude Channel interface. Set up the Agent connection as `claude-code` using the [Harklight setup guide](https://app.harklight.net/account/setup). Claude Code must be signed into an eligible Claude account, and Channels must be available for the account.

For authorized development testing, launch a new Claude Code session from an empty scratch workspace. Check out plugin tag `0.1.1` and point `PLUGIN_DIR` at that checkout.

```sh
claude --plugin-dir "$PLUGIN_DIR" \
  --dangerously-load-development-channels plugin:harklight@inline
```

Confirm local development when Claude asks. Claude Code supplies the session ID to both the Channel and commands run in the conversation. This requires a Claude Code version that sets `CLAUDE_CODE_SESSION_ID` for stdio MCP servers.

Customers need a marketplace identity approved for Channels. Claude Code currently requires `claude --channels plugin:harklight@<approved-marketplace>` for each launch under that identity. Installing the plugin alone does not enable event delivery. Claude can start the plugin but discard Channel notifications if loading the Channel was not approved.

After `/clear` or switching conversations with interactive `/resume`, restart Claude with the Channel enabled. To reopen an existing conversation, pass `--resume <session-id>` so Claude uses the same ID for the plugin and the conversation.

## Try it

Use Harklight's enabled sender ID in place of `<sender-id>` in the example command.

1. Ask Claude to run `harklight-agent --account claude-code send --session new --sender-id <sender-id> --type request --title 'Ready to continue?' --choice Continue --choice Wait --reply` and stop its turn. Choose **Continue** in Harklight. The idle conversation wakes to handle the answer.
2. Launch two separate Claude Code conversations with the Channel enabled. In each, send a request as above with a different title. Send a Chat on the second request in Harklight. The second Claude conversation receives the Chat.
3. Send a request, close its Claude conversation, and reply in Harklight. From a terminal, run `harklight-agent --account claude-code read --session <handle>` using the Harklight handle returned by the send to see the reply.

## Data and troubleshooting

The plugin passes the Harklight update, event identifier and originating Harklight session through Claude Code's MCP stdio transport. It stores no message content. The connected Harklight Agent retains the event in its own state. Claude Code currently provides no durable Channel pickup receipt. The Agent offers an event once and leaves it pending in Harklight so it can still be read with `harklight-agent --account claude-code read --session <handle>`. The SessionEnd MCP-tool hook calls `session_end_cleanup` in the declared MCP server to close its own socket when the conversation is cleared or switched. The server removes its own socket when Claude exits. No separate cleanup command is launched. Disconnecting Harklight stops new deliveries.

If a reply does not arrive, check that the Agent service is running and that Claude shows the Channel in its startup notice. Use `harklight-agent --account claude-code read --session <handle>` to catch up.

[Harklight setup](https://app.harklight.net/account/setup) · [Privacy](https://harklight.net/privacy/) · [Personal Terms](https://harklight.net/terms/personal/) · [Support](mailto:help@clicketyclacks.co)
