import { defineComponentMetadata } from '@/components/define'
import { allMutationsOn } from '@/core/observer'
import { addComponentListener } from '@/core/settings'
import { selectAll } from '@/core/spin-query'
import { mainSiteUrls } from '@/core/utils/urls'
import { getData, registerData } from '@/plugins/data'
import { BlackListDataKey } from './common'

const name = 'blackList'
const hiddenClass = 'be-black-list-hidden'
const debugClass = 'be-black-list-debug'

const entry = async ({ settings: { options } }) => {
  addComponentListener(
    `${name}.debug`,
    (value: boolean) => {
      document.documentElement.classList.toggle(debugClass, value)
    },
    true,
  )
  registerData(BlackListDataKey, {
    up: options.up,
    upRegex: options.upRegex,
  })
  const billGrid = await selectAll('.feed2')
  allMutationsOn(billGrid, () => {
    const [{ up, upRegex: rawRegex }] = getData(BlackListDataKey)
    const upRegex = rawRegex.map(e => new RegExp(e))
    billGrid.forEach(grid => {
      grid.querySelectorAll('.bili-video-card').forEach(video => {
        const card = video.closest('.feed-card, .bili-feed-card') ?? video
        const author = video.querySelector('.bili-video-card__info--author')?.innerHTML
        const blocked =
          author != null && (up.includes(author) || upRegex.some(regex => regex.test(author)))
        if (card.classList.contains(hiddenClass) !== blocked) {
          card.classList.toggle(hiddenClass, blocked)
        }
      })
    })
  })
}

export const component = defineComponentMetadata({
  name,
  entry,
  instantStyles: [
    {
      name,
      style: () => import('./black-list.scss'),
    },
  ],
  extraOptions: () => import('./Settings.vue').then(m => m.default),
  options: {
    up: {
      displayName: 'up主名称',
      defaultValue: [],
      hidden: true,
    },
    upRegex: {
      displayName: '正则匹配up主名称',
      defaultValue: [],
      hidden: true,
    },
    debug: {
      displayName: '调试模式',
      defaultValue: false,
    },
  },
  displayName: '屏蔽黑名单up主',
  tags: [componentsTags.utils],
  author: {
    name: 'snowraincloud',
    link: 'https://github.com/snowraincloud',
  },
  urlInclude: mainSiteUrls,
})
