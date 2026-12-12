import { jsDelivr } from './jsdelivr'
import { CdnConfig } from './types'

const repo = 'the1812/Bilibili-Evolved'
const host = 'raw.githubusercontent.com'
export const github: CdnConfig = {
  name: 'GitHub',
  repo,
  host,
  stableClient: `https://${host}/${repo}/master/dist/bilibili-evolved.user.js`,
  previewClient: `https://${host}/${repo}/preview/dist/bilibili-evolved.preview.user.js`,
  library: {
    lodash: {
      url: `https://${host}/lodash/lodash/4.17.21/dist/lodash.min.js`,
      sha256: 'a9705dfc47c0763380d851ab1801be6f76019f6b67e40e9b873f8b4a0603f7a9',
    },
    protobuf: {
      url: `https://${host}/protobufjs/protobuf.js/v6.11.6/dist/light/protobuf.min.js`,
      sha256: 'cc296422cda698bbf0c9fb265e174facafd72bffa007003725e5580ee541f523',
    },
    fflate: jsDelivr.library.fflate,
    sortable: {
      url: `https://${host}/SortableJS/Sortable/1.15.7/Sortable.min.js`,
      sha256: 'bf4241bc73fef7f11c59a283a69fe8051cdd31c6d8ff5a2b9ba219e7831fcf76',
    },
    streamsaver: {
      url: `https://${host}/jimmywarting/StreamSaver.js/2.0.6/StreamSaver.js`,
      sha256: 'a110f78e0b092481dc372901c4d57ae50681d773bc9d55e62356f9a22f17e24b',
    },
    // https://github.com/the1812/Bilibili-Evolved/pull/4521#discussion_r1402084486
    ffmpeg: jsDelivr.library.ffmpeg,
  },
  smallLogo: `https://${host}/${repo}/preview/images/logo-small.png`,
  logo: `https://${host}/${repo}/preview/images/logo.png`,
  root: (branch, sourceRepo) => `https://${host}/${sourceRepo}/${branch}/`,
}
