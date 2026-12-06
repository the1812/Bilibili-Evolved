import assert from 'node:assert/strict'
import Module from 'node:module'
import type { Screenshot } from '../registry/lib/components/video/player/common/screenshot/screenshot'

// The repository's Node.js type definitions predate node:test.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { after, before, test } = require('node:test')

const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document')
const originalUnsafeWindow = Object.getOwnPropertyDescriptor(globalThis, 'unsafeWindow')
const originalModules = new Map<string, NodeModule | undefined>()
let screenshot: Screenshot
before(async () => {
  for (const [name, exports] of [
    ['@/components/video/player-agent', { playerAgent: {} }],
    ['@/core/utils/formatters', { formatDuration: () => '' }],
    ['@/core/utils/title', { getFriendlyTitle: () => 'test.png' }],
  ] as const) {
    const filename = require.resolve(name)
    originalModules.set(filename, require.cache[filename])
    const module = new Module(filename)
    module.filename = filename
    module.loaded = true
    module.exports = exports
    require.cache[filename] = module
  }
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { createElement: () => ({}) },
  })
  const screenshotModule = await import(
    '../registry/lib/components/video/player/common/screenshot/screenshot'
  )
  screenshot = Object.assign(Object.create(screenshotModule.Screenshot.prototype), {
    mimeType: 'image/png',
    blob: new Blob(['png'], { type: 'image/png' }),
    time: '00:00',
    timeStamp: 123,
  }) as Screenshot
})
after(() => {
  for (const [filename, module] of originalModules) {
    if (module) {
      require.cache[filename] = module
    } else {
      delete require.cache[filename]
    }
  }
  if (originalDocument) {
    Object.defineProperty(globalThis, 'document', originalDocument)
  } else {
    Reflect.deleteProperty(globalThis, 'document')
  }
  if (originalUnsafeWindow) {
    Object.defineProperty(globalThis, 'unsafeWindow', originalUnsafeWindow)
  } else {
    Reflect.deleteProperty(globalThis, 'unsafeWindow')
  }
})

test('prepares each configured format without changing the original PNG', async () => {
  let closed = 0
  const pageWindow = {
    async createImageBitmap(this: object) {
      assert.equal(this, pageWindow)
      return {
        width: 10,
        height: 10,
        close: () => {
          closed += 1
        },
      }
    },
  }
  Object.defineProperty(globalThis, 'unsafeWindow', { configurable: true, value: pageWindow })
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: {
      createElement: () => ({
        getContext: () => ({ drawImage: () => undefined }),
        toBlob: (callback: (blob: Blob) => void, type: string) =>
          callback(new Blob(['converted'], { type })),
      }),
    },
  })
  for (const [format, filename, mimeType] of [
    ['JPG', 'test.png @00-00 123.jpg', 'image/jpeg'],
    ['PNG', 'test.png @00-00 123.png', 'image/png'],
    ['WebP', 'test.png @00-00 123.webp', 'image/webp'],
  ] as const) {
    const result = await screenshot.getFormattedFile(format)
    assert.equal(result.filename, filename)
    assert.equal(result.blob.type, mimeType)
    if (format === 'PNG') {
      assert.equal(result.blob, screenshot.blob)
    }
  }
  assert.equal(closed, 2)
  const { blob } = screenshot
  screenshot.blob = undefined
  try {
    await assert.rejects(screenshot.getFormattedFile('JPG'), /尚未生成/)
  } finally {
    screenshot.blob = blob
  }
})

test('rejects unsupported image encoding instead of saving PNG with a different extension', async () => {
  let encodedBlob: Blob | null = screenshot.blob
  Object.defineProperty(globalThis, 'unsafeWindow', {
    configurable: true,
    value: { createImageBitmap: async () => ({ width: 1, height: 1, close: () => undefined }) },
  })
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: {
      createElement: () => ({
        getContext: () => ({ drawImage: () => undefined }),
        toBlob: (callback: (blob: Blob | null) => void) => callback(encodedBlob),
      }),
    },
  })
  await assert.rejects(screenshot.getFormattedFile('WebP'), /不支持所选图片格式/)
  encodedBlob = null
  await assert.rejects(screenshot.getFormattedFile('WebP'), /创建 Blob 失败/)
})

test('closes the bitmap if drawing fails', async () => {
  let closed = false
  Object.defineProperty(globalThis, 'unsafeWindow', {
    configurable: true,
    value: {
      createImageBitmap: async () => ({
        width: 1,
        height: 1,
        close: () => {
          closed = true
        },
      }),
    },
  })
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: {
      createElement: () => ({
        getContext: () => ({
          drawImage: () => {
            throw new Error('draw failed')
          },
        }),
      }),
    },
  })
  await assert.rejects(screenshot.getFormattedFile('JPG'), /draw failed/)
  assert.equal(closed, true)
})
