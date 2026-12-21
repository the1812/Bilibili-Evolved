import { defineComponentMetadata } from '@/components/define'
import { allMutationsOn } from '@/core/observer'
import { addComponentListener } from '@/core/settings'
import { selectAll } from '@/core/spin-query'
import { mainSiteUrls } from '@/core/utils/urls'

const name = 'blackList'
const hiddenClass = 'be-black-list-hidden'

const compileRegexList = (patterns: string[]) =>
  patterns.flatMap(pattern => {
    try {
      return [new RegExp(pattern)]
    } catch (error) {
      console.warn('屏蔽黑名单up主: 无效正则表达式，已跳过', pattern, error)
      return []
    }
  })

const entry = async ({ settings: { options } }) => {
  const billGrid = await selectAll('.feed2')
  if (!billGrid.length) {
    return
  }
  let upRegex = compileRegexList(options.upRegex)
  const applyFilter = () => {
    billGrid.forEach(grid => {
      grid.querySelectorAll('.bili-video-card').forEach(video => {
        const card = video.closest('.feed-card, .bili-feed-card') ?? video
        const author = video.querySelector('.bili-video-card__info--author')?.textContent?.trim()
        const blocked =
          Boolean(author) &&
          (options.up.includes(author) || upRegex.some(regex => regex.test(author)))
        if (card.classList.contains(hiddenClass) !== blocked) {
          card.classList.toggle(hiddenClass, blocked)
        }
      })
    })
  }
  addComponentListener(`${name}.up`, applyFilter)
  addComponentListener(`${name}.upRegex`, () => {
    upRegex = compileRegexList(options.upRegex)
    applyFilter()
  })
  allMutationsOn(billGrid, applyFilter)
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
  },
  displayName: '屏蔽黑名单up主',
  tags: [componentsTags.utils],
  author: {
    name: 'snowraincloud',
    link: 'https://github.com/snowraincloud',
  },
  urlInclude: mainSiteUrls,
})
