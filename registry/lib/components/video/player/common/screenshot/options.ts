import { defineOptionsMetadata, OptionsOfMetadata } from '@/components/define'

export const screenshotFormats = {
  JPG: { mimeType: 'image/jpeg', extension: '.jpg' },
  PNG: { mimeType: 'image/png', extension: '.png' },
  WebP: { mimeType: 'image/webp', extension: '.webp' },
}
export type ScreenshotFormat = keyof typeof screenshotFormats

export const options = defineOptionsMetadata<{ format: ScreenshotFormat; quality: number }>({
  format: {
    displayName: '保存格式',
    defaultValue: 'PNG',
    dropdownEnum: Object.keys(screenshotFormats),
  },
  quality: {
    displayName: '图片质量 (-1 为默认)',
    defaultValue: -1,
    slider: { min: -1, max: 100, step: 1 },
  },
})
export type ScreenshotOptions = OptionsOfMetadata<typeof options>
