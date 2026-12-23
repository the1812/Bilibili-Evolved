import { getJsonWithCredentials } from '@/core/ajax'
import { useScopedConsole } from '@/core/utils/log'
import { dq, dqa, retrieveImageUrl } from '@/core/utils'

const console = useScopedConsole('图片导出')

interface ArticleImageOp {
  insert?: {
    nativeImage?: { url?: string }
    'native-image'?: { url?: string }
  }
}

interface ArticleParagraph {
  para_type?: number
  pic?: {
    pics?: Array<{ url?: string }>
  }
}

/**
 * 从专栏 API 提取图片链接, 失败时返回空数组
 * @param articleId 专栏 cv 号
 */
export const extractImagesFromArticle = async (articleId: number): Promise<string[]> => {
  try {
    const json = await getJsonWithCredentials(
      `https://api.bilibili.com/x/article/view?id=${articleId}`,
    )
    if (json.code !== 0) {
      return []
    }

    const { data } = json
    const urls = new Set<string>()
    // allowNewDyn: 新版图文专栏的正文图片位于 /bfs/new_dyn/, 与 DOM 提取的接受范围保持一致
    const addUrl = (src: string, allowNewDyn = false) => {
      if (
        src &&
        (src.includes('/article/') || (allowNewDyn && src.includes('/bfs/new_dyn/'))) &&
        !src.includes('/face/')
      ) {
        const imageInfo = retrieveImageUrl(src)
        if (imageInfo) {
          urls.add(imageInfo.url)
        }
      }
    }

    if (data.type === 3) {
      const content = JSON.parse(data.content)
      content.ops?.forEach((op: ArticleImageOp) => {
        const image = op.insert?.nativeImage ?? op.insert?.['native-image']
        if (image?.url) {
          addUrl(image.url)
        }
      })
    } else if (data.type === 4) {
      // 新版图文专栏: content 为纯文本, 正文配图位于 opus.content.paragraphs (para_type === 2)
      data.opus?.content?.paragraphs?.forEach((paragraph: ArticleParagraph) => {
        if (paragraph.para_type !== 2) {
          return
        }
        paragraph.pic?.pics?.forEach(pic => addUrl(pic.url ?? '', true))
      })
    } else {
      const doc = new DOMParser().parseFromString(data.content, 'text/html')
      doc.querySelectorAll('img').forEach(img => addUrl(img.src))
    }

    // data.type === 4 的 image_urls/origin_image_urls 只有封面, 与正文配图语义不同, 不追加
    if (data.type !== 4) {
      data.image_urls?.forEach((url: string) => addUrl(url))
      data.origin_image_urls?.forEach((url: string) => addUrl(url))
    }

    return [...urls]
  } catch (e) {
    console.error(e)
    return []
  }
}

/**
 * 从专栏动态卡片元素中提取正文图片链接, 失败时返回空数组
 * @param element 动态卡片元素
 */
export const extractImagesFromDom = (element: HTMLElement): string[] => {
  const contentArea = dq(element, '.opus-module-content')
  if (!contentArea) {
    return []
  }
  const images = dqa(contentArea, 'img')
  const urls = new Set<string>()
  images.forEach((img: HTMLImageElement) => {
    const imageInfo = retrieveImageUrl(img.src || img.dataset.src || '')
    if (!imageInfo) {
      return
    }
    const { url } = imageInfo
    if ((url.includes('/article/') || url.includes('/bfs/new_dyn/')) && !url.includes('/face/')) {
      urls.add(url)
    }
  })
  return [...urls]
}
