interface VideoLocation {
  key: string
  aliasKey?: string
  aid: string
  cid: string
  bvid?: string
}

export interface VideoIdentity {
  cid: string
  location?: VideoLocation
  previousLocation?: VideoLocation
}

export const normalizeId = (value: unknown) =>
  (typeof value === 'number' || typeof value === 'string') && /^[1-9]\d*$/.test(String(value))
    ? String(value)
    : undefined

interface PlayerIds {
  aid?: unknown
  cid?: unknown
}

interface PlayerManifest extends PlayerIds {
  episodeId?: unknown
  seasonId?: unknown
}

type ReadManifest = () => PlayerManifest | undefined

export const getManifestStatus = (url: URL, page: PlayerIds, read?: ReadManifest) => {
  let manifest: PlayerManifest | undefined
  try {
    manifest = read?.()
  } catch {
    // Some player versions expose the getter before their manifest is initialized.
    return 'unknown'
  }
  const aid = normalizeId(page.aid)
  const cid = normalizeId(page.cid)
  const route = url.pathname.match(/\/play\/(ep|ss)(\d+)\/?$/)
  const routeId = route?.[2]
  const nativeRouteId = route?.[1] === 'ss' ? manifest?.seasonId : manifest?.episodeId
  const nativeId = normalizeId(nativeRouteId)
  const nativeAid = normalizeId(manifest?.aid)
  const nativeCid = normalizeId(manifest?.cid)
  if (
    (aid && nativeAid && aid !== nativeAid) ||
    (cid && nativeCid && cid !== nativeCid) ||
    (routeId && nativeId && routeId !== nativeId)
  ) {
    return 'conflict'
  }
  return aid &&
    cid &&
    aid === nativeAid &&
    cid === nativeCid &&
    (!routeId || nativeRouteId === undefined || routeId === nativeId)
    ? 'match'
    : 'unknown'
}

export const matchVideoLocation = (
  session: VideoIdentity,
  url: URL,
  page: PlayerIds & { bvid?: unknown },
  getManifest?: ReadManifest,
) => {
  const currentAid = normalizeId(page.aid)
  if (!currentAid || normalizeId(page.cid) !== session.cid) {
    return undefined
  }
  const path = url.pathname.replace(/\/$/, '')
  const pathBvid = path.match(/^\/video\/(BV\w+)$/)?.[1]
  const pathAid = path.match(/^\/video\/av(\d+)$/)?.[1]
  const bvid = url.searchParams.get('bvid') || pathBvid
  const aid = url.searchParams.get('aid') || pathAid
  if (
    (pathAid && pathAid !== currentAid) ||
    (pathBvid && bvid !== pathBvid) ||
    (aid && aid !== currentAid) ||
    (bvid && page.bvid && bvid !== page.bvid)
  ) {
    return undefined
  }
  const part = url.searchParams.get('p')
  const videoKey = (videoPath: string) => `${videoPath}|${part || '1'}`
  const directVideo = pathBvid || pathAid
  const oid = path.startsWith('/list/') ? url.searchParams.get('oid') : undefined
  const key = directVideo ? videoKey(path) : [path, part || '1', bvid, aid, oid].join('|')
  const sameRoute = (location: VideoLocation) => location.key === key || location.aliasKey === key
  // The CID, route and aid may change in separate tasks. An ss URL can stay the same between episodes.
  const previous = session.previousLocation
  const episode = path.match(/\/play\/ep(\d+)$/)?.[1]
  const identifiesVideo = bvid || aid || oid || part || episode
  // A → unbound B → A can reuse A's verified tuple, but not A's CID on B's route.
  const known =
    session.location ?? (identifiesVideo && previous?.cid === session.cid ? previous : undefined)
  if (known) {
    const differentBvid = (bvid && bvid !== known.bvid) || (page.bvid && page.bvid !== known.bvid)
    if (
      !sameRoute(known) ||
      known.aid !== currentAid ||
      known.cid !== session.cid ||
      (directVideo && known.bvid && differentBvid)
    ) {
      return undefined
    }
  } else if (previous && identifiesVideo && sameRoute(previous)) {
    return undefined
  }
  const sharedAid = !known && previous?.aid === currentAid
  if (sharedAid && bvid && previous.bvid && bvid !== previous.bvid) {
    return undefined
  }
  // A previously bound URL is not proof that the native player still holds that media.
  const status = getManifestStatus(url, page, getManifest)
  if (status === 'conflict' || (sharedAid && episode && status !== 'match')) {
    return undefined
  }
  if (known) {
    return known
  }
  const knownBvid =
    bvid ||
    (pathAid && typeof page.bvid === 'string' && /^BV\w+$/.test(page.bvid) ? page.bvid : undefined)
  const alias = pathBvid ? `av${currentAid}` : pathAid && knownBvid
  return {
    key,
    aliasKey: alias ? videoKey(`/video/${alias}`) : undefined,
    aid: currentAid,
    cid: session.cid,
    bvid: knownBvid,
  }
}

/** Called after the current visit has passed matchVideoLocation. An ss route alone names no episode. */
export const isStartupResumeVisit = (
  session: VideoIdentity,
  url: URL,
  getManifest?: ReadManifest,
) => {
  const { location, previousLocation } = session
  if (!location || !previousLocation) {
    return false
  }
  if (/^\/bangumi\/play\/ep\d+\/?$/.test(url.pathname)) {
    return true
  }
  return (
    /^\/bangumi\/play\/ss\d+\/?$/.test(url.pathname) &&
    location.key === previousLocation.key &&
    session.cid !== previousLocation.cid &&
    getManifestStatus(url, location, getManifest) === 'match'
  )
}
