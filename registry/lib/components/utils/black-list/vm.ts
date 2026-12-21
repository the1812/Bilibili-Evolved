import { getComponentSettings } from '@/core/settings'
import { mountVueComponent } from '@/core/utils'
import { addData } from '@/plugins/data'
import { BlackListDataKey } from './common'

type BlackListKey = 'up' | 'upRegex'
type SettingsVm = Vue & {
  open: boolean
  toggle: () => void
  triggerElement: HTMLElement
  list: string[]
  save: (items: string[]) => void
  titleName: string
}

const blackListOptions = getComponentSettings('blackList').options as Record<BlackListKey, string[]>

const createPopup = (key: BlackListKey, titleName: string) => {
  let promise: Promise<SettingsVm>
  const load = () => {
    if (!promise) {
      promise = import('./BlackListSettings.vue').then(({ default: component }) => {
        const vm = mountVueComponent<SettingsVm>(component)
        vm.titleName = titleName
        vm.save = items => {
          const next = [...items]
          addData(BlackListDataKey, data => {
            data[key] = next
          })
          blackListOptions[key] = next
        }
        document.body.append(vm.$el)
        return vm
      })
    }
    return promise
  }
  const toggle = async (triggerElement: HTMLElement) => {
    const vm = await load()
    vm.triggerElement = triggerElement
    if (!vm.open) {
      vm.list = [...blackListOptions[key]]
    }
    vm.toggle()
  }
  return { load, toggle }
}

const namePopup = createPopup('up', '精确匹配')
const regexPopup = createPopup('upRegex', '正则匹配')

export const { load: loadNameSettings, toggle: toggleNameSettings } = namePopup
export const { load: loadRegexSettings, toggle: toggleRegexSettings } = regexPopup
