import { defineOptionsMetadata, OptionsOfMetadata } from '@/components/define'

export const screenshotFormats = {
  JPG: { mimeType: 'image/jpeg', extension: '.jpg' },
  PNG: { mimeType: 'image/png', extension: '.png' },
  WebP: { mimeType: 'image/webp', extension: '.webp' },
}
export type ScreenshotFormat = keyof typeof screenshotFormats

export const options = defineOptionsMetadata<{ format: ScreenshotFormat }>({
  format: {
    displayName: '保存格式',
    defaultValue: 'PNG',
    dropdownEnum: Object.keys(screenshotFormats),
  },
})
export type ScreenshotOptions = OptionsOfMetadata<typeof options>
