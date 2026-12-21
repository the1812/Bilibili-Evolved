import { getComponentSettings } from '@/core/settings'
import { mountVueComponent } from '@/core/utils'
import { addData } from '@/plugins/data'
import { BlackListDataKey } from './common'

type BlackListKey = 'up' | 'upRegex'
type SettingsVmType = Vue & {
  open: boolean
  toggle: () => void
  triggerElement: HTMLElement
  list: string[]
  save: (items: string[]) => void
  titleName: string
}
interface SettingsPopupState {
  vm?: SettingsVmType
  loading?: Promise<SettingsVmType>
}

const namePopup: SettingsPopupState = {}
const regexPopup: SettingsPopupState = {}

const blackListOptions = getComponentSettings('blackList').options as Record<BlackListKey, string[]>

const ensurePopup = (state: SettingsPopupState, key: BlackListKey, titleName: string) => {
  if (state.vm) {
    return Promise.resolve(state.vm)
  }
  if (!state.loading) {
    state.loading = import('./BlackListSettings.vue').then(({ default: component }) => {
      const vm = mountVueComponent<SettingsVmType>(component)
      vm.titleName = titleName
      vm.save = (items: string[]) => {
        const next = [...items]
        addData(BlackListDataKey, data => {
          data[key] = next
        })
        blackListOptions[key] = next
      }
      document.body.insertAdjacentElement('beforeend', vm.$el)
      state.vm = vm
      return vm
    })
  }
  return state.loading
}

const togglePopup = async (
  state: SettingsPopupState,
  key: BlackListKey,
  titleName: string,
  triggerElement: HTMLElement,
) => {
  const vm = await ensurePopup(state, key, titleName)
  vm.triggerElement = triggerElement
  if (!vm.open) {
    vm.list = [...blackListOptions[key]]
  }
  vm.toggle()
}

export const loadNameSettings = () => ensurePopup(namePopup, 'up', '精确匹配')

export const loadRegexSettings = () => ensurePopup(regexPopup, 'upRegex', '正则匹配')

export const toggleNameSettings = (triggerElement: HTMLElement) =>
  togglePopup(namePopup, 'up', '精确匹配', triggerElement)

export const toggleRegexSettings = (triggerElement: HTMLElement) =>
  togglePopup(regexPopup, 'upRegex', '正则匹配', triggerElement)
