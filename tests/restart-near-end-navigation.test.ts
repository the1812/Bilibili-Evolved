import assert from 'node:assert/strict'
import { createVisitInputHandler } from '../registry/lib/components/video/player/restart-near-end/source'

const player = new EventTarget() as HTMLElement
const progress = [new EventTarget(), player]
const episode = [new EventTarget(), new EventTarget()]
const visit = (cid: string) => ({ cid, detection: new AbortController(), inputs: [] as string[] })
let session = visit('A')
const switchEpisode = () => {
  session = visit(session.cid === 'A' ? 'B' : 'A')
}
const bind = () =>
  createVisitInputHandler(
    () => ({ session, player }),
    (event, context) => {
      context.session.inputs.push(event.type)
      context.session.detection.abort()
    },
  )
let onInput = bind()
const send = (type: string, path = episode, overrides = {}) => {
  onInput({
    type,
    isTrusted: true,
    target: path[0],
    composedPath: () => path,
    ...(type === 'keydown' ? { key: 'Enter' } : { pointerId: 7, button: 0, detail: 1 }),
    ...overrides,
  } as unknown as MouseEvent | KeyboardEvent)
}

// Scrubbing already canceled A. The list changes visits on pointerdown, before its click.
for (let i = 0; i < 4; i++) {
  send('pointerdown', progress)
  send('pointerdown')
  switchEpisode()
  send('click')
  assert.equal(
    session.detection.signal.aborted,
    false,
    `old list click canceled visit ${session.cid}`,
  )
}
send('click')
assert.deepEqual(session.inputs, ['click'], 'a standalone external click still interrupts')

switchEpisode()
send('pointerdown')
send('click')
assert.deepEqual(session.inputs, ['pointerdown', 'click'], 'same-visit inputs are unchanged')
switchEpisode() // page navigated on click instead
assert.equal(session.detection.signal.aborted, false)
send('click')
assert.equal(session.detection.signal.aborted, true, 'the old click was consumed before navigation')

const pressAndSwitch = (path = episode) => {
  send('pointerdown', path)
  switchEpisode()
}
pressAndSwitch(progress)
send('click', progress)
assert.deepEqual(session.inputs, ['click'], 'in-player presses never exempt a later click')
pressAndSwitch()
send('click', [episode[1]], { pointerId: undefined })
assert.deepEqual(session.inputs, [], 'legacy mouse click retargeted to the pressed row')
pressAndSwitch()
send('click', [new EventTarget(), episode[1]])
assert.deepEqual(session.inputs, ['click'], 'another target in the list is not the old press')
pressAndSwitch()
send('click', episode, { pointerId: 8 })
assert.deepEqual(session.inputs, ['click'], 'different pointer')
pressAndSwitch()
send('keydown')
send('click', episode, { detail: 0 })
assert.deepEqual(session.inputs, ['keydown', 'click'], 'keyboard activation')
pressAndSwitch()
send('pointerdown')
send('click')
assert.deepEqual(session.inputs, ['pointerdown', 'click'], 'fresh gesture in B')
pressAndSwitch()
send('pointercancel')
send('click')
assert.deepEqual(session.inputs, ['click'], 'canceled gesture has no tail')
pressAndSwitch()
onInput = bind() // unload and enable again
send('click')
assert.deepEqual(session.inputs, ['click'], 'no press survives its listeners')
