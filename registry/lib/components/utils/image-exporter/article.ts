import { getJsonWithCredentials } from '@/core/ajax'
import { useScopedConsole } from '@/core/utils/log'
import { retrieveImageUrl } from '@/core/utils'

const console = useScopedConsole('图片导出')

interface ArticleImageOp {
  insert?: {
    nativeImage?: { url?: string }
    'native-image'?: { url?: string }
  }
}

interface ArticleParagraph {
  para_type: number
  pic?: {
    pics: Array<{ url: string }>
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
    const addUrl = (src: string) => {
      if (
        src &&
        (src.includes('/article/') || src.includes('/bfs/new_dyn/')) &&
        !src.includes('/face/')
      ) {
        const imageInfo = retrieveImageUrl(src)
        if (imageInfo) {
          urls.add(imageInfo.url)
        }
      }
    }

    if (data.type === 3) {
      // 實測似乎不再出現這種type的專欄
      const content = JSON.parse(data.content)
      content.ops?.forEach((op: ArticleImageOp) => {
        const image = op.insert?.nativeImage ?? op.insert?.['native-image']
        if (image?.url) {
          addUrl(image.url)
        }
      })
    } else if (data.type === 0 || data.type === 4) {
      // type=0是舊專欄遷移、type=4是原生新opus
      data.opus?.content?.paragraphs?.forEach((paragraph: ArticleParagraph) => {
        if (paragraph.para_type !== 2) {
          return
        }
        paragraph.pic?.pics?.forEach(pic => addUrl(pic.url))
      })
    } else {
      const doc = new DOMParser().parseFromString(data.content, 'text/html')
      doc.querySelectorAll('img').forEach(img => addUrl(img.src))
    }

    data.image_urls?.forEach(addUrl)
    data.origin_image_urls?.forEach(addUrl)

    return [...urls]
  } catch (e) {
    console.error(e)
    return []
  }
}

/**
 * 从专栏页面中提取正文图片链接, 失败时返回空数组
 */
export const extractImagesFromDom = (): string[] => {
  const contentArea = dq('.opus-module-content')
  if (!contentArea) {
    return []
  }
  const images = dqa(contentArea, 'img')
  const urls = new Set<string>()
  images.forEach((img: HTMLImageElement) => {
    const imageInfo = retrieveImageUrl(img.src || img.dataset.src)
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
