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
let held = []    // replies not delivered yet, tried again after each turn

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

async function submit($, id, text) {
  // A reply belongs to the conversation that asked, never to the one opened since.
  if ((await $.session.id()) !== id) { held.push({ id, text }); return }
  let reason
  try { reason = (await $.prompt.submit({ text }))?.drop ?? '' } catch (error) { reason = String(error?.message ?? error) }
  $.ui.log('reply ' + (reason || 'delivered'), { to: 'debug' })
  if (reason.includes('nobody has sent input since') || reason.includes('removed from the queue before it ran')) held.push({ id, text })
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
      const { session, update } = JSON.parse(line)
      // Not awaited: this settles when the reply's turn starts.
      void submit($, me.id, describe(update, session, await titleOf($, update.data)))
    }
  }
}

async function start($) {
  let ready
  const me = { id: await $.session.id(), token: null, ready: new Promise(resolve => { ready = resolve }) }
  child = me
  listen($, me, ready).catch(error => {
    ready(false)
    if (child === me) child = null
    $.ui.log('Harklight replies cannot reach this conversation: ' + String(error?.message ?? error))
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
    const retry = held
    held = []
    for (const { id, text } of retry) void submit($, id, text)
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
