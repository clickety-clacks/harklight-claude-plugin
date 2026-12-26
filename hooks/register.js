// Delivers Harklight replies to the Claude Code conversation that asked.
// channel.py receives them from the Harklight Agent on this computer.
const AGENT = ['harklight-agent', '--account', 'claude-code']
const NOTE = 'Harklight replies arrive in this conversation by themselves. When you send a Harklight ' +
  'message from here with the claude-code account, end your turn: the person\'s answer or Chat starts a new ' +
  'turn here, sent by the harklight plugin, even if you are idle. Seen and No comment also start a turn ' +
  'here. Do not start `harklight-agent listen` for those messages, and do not tell the user to come ' +
  'back or to let you know when they have replied.'
const NO_LISTENER = 'This command was not run. The message was sent from this conversation, so the ' +
  'Harklight plugin brings its answer or Chat here by itself, and a listener would deliver it twice. If the ' +
  'command also did something else, such as sending the message, run that part alone, then end your turn.'
const ID = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/g

let child = null // { id, token, ready } for the open conversation
// Every reply offered here, by its ID: { key, id, text, state }. A reply is `entering`
// while Claude Code has it, `held` when it was refused, and `started` once its turn began.
const replies = new Map()

// ---- What Claude and the user read

function answer(outcome, raw) {
  if (outcome?.kind === 'reply') return outcome.text
  if (outcome?.kind === 'no_comment') return 'No comment (the person gave no answer)'
  if (outcome?.kind === 'seen' || outcome?.kind === 'acknowledged') return 'Seen (the person marked the message as seen)'
  if (outcome?.kind !== 'choice') return JSON.stringify(raw === undefined ? outcome : raw)
  const value = raw === undefined || raw === outcome.label ? '' : '\nValue: ' + JSON.stringify(raw)
  return outcome.label + value + (outcome.note ? '\nNote: ' + outcome.note : '')
}

function describe(update, session, title) {
  const { kind, data } = update
  const lines = ['Harklight ' + (kind === 'entry' ? 'Chat' : 'answer') + ' from the person']
  if (kind === 'entry') {
    lines.push('Chat: ' + data.text)
    for (const file of data.files ?? []) lines.push('File: ' + file.name + ' (file ID ' + file.file_id + ')')
    if (data.notice) lines.push(data.notice)
  } else {
    const { outcome, answer: raw, selections } = data.terminal
    if (outcome?.kind === 'groups') {
      const asked = data.message?.answer_ui?.groups ?? []
      for (const group of outcome.groups) {
        const question = asked.find(one => one.id === group.id)?.question ?? group.id
        lines.push(question + ' ' + answer(group.answer, raw?.[group.id]))
      }
    } else lines.push('Answer: ' + answer(outcome, raw))
    if (selections) lines.push('Selections: ' + JSON.stringify(selections))
  }
  // After the answer: the VS Code panel shows only a message's first lines.
  if (title) lines.push('Request: ' + title)
  const ids = ['item ' + data.item_id]
  if (data.entry_id) ids.push('entry ' + data.entry_id)
  if (data.answer_id) ids.push('answer ' + data.answer_id)
  lines.push('(' + ids.join(', ') + ', Harklight session ' + session + ')')
  return lines.join('\n')
}

// A Chat names its request only by ID, so ask the Agent for the title.
async function titleOf($, data) {
  if (data.message) return data.message.title
  try {
    const { stdout } = await $.process.run([...AGENT, 'message-get', '--item-id', data.item_id], { timeoutMs: 5000 })
    return JSON.parse(stdout).message.message.title
  } catch { return '' }
}

// ---- Commands Claude runs

// Whether a shell command runs `harklight-agent --account claude-code <name>`,
// not merely quotes it.
function runs(command, name) {
  return command
    .replace(/\\\n/g, ' ')
    .replace(/<<-?\s*(['"]?)(\w+)\1(.*)\n[\s\S]*?\n\s*\2(?=\n|$)/g, '$3') // text given to another command
    .replace(/"((?:\\[\s\S]|[^"\\])*)"|'([^']*)'/g, (_, double, single) => /^[\w=.\/-]+$/.test(double ?? single) ? double ?? single : '_')
    .split(/[;&|()`\n]/)
    .some(part => {
      const words = part.trim().split(/\s+/)
      const start = words.findIndex(word => /(^|\/)harklight-agent$/.test(word))
      const before = words.slice(0, Math.max(start, 0))
      let at = start + 1 // the subcommand, after any options and their values
      while (words[at]?.startsWith('--')) at += words[at].includes('=') ? 1 : 2
      return start >= 0 && before.every(word => /^(\w+=.*|if|then|do|while|until|!|\{|env|exec|nohup|time|timeout|[\d.]+[smh]?)$/.test(word)) &&
        / --account[ =]claude-code( |$)/.test(words.join(' ')) && words[at] === name
    })
}

// ---- Delivery

async function serviceRuns($) {
  try { return (await $.process.run([...AGENT, 'service', 'status'])).exitCode === 0 } catch { return false }
}

// The Agent keeps a reply until it is told that the reply started a turn, and offers it
// again with the same ID whenever the conversation's helper comes back. So a reply that
// is refused, or still waiting when Claude Code closes, is not lost, and the IDs kept
// here and in $.store stop one that already started a turn from starting another.
// An earlier Agent offers each reply once and waits for no confirmation, as before.

async function confirm($, reply) {
  if (child?.id !== reply.id || !child.token) return
  // If this fails, the Agent offers the reply again and is told then.
  try { await $.process.send({ token: child.token, text: reply.key + '\n' }) } catch {}
}

async function enter($, reply) {
  reply.state = 'entering'
  let reason
  // A reply belongs to the conversation that asked, never to the one opened since.
  if ((await $.session.id()) !== reply.id) reason = 'its conversation is not open'
  else {
    try {
      const drop = (await $.prompt.submit({ text: reply.text }))?.drop
      reason = drop === undefined ? '' : drop || 'refused'
    } catch (error) { reason = String(error?.message ?? error) || 'refused' }
  }
  $.ui.log('reply ' + (reason || 'delivered'), { to: 'debug' })
  // Whatever the reason, a refused reply started no turn: try again after the next turn.
  if (reason) { reply.state = 'held'; return }
  reply.state = 'started'
  reply.text = ''
  try { await $.store.set(reply.key, true) } catch {} // `replies` still has it
  await confirm($, reply)
}

async function receive($, me, { id: key, session, update }) {
  let reply = replies.get(key)
  if (!reply) {
    reply = { key, id: me.id, text: '', state: 'entering' }
    replies.set(key, reply) // before the first wait, so the same reply offered again finds it
    try {
      if (await $.store.get(key)) reply.state = 'started'
      else reply.text = describe(update, session, await titleOf($, update.data))
    } catch (error) { replies.delete(key); throw error }
    // Not awaited: this settles when the reply's turn starts.
    if (reply.state !== 'started') { void enter($, reply); return }
  }
  if (reply.state === 'started') await confirm($, reply)
  else if (reply.state === 'held') void enter($, reply)
}

async function listen($, me, ready) {
  const root = (await $.process.hookEnv()).CLAUDE_PLUGIN_ROOT
  me.token = (await $.process.open({ argv: ['python3', root + '/channel.py', me.id] })).token
  let buffer = ''
  let errors = ''
  while (true) {
    const piece = await $.process.read({ token: me.token })
    if (piece.exit) {
      if (child === me) throw new Error(errors.trim().split('\n').pop() || 'the helper stopped')
      return
    }
    if (piece.stream === 'stderr') { errors += piece.text; continue }
    buffer += piece.text
    const lines = buffer.split('\n')
    buffer = lines.pop()
    for (const line of lines) {
      if (line === 'ready') { ready(true); continue }
      await receive($, me, JSON.parse(line))
    }
  }
}

async function start($) {
  let ready
  const me = { id: await $.session.id(), token: null, ready: new Promise(resolve => { ready = resolve }) }
  child = me
  listen($, me, ready).catch(async error => {
    ready(false)
    if (child === me) child = null
    $.ui.log('Harklight replies cannot reach this conversation: ' + String(error?.message ?? error))
    // Nothing reads the helper now. End it, so its sockets stop taking replies.
    if (me.token) try { await $.process.end({ token: me.token }) } catch {}
  })
}

// Closing the helper's input makes it remove its socket and exit.
async function stop($) {
  const old = child
  child = null
  if (old?.token) await $.process.end({ token: old.token })
}

export function register(on) {
  on('session.load', async ($, e, next) => {
    const result = await next(e)
    if ((await $.session.id()) !== child?.id) { await stop($); await start($) }
    return result
  })
  on('session.start', async ($, e, next) => {
    const result = await next(e)
    await start($)
    // Claude Code may have built the context before the helper was ready.
    if (await child?.ready) $.ui.invalidate('prompt.context')
    return result
  })
  on('session.end', async ($, e, next) => {
    await stop($)
    return next(e)
  })
  on('turn.complete', async ($, e, next) => {
    for (const reply of replies.values()) if (reply.state === 'held') void enter($, reply)
    return next(e)
  })
  on('prompt.context', async ($, e, next) => {
    const result = await next(e)
    if (!(await child?.ready)) return result
    return { ...result, blocks: [...result.blocks, { name: 'harklight', text: NOTE }] }
  })
  // The Agent's skill asks Claude to start a listener after each send. Skip it for a
  // message sent from this conversation while the plugin was listening: the Agent
  // brings that reply here. Any other listener runs as usual.
  on('tool.call', { tool: ['Bash', 'Monitor'], command: /harklight-agent/ }, async ($, e, next) => {
    const me = child
    if (!(await me?.ready)) return next(e)
    const sends = runs(e.command, 'send')
    if (runs(e.command, 'listen')) {
      let ours = sends
      for (const id of e.command.match(ID) ?? []) ours ||= (await $.store.get(id)) === me.id
      if (ours && await serviceRuns($)) return { deny: NO_LISTENER }
    }
    const result = await next(e)
    if (sends && !result.deny && !result.isError) {
      for (const id of new Set((e.command + ' ' + result.text).match(ID))) await $.store.set(id, me.id)
    }
    return result
  })
}
