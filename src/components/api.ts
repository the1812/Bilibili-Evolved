import * as builtInComponents from './built-in-components'
import * as component from './component'
import * as define from './define'
import * as description from './description'
import * as feedsApis from './feeds/api'
import BangumiCard from './feeds/BangumiCard.vue'
import ColumnCard from './feeds/ColumnCard.vue'
import * as disableProfilePopup from './feeds/disable-profile-popup'
import * as notify from './feeds/notify'
import UpInfo from './feeds/UpInfo.vue'
import VideoCard from './feeds/VideoCard.vue'
import MachineTranslator from './i18n/machine-translator/MachineTranslator.vue'
import LaunchBar from './launch-bar/LaunchBar.vue'
import * as liveControlBar from './live/live-control-bar'
import * as livePlayerAgent from './live/live-player-agent'
import * as liveSocket from './live/live-socket'
import * as styledComponent from './styled-component'
import * as switchOptions from './switch-options'
import * as userComponent from './user-component'
import * as categoriesData from './utils/categories/data'
import * as categoriesUpdater from './utils/categories/updater'
import * as column from './utils/column'
import * as commentApis from './utils/comment-apis'
import * as assUtils from './video/ass-utils'
import * as playerAgent from './video/player-agent'
import * as playerLight from './video/player-light'
import * as videoActions from './video/video-actions'
import * as videoContextMenu from './video/video-context-menu'
import * as videoControlBar from './video/video-control-bar'
import * as videoCover from './video/video-cover'
import * as videoDanmaku from './video/video-danmaku'
import * as videoInfo from './video/video-info'
import * as videoQuality from './video/video-quality'
import * as videoSnapshot from './video/video-snapshot'
import * as watchlater from './video/watchlater'
import * as xmlUtils from './video/xml-utils'

export const componentApis = {
  builtInComponents,
  component,
  userComponent,
  styledComponent,
  define,
  description,
  switchOptions,
  launchBar: {
    LaunchBar,
  },
  feeds: {
    api: feedsApis,
    BangumiCard,
    UpInfo,
    VideoCard,
    ColumnCard,
    disableProfilePopup,
    notify,
  },
  video: {
    assUtils,
    playerLight,
    playerAgent,
    videoActions,
    videoDanmaku,
    videoInfo,
    videoQuality,
    videoContextMenu,
    videoControlBar,
    videoCover,
    videoSnapshot,
    watchlater,
    xmlUtils,
  },
  live: {
    liveControlBar,
    livePlayerAgent,
    liveSocket,
  },
  utils: {
    column,
    commentApis,
    categories: {
      updater: categoriesUpdater,
      data: categoriesData,
    },
  },
  // lodash.camelCase('i18n') === 'i18N'
  i18N: {
    machineTranslator: {
      MachineTranslator,
    },
  },
}
export type ComponentApis = typeof componentApis
