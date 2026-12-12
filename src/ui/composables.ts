import { customRef, onBeforeUnmount } from 'vue'
import {
  addComponentListener,
  getComponentSettings,
  removeComponentListener,
} from '@/core/settings'

/** 将组件选项绑定为可读写的 Vue ref。 */
export const useComponentOption = <T>(path: `${string}.${string}`) => {
  const [componentName, key] = path.split('.')
  const { options } = getComponentSettings<Record<string, T>>(componentName)
  return customRef<T>((track, trigger) => {
    addComponentListener(path, trigger)
    onBeforeUnmount(() => removeComponentListener(path, trigger))
    return {
      get() {
        track()
        return options[key]
      },
      set(value) {
        options[key] = value
      },
    }
  })
}
