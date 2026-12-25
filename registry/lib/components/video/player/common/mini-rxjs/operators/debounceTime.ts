import { PublishContext } from '../subject'

export const debounceTime =
  (wait: number) =>
  ({ subscribe, next, error }: PublishContext) => {
    const debounced = lodash.debounce(value => {
      try {
        next(value)
      } catch (err) {
        error(err)
      }
    }, wait)
    subscribe(debounced)
    return () => {
      debounced.cancel()
    }
  }
