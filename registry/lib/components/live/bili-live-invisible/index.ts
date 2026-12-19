import { defineComponentMetadata } from '@/components/define'
import { liveUrls } from '@/core/utils/urls'
import { installBiliLiveInvisible, uninstallBiliLiveInvisible } from './interceptor'

export const component = defineComponentMetadata({
  name: 'biliLiveInvisible',
  displayName: '直播隐身观看',
  author: [{ name: 'xly2333', link: 'https://github.com/xly2333' }],
  tags: [componentsTags.live],
  urlInclude: liveUrls,
  entry: installBiliLiveInvisible,
  reload: installBiliLiveInvisible,
  unload: uninstallBiliLiveInvisible,
})
