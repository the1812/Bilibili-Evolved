import { defineOptionsMetadata, OptionsOfMetadata } from '@/components/define'

export const options = defineOptionsMetadata({
  showAll: {
    displayName: '显示所有',
    defaultValue: false,
  },
})

export type Options = OptionsOfMetadata<typeof options>
