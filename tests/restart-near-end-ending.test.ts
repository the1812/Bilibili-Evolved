import assert from 'node:assert/strict'
import Module from 'node:module'

const run = async () => {
  // Run the real AJAX helpers, replacing only the transport and the error-to-Toast boundary.
  const load = Module.createRequire(__filename)
  const logPath = load.resolve('../src/core/utils/log')
  const endingPath = load.resolve('../registry/lib/components/video/player/restart-near-end/ending')
  const paths = [logPath, load.resolve('../src/core/ajax'), endingPath]
  const cached = paths.map(path => load.cache[path])
  const nativeXhr = Object.getOwnPropertyDescriptor(globalThis, 'XMLHttpRequest')
  const errors: Error[] = []
  const requests: string[] = []
  let response: unknown
  let respond = (xhr: EventTarget) => {
    xhr.dispatchEvent(new Event('load'))
  }
  class OfflineXhr extends EventTarget {
    withCredentials = false
    get response() {
      return response
    }
    open(method: string, url: string) {
      assert.equal(method, 'GET')
      requests.push(url)
    }
    send(body?: unknown) {
      assert.equal(this.withCredentials, true)
      assert.equal(body, undefined)
      respond(this)
    }
  }
  try {
    paths.forEach(path => {
      delete load.cache[path]
    })
    load.cache[logPath] = Object.assign(new Module(logPath), {
      loaded: true,
      exports: { logError: (error: Error) => errors.push(error) },
    })
    Object.defineProperty(globalThis, 'XMLHttpRequest', { configurable: true, value: OfflineXhr })
    const { getOfficialEnding } = load(
      endingPath,
    ) as typeof import('../registry/lib/components/video/player/restart-near-end/ending')
    const base = 'https://www.bilibili.com'
    const ep = new URL('/bangumi/play/ep1/?season_id=9&t=85', base)
    const ss = new URL('/bangumi/play/ss3?ep_id=9', base)
    const endpoint = 'https://api.bilibili.com/pgc/view/web/season?'
    const probe = async (url = ep, time = 85, duration = 100, onError?: () => null) => {
      const start = requests.length
      const result = await getOfficialEnding(url, '2', time, duration).catch(onError)
      const query = url === ep ? 'ep_id=1' : 'season_id=3'
      assert.deepEqual(requests.slice(start), [endpoint + query])
      return result
    }
    for (const path of ['/video/BV_fixture/', '/bangumi/play/ep', '/bangumi/play/ss0']) {
      assert.equal(await getOfficialEnding(new URL(path, base), '2', 85, 100), null)
    }
    assert.equal(await getOfficialEnding(ep, '', 85, 100), null)
    assert.deepEqual(requests, [])

    const skip = { ed: { start: 80, end: 90 } }
    const episode = { ep_id: 1, cid: 2, skip }
    const otherCid = { ...episode, cid: 4 }
    const otherEp = { ...episode, ep_id: 5, id: 1 }
    const previous = { id: 6, cid: 7 }
    const next = { ep_id: 47, cid: '8', link: 'https://example.invalid/bangumi/play/ep999' }
    const extra = { id: '73', cid: 9, link: `${base}/bangumi/play/ep999` }
    const section = [{}, { episodes: [previous, { id: '1', cid: '2', skip }, extra, next] }]
    const sectionEnding = { nextEpisodeId: '73' }
    response = { code: 0, result: { episodes: [otherCid, otherEp] } }
    assert.equal(await probe(), null, 'both EP and CID must match the same row')
    response = { code: 0, result: { section } }
    assert.deepEqual(await probe(), sectionEnding, 'section-only response with the id alias')
    response = { code: 0, result: { episodes: [otherCid], section } }
    assert.deepEqual(await probe(ss), sectionEnding, 'season route selects the playing CID')
    response = { code: 0, result: { episodes: [otherCid] } }
    assert.equal(await probe(ss), null, 'unknown CID')

    const withEd = (ed: unknown) => ({
      code: 0,
      data: { episodes: [previous, { ...episode, skip: { ed } }, next, extra] },
    })
    const mainEnding = { nextEpisodeId: '47' }
    response = withEd(skip.ed)
    assert.equal(await probe(ep, 79), null, 'no target before the ED')
    assert.deepEqual(await probe(ep, 80), mainEnding, 'start is inclusive; use the adjacent EP ID')
    assert.equal(await probe(ep, 90), null, 'end is exclusive')
    assert.equal(await probe(ep, 85, 89), null, 'ED extends past the media')
    for (const ed of [
      undefined,
      { start: 80 },
      { start: 0, end: 90 },
      { start: '80', end: '90' },
    ]) {
      response = withEd(ed)
      assert.equal(await probe(), null)
    }
    response = withEd({ start: 100010, end: 100020 })
    assert.deepEqual(await probe(ep, 100015, 100025), mainEnding, 'large ED values are seconds')
    assert.equal(await probe(ep, 100.015, 110), null, 'never guess milliseconds')

    const expectEndingOnly = async (reason: string, url = ep) => {
      const ending = await probe(url)
      assert.ok(ending && typeof ending === 'object', reason)
      assert.equal(ending.nextEpisodeId, undefined, reason)
    }
    response = {
      code: 0,
      result: { episodes: [previous, episode], section: [{ episodes: [extra] }] },
    }
    await expectEndingOnly('last main episode must not enter the extras')
    response = {
      code: 0,
      result: { episodes: [previous], section: [{ episodes: [episode] }, { episodes: [extra] }] },
    }
    await expectEndingOnly('last section episode must not leave its group', ss)
    for (const adjacent of [
      { cid: 8, link: `${base}/bangumi/play/ep999` },
      { ep_id: '47x', cid: 8 },
      { ep_id: 0, cid: 8 },
      { ep_id: '1', cid: 8 },
      { ep_id: 47, cid: '2' },
      { ep_id: 47, cid: 0 },
      { ep_id: 47 },
    ]) {
      response = { code: 0, result: { episodes: [episode, adjacent, next] } }
      await expectEndingOnly(`must not use or skip past ${JSON.stringify(adjacent)}`)
    }

    const optionalProbe = () => probe(ep, 85, 100, () => null)
    response = { code: -404, message: 'fixture error' }
    assert.equal(await optionalProbe(), null)
    respond = xhr => {
      xhr.dispatchEvent(new Event('error'))
    }
    assert.equal(await optionalProbe(), null)
    let finish: () => void
    respond = xhr => {
      finish = () => xhr.dispatchEvent(new Event('load'))
    }
    const late = optionalProbe()
    // Expire the caller's budget without a real timer; the later business error must stay silent.
    assert.equal(await Promise.race([late, Promise.resolve(null)]), null)
    finish()
    assert.equal(await late, null)
    assert.deepEqual(errors, [], 'optional ED failures must not reach the shared error Toast')
  } finally {
    if (nativeXhr) {
      Object.defineProperty(globalThis, 'XMLHttpRequest', nativeXhr)
    } else {
      Reflect.deleteProperty(globalThis, 'XMLHttpRequest')
    }
    paths.forEach((path, index) => {
      if (cached[index]) {
        load.cache[path] = cached[index]
      } else {
        delete load.cache[path]
      }
    })
  }
}

run().catch(error => {
  console.error(error)
  process.exitCode = 1
})
