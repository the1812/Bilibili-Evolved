import Color from 'color'
import { getGeneralSettings, addComponentListener } from '../settings'
import { makeImageFilter } from './image-filter'
import { TextColor } from '../text-color'

export const initColors = lodash.once(() => {
  const baseSheet = new CSSStyleSheet()
  baseSheet.insertRule('html {}')
  const baseRule = baseSheet.cssRules[0] as CSSStyleRule
  const set = (name: string, value: string) => {
    baseRule.style.setProperty(name, value)
  }

  const pageOverrideSheet = new CSSStyleSheet()
  pageOverrideSheet.replaceSync(`
    html:root {
      --brand_blue: var(--theme-color);
      --brand_blue_rgb: var(--theme-color-rgb);
      --brand_blue_hover: var(--theme-color-80);
      --brand_blue_active: color-mix(in srgb, var(--theme-color) 85%, black);
      --brand_blue_disabled: var(--theme-color-50);
      --brand_blue_thin: var(--theme-color-10);
      --text_link: var(--theme-color);
    }
  `)

  const handleTextColorChange = (value: TextColor) => {
    let textColor: 'black' | 'white'
    if (value === TextColor.Auto) {
      textColor = Color(getGeneralSettings().themeColor).isLight() ? 'black' : 'white'
    } else {
      textColor = value === TextColor.Black ? 'black' : 'white'
    }
    set('--text-color', textColor)
    // for v1.x
    set('--foreground-color', textColor)
    set(
      '--foreground-color-d',
      Color(textColor, 'keyword')
        .alpha(14 / 16)
        .rgb()
        .string(),
    )
    set(
      '--foreground-color-b',
      Color(textColor, 'keyword')
        .alpha(12 / 16)
        .rgb()
        .string(),
    )
    set('--brightness', `${textColor === 'black' ? '100' : '0'}%`)
    set('--invert-filter', textColor === 'black' ? 'invert(0)' : 'invert(1)')
  }

  const handleThemeColorChange = (value: string) => {
    const themeColor = Color(value, 'hex')
    set('--theme-color', value)
    set(
      '--theme-color-rgb',
      [themeColor.red(), themeColor.green(), themeColor.blue()].map(Math.round).join(', '),
    )
    for (let delta = 10; delta <= 90; delta += 10) {
      set(
        `--theme-color-${delta}`,
        themeColor
          .alpha(delta / 100)
          .rgb()
          .string(),
      )
      set(`--theme-color-lightness-${delta}`, themeColor.lightness(delta).rgb().toString())
    }
    set(
      '--pink-image-filter',
      makeImageFilter(
        Color(
          {
            r: 251,
            g: 113,
            b: 152,
          },
          'rgb',
        ),
        themeColor,
      ),
    )
    set(
      '--blue-image-filter',
      makeImageFilter(
        Color(
          {
            r: 0,
            g: 160,
            b: 213,
          },
          'rgb',
        ),
        themeColor,
      ),
    )
    handleTextColorChange(getGeneralSettings().textColor)
  }

  addComponentListener('settingsPanel.themeColor', handleThemeColorChange, true)
  addComponentListener('settingsPanel.textColor', handleTextColorChange)
  addComponentListener(
    'settingsPanel.overridePageThemeColor',
    (value: boolean) => {
      pageOverrideSheet.disabled = !value
    },
    true,
  )
  document.adoptedStyleSheets.push(baseSheet, pageOverrideSheet)
})
