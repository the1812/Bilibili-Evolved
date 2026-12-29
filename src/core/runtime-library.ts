import type protobufType from 'protobufjs'
import type * as fflateType from 'fflate'
import type SortableJSType from 'sortablejs'
import type StreamSaverType from 'streamsaver'
import { monkey } from './ajax'
import { meta } from './meta'

export type RuntimeLibraryDefinition = { url: string; sha256: string }
export interface RuntimeLibraryConfig<LibraryType> {
  library: RuntimeLibraryDefinition
  getModule: (window: Window) => LibraryType
}

export class RuntimeLibrary<LibraryType> implements PromiseLike<LibraryType> {
  private modulePromise?: Promise<LibraryType>

  constructor(public config: RuntimeLibraryConfig<LibraryType>) {}

  static async sha256(content: string | BufferSource) {
    const hashBuffer = await window.crypto.subtle.digest(
      'SHA-256',
      typeof content === 'string' ? new TextEncoder().encode(content) : content,
    )
    const hashArray = Array.from(new Uint8Array(hashBuffer))
    const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('')
    return hashHex
  }

  private async checkIntegrity(content: string | BufferSource) {
    const sha256 = await RuntimeLibrary.sha256(content)
    if (sha256 !== this.config.library.sha256) {
      throw new Error(
        `[RuntimeLibrary] Check integrity failed from ${this.config.library.url}, expected = ${this.config.library.sha256}, actual = ${sha256}`,
      )
    }
    console.log(
      `[Runtime Library] Checked integrity from ${this.config.library.url}, hash = ${sha256}`,
    )
  }

  private async getCode() {
    const { url } = this.config.library
    let cache: Cache | undefined
    try {
      cache = await window.caches?.open('bilibili-evolved-runtime-library')
      const cached = await cache?.match(url).then(r => r?.text())
      if (cached) {
        await this.checkIntegrity(cached)
        console.log(`[Runtime Library] Loaded from cache ${url}`)
        return cached
      }
    } catch (error) {
      console.warn(`[Runtime Library] Failed to load cache ${url}`, error)
    }
    console.log(`[Runtime Library] Start download from ${url}`)
    const code = await monkey<string>({ url, responseType: 'text', timeout: 15000 })
    if (!code) {
      throw new Error(`[RuntimeLibrary] Empty response from ${url}`)
    }
    console.log(`[Runtime Library] Downloaded from ${url}, length = ${code.length}`)
    await this.checkIntegrity(code)
    await cache
      ?.put(url, new Response(code))
      .catch(error => console.warn(`[Runtime Library] Failed to cache ${url}`, error))
    return code
  }

  then<Resolve = LibraryType, Reject = never>(
    resolve?: (value: LibraryType) => Resolve | PromiseLike<Resolve>,
    reject?: (reason: any) => Reject | PromiseLike<Reject>,
  ) {
    if (!this.modulePromise) {
      this.modulePromise = this.getCode()
        .then(code => {
          ;(function runEval() {
            return eval(code)
            // eslint-disable-next-line no-extra-bind
          }).bind(window)()
          return this.config.getModule(window)
        })
        .catch(error => {
          this.modulePromise = undefined
          throw error
        })
    }
    return this.modulePromise.then(resolve, reject)
  }
}
export const protobufLibrary = new RuntimeLibrary<typeof protobufType>({
  library: meta.compilationInfo.altCdn.library.protobuf,
  getModule: window => window.protobuf,
})
export const fflateLibrary = new RuntimeLibrary<typeof fflateType>({
  library: meta.compilationInfo.altCdn.library.fflate,
  getModule: window => window.fflate,
})
export const SortableJSLibrary = new RuntimeLibrary<typeof SortableJSType>({
  library: meta.compilationInfo.altCdn.library.sortable,
  getModule: window => window.Sortable,
})
export const StreamSaverLibrary = new RuntimeLibrary<typeof StreamSaverType>({
  library: meta.compilationInfo.altCdn.library.streamsaver,
  getModule: window => window.streamSaver,
})
